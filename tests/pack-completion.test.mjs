import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { DatabaseSync } from "node:sqlite";

const source = readFileSync(new URL("../app/api/packs/[id]/claim/route.ts", import.meta.url), "utf8");
const route = Function("requireApprovedMember", "getRawDb", "syncPackSchedule",
  stripTypeScriptTypes(source.replace(/^import .*$/gm, "").replace("export async", "async")) + "\nreturn POST;");

function fixture() {
  const sql = new DatabaseSync(":memory:");
  sql.exec(`
    CREATE TABLE packs(id TEXT PRIMARY KEY,status TEXT,open_limit INTEGER DEFAULT 1);
    CREATE TABLE cards(id TEXT PRIMARY KEY);
    CREATE TABLE pack_cards(pack_id TEXT,card_id TEXT);
    CREATE TABLE users(email TEXT PRIMARY KEY,points INTEGER);
    CREATE TABLE collection(user_email TEXT,card_id TEXT,quantity INTEGER,source_pack_id TEXT,acquired_at INTEGER,PRIMARY KEY(user_email,card_id));
    CREATE TABLE pack_claims(user_email TEXT,pack_id TEXT,card_id TEXT,claimed_at INTEGER,PRIMARY KEY(user_email,pack_id));
    CREATE TABLE pack_openings(id TEXT PRIMARY KEY,user_email TEXT,pack_id TEXT,card_id TEXT,opened_at INTEGER);
    INSERT INTO packs(id,status) VALUES ('p','published');
    INSERT INTO users VALUES ('me',200);
    INSERT INTO cards VALUES ('a'),('b');
    INSERT INTO pack_cards VALUES ('p','a');
    INSERT INTO collection VALUES ('other','a',4,NULL,1);
  `);
  const db = {
    prepare(query) {
      return { bind: (...args) => ({
        first: () => sql.prepare(query).get(...args),
        run: () => ({ meta: sql.prepare(query).run(...args) }),
      }) };
    },
    batch(statements) {
      sql.exec("BEGIN");
      try {
        const results = statements.map(s => s.run());
        sql.exec("COMMIT");
        return results;
      } catch (error) {
        sql.exec("ROLLBACK");
        throw error;
      }
    },
  };
  const post = route(() => ({ member: { email: "me" } }), () => db, async () => {});
  const claim = () => post(null, { params: Promise.resolve({ id: "p" }) });
  const state = () => Object.values(sql.prepare(`SELECT points,
    (SELECT count(*) FROM pack_claims) AS claims,
    (SELECT count(*) FROM pack_openings) AS repeats,
    (SELECT coalesce(sum(quantity),0) FROM collection WHERE user_email='me') AS copies
    FROM users WHERE email='me'`).get());
  return { sql, claim, state };
}

test("already owned via another source blocks even a first claim", async () => {
  const { sql, claim, state } = fixture();
  sql.exec("INSERT INTO pack_cards VALUES ('p','b'); INSERT INTO collection VALUES ('me','a',3,'other',1),('me','b',1,NULL,1)");
  const response = await claim();
  assert.equal(response.status, 409);
  assert.match((await response.json()).error, /コンプリート/);
  assert.deepEqual(state(), [200,0,0,4]);
  sql.close();
});

test("completion blocks repeats without charges, including simultaneous requests", async () => {
  const { sql, claim, state } = fixture();
  assert.equal((await claim()).status, 200);
  assert.equal((await claim()).status, 409);
  assert.deepEqual(state(), [200,1,0,1]);
  sql.exec("UPDATE collection SET quantity=0 WHERE user_email='me'");
  const results = await Promise.all([claim(), claim()]);
  assert.deepEqual(results.map(r => r.status).sort(), [200,409]);
  assert.deepEqual(state(), [100,1,1,1]);
  assert.equal((await claim()).status, 409);
  assert.deepEqual(state(), [100,1,1,1]);
  sql.close();
});

test("failed repeat does not record an opening or deduct coins", async () => {
  const { sql, claim, state } = fixture();
  sql.exec("INSERT INTO pack_claims VALUES ('me','p','a',1); UPDATE users SET points=50");
  assert.equal((await claim()).status, 409);
  assert.deepEqual(state(), [50,1,0,0]);
  sql.exec("UPDATE users SET points=200; CREATE TRIGGER fail BEFORE INSERT ON collection BEGIN SELECT RAISE(ABORT,'failed'); END;");
  assert.equal((await claim()).status, 409);
  assert.deepEqual(state(), [200,1,0,0]);
  sql.close();
});

test("a one-open cap counts the first claim and is independent per player", async () => {
  const {sql, claim, state}=fixture();
  sql.exec("UPDATE packs SET open_limit=-1; INSERT INTO pack_claims VALUES ('other','p','a',1); INSERT INTO pack_cards VALUES ('p','b')");
  assert.equal((await claim()).status,200);
  const before=state();
  const blocked=await claim();
  assert.equal(blocked.status,409);
  assert.match((await blocked.json()).error,/開封上限/);
  assert.deepEqual(state(),before);
  sql.close();
});

test("only one request can consume the last slot, and changing the cap retains past usage", async () => {
  const {sql, claim, state}=fixture();
  sql.exec("UPDATE packs SET open_limit=-2; INSERT INTO pack_claims VALUES ('me','p','a',1); INSERT INTO pack_cards VALUES ('p','b'),('p','c'); INSERT INTO cards VALUES ('c')");
  const results=await Promise.all([claim(),claim()]);
  assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);
  assert.match((await results.find(r=>r.status===409).json()).error,/開封上限/);
  assert.deepEqual(state(),[100,1,1,1]);
  sql.exec("UPDATE packs SET open_limit=-1");
  assert.equal((await claim()).status,409);
  assert.deepEqual(state(),[100,1,1,1]);
  sql.exec("UPDATE packs SET open_limit=0");
  assert.equal((await claim()).status,200);
  assert.deepEqual(state(),[0,1,2,2]);
  sql.close();
});

test("first and repeat draws skip two or more copies from any source", async () => {
  for (const copies of [2, 4]) {
    for (const repeat of [false, true]) {
      const { sql, claim, state } = fixture();
      sql.exec("INSERT INTO pack_cards VALUES ('p','b')");
      sql.prepare("INSERT INTO collection VALUES ('me','a',?,'other',1)").run(copies);
      if (repeat) sql.exec("INSERT INTO pack_claims VALUES ('me','p','a',1)");
      assert.equal((await (await claim()).json()).cardId, "b");
      assert.deepEqual(state(), [repeat ? 100 : 200, 1, Number(repeat), copies + 1]);
      assert.equal((await claim()).status, 409);
      sql.close();
    }
  }
});

test("after trading down to one, concurrent repeats can grant only one more copy", async () => {
  const { sql, claim, state } = fixture();
  sql.exec(`
    INSERT INTO pack_claims VALUES ('me','p','a',1);
    INSERT INTO collection VALUES ('me','a',2,NULL,1);
    UPDATE collection SET quantity=1 WHERE user_email='me';
    INSERT INTO pack_cards VALUES ('p','b');
  `);
  // Prefer the first card on both draws before either batch runs.
  let rank = 0;
  sql.function("random", () => rank++);
  const results = await Promise.all([claim(), claim()]);
  assert.equal(results.filter(r => r.ok).length, 1);
  assert.deepEqual(state(), [100, 1, 1, 2]);
  assert.equal(sql.prepare("SELECT quantity FROM collection WHERE user_email='me' AND card_id='a'").get().quantity, 2);
  assert.equal((await (await claim()).json()).cardId, "b");
  sql.close();
});
