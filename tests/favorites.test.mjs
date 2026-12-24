import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import ts from "typescript";

function load(file, modules = {}) {
  const source = readFileSync(new URL("../app/" + file, import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
  } });
  const exports = {};
  Function("require", "exports", outputText)(name => modules[name], exports);
  return exports;
}
const favorites = load("favorites.ts");

function setup(t) {
  const sql = new DatabaseSync(":memory:");
  t.after(() => sql.close());
  sql.exec(`CREATE TABLE users(email TEXT PRIMARY KEY);
    CREATE TABLE cards(id TEXT PRIMARY KEY);
    CREATE TABLE collection(user_email TEXT,card_id TEXT,quantity INTEGER,PRIMARY KEY(user_email,card_id));
    INSERT INTO users VALUES ('one'),('two');
    INSERT INTO cards VALUES ('a'),('b'),('c'),('d');
    INSERT INTO collection VALUES ('one','a',1),('one','b',2),('one','c',1),('one','d',0),('two','a',1),('two','d',1);`);
  sql.exec(readFileSync(new URL("../drizzle/0014_greedy_glorian.sql", import.meta.url), "utf8"));
  const db = {
    prepare(query) {
      const stmt = sql.prepare(query);
      return { bind: (...args) => ({ all: () => ({ results: stmt.all(...args) }) }) };
    },
    batch: statements => statements.map(s => s.all()),
  };
  function device(email) {
    const api = load("api/favorites/route.ts", {
      "@/app/server-auth": { requireApprovedMember: async () => email
        ? { member: { email } } : { response: new Response(null,{ status:401 }) } },
      "@/db": { getRawDb: () => db }, "@/app/favorites": favorites,
    });
    return {
      read: async () => (await (await api.GET()).json()).ids,
      put: data => api.PUT(new Request("https://example.invalid/api/favorites", {
        method: "PUT", body: JSON.stringify({ account:email, ...data }),
      })),
      get: api.GET,
    };
  }
  return { device, sql };
}

test("two devices share changes, retries keep order, unrelated accounts stay separate", async t => {
  const { device } = setup(t);
  const phone = device("one"), tablet = device("one"), other = device("two");
  await phone.put({ id:"a", favorite:true });
  assert.deepEqual(await tablet.read(), ["a"]);
  await tablet.put({ id:"b", favorite:true });
  await phone.put({ id:"a", favorite:true });
  assert.deepEqual(await phone.read(), ["b","a"]);
  assert.deepEqual(await other.read(), []);
  await other.put({ id:"a", favorite:true });
  await tablet.put({ id:"a", favorite:false });
  assert.deepEqual(await phone.read(), ["b"]);
  assert.deepEqual(await other.read(), ["a"]);
});

test("legacy lists merge only owned cards without overwriting a newer favorite", async t => {
  const { device, sql } = setup(t);
  const phone = device("one");
  await phone.put({ id:"b", favorite:true });
  for(let i=0;i<2;i++) {
    const response = await phone.put({ importIds:["c","a","c","d","missing","b"] });
    assert.deepEqual((await response.json()).ids, ["b","c","a"]);
  }
  sql.exec("DELETE FROM collection WHERE card_id='a' AND user_email='one'");
  assert.deepEqual(await phone.read(), ["b","c"]);
});

test("rejects unsigned requests, switched sessions, invalid data and unowned cards", async t => {
  const { device } = setup(t);
  const phone = device("one"), anonymous = device(null);
  assert.equal((await anonymous.get()).status, 401);
  assert.equal((await anonymous.put({id:"a",favorite:true})).status, 401);
  assert.equal((await phone.put({account:"two",id:"a",favorite:true})).status, 409);
  assert.equal((await phone.put({id:"d",favorite:true})).status, 409);
  assert.equal((await phone.put({id:"a",favorite:"true"})).status, 400);
  assert.equal((await phone.put({importIds:Array(501).fill("a")})).status, 400);
  assert.deepEqual(await phone.read(), []);
  assert.deepEqual(await device("two").read(), []);
});

test("home selection persists across devices without dropping other stars", async t => {
  const { device, sql } = setup(t);
  const phone = device("one"), desktop = device("one"), other = device("two");
  await other.put({ importIds: ["a","d"] });
  await phone.put({ importIds: ["a","b","c"] });
  assert.equal((await phone.put({ homeIds: ["c","a","b"] })).status, 200);
  sql.exec("UPDATE collection SET quantity=1 WHERE user_email='one' AND card_id='d'");
  await desktop.put({ id:"d", favorite:true });
  assert.deepEqual(await phone.read(), ["c","a","b","d"]);
  await phone.put({ homeIds: ["a","d","c"] });
  assert.deepEqual(await desktop.read(), ["a","d","c","b"]);
  assert.deepEqual(await other.read(), ["a","d"]);
});

test("invalid or stale home selections cannot partially change the fan", async t => {
  const { device, sql } = setup(t);
  const user = device("one");
  await user.put({ importIds: ["a","b"] });
  for (const homeIds of [[], ["a","a"], ["a","b","c","d"], null]) {
    assert.equal((await user.put({ homeIds })).status, 400);
  }
  assert.equal((await user.put({ homeIds:["b","c"] })).status, 409);
  assert.deepEqual(await user.read(), ["a","b"]);
  await user.put({ homeIds:["b","a"] });
  await user.put({ importIds:["c"] });
  sql.exec("UPDATE collection SET quantity=0 WHERE user_email='one' AND card_id='c'");
  assert.equal((await user.put({ homeIds:["a","c"] })).status, 409);
  assert.deepEqual(await user.read(), ["b","a"]);
});
