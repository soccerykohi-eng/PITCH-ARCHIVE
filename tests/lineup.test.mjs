import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { stripTypeScriptTypes } from "node:module";
import { readFileSync } from "node:fs";

const read = path => readFileSync(new URL("../"+path, import.meta.url),"utf8");
const source = (read("app/lineup.ts")+"\n"+read("app/api/lineup/route.ts"))
  .replace(/^import .*$/gm,"").replace(/^export /gm,"");
const migration = read("drizzle/0022_best_eleven.sql");
const build = Function("migration","requireApprovedMember","getRawDb",
  stripTypeScriptTypes(source)+"\nreturn {GET, PUT, place, reshape, validLineup};").bind(null, migration);

function fixture(migrated = true) {
  const sql = new DatabaseSync(":memory:");
  sql.exec(`PRAGMA foreign_keys=ON;
    CREATE TABLE users(email TEXT PRIMARY KEY);
    CREATE TABLE collection(user_email TEXT,card_id TEXT,quantity INTEGER,PRIMARY KEY(user_email,card_id));
    INSERT INTO users VALUES ('a'),('b');
    INSERT INTO collection VALUES ('a','one',2),('a','two',1),('b','three',1);`);
  if (migrated) sql.exec(migration);
  const db = {
    prepare(query) {
      const stmt = () => sql.prepare(query);
      return { all: () => ({results:stmt().all()}), run: () => ({meta:stmt().run()}), bind: (...args) => ({
        all: () => ({results:stmt().all(...args)}),
        run: () => ({meta:stmt().run(...args)}),
      }) };
    },
    batch(items) {
      sql.exec("BEGIN");
      try {
        const results = items.map(item => item.run());
        sql.exec("COMMIT");
        return results;
      } catch (error) {
        sql.exec("ROLLBACK");
        throw error;
      }
    },
  };
  const api = email => {
    const {GET,PUT} = build(() => ({member:{email}}), () => db);
    return {read:async () => (await GET()).json(), save:body => PUT({json:async () => body})};
  };
  return {sql, a:api("a"), b:api("b")};
}

test("lineup swaps, moves and changes formation without losing any starters", () => {
  const {place,reshape,validLineup} = build();
  const slots = Array.from({length:11},(_,i)=>String(i));
  const team = {slots,formation:"4-3-3",revision:""};
  assert.equal(validLineup(team),true);
  const swapped = place(slots,0,"2");
  assert.deepEqual(swapped.slice(0,3),["2","1","0"]);
  const moved = place(place(swapped,1,null),1,"0");
  assert.deepEqual(moved.slice(0,3),["2","0",null]);
  for (const f of ["3-5-2","4-4-2","4-3-3"]) {
    const next = reshape(team,f);
    assert.equal(next.slots[10],"10");
    assert.deepEqual(next.slots.slice().sort(),slots.slice().sort());
  }
});

test("lineup rejects malformed, duplicate, unowned and stale saves atomically", async () => {
  const {sql,a,b} = fixture();
  const team = await a.read();
  assert.equal(team.slots.length,11);
  team.slots[0]="one";
  team.slots[1]="one";
  assert.equal((await a.save(team)).status,400);
  team.slots[1]="two";
  assert.equal((await a.save({...team,formation:"invalid"})).status,400);
  assert.equal((await a.save({...team,slots:[]})).status,400);
  assert.equal((await b.save(team)).status,409);
  assert.equal((await a.save(team)).status,200);
  const saved = await a.read();
  assert.deepEqual(saved.slots,team.slots);
  assert.equal((await b.read()).slots[0],null);
  assert.equal((await a.save({...team,formation:"3-5-2"})).status,409);
  assert.equal((await a.save({...saved,slots:saved.slots.with(2,"three")})).status,409);
  assert.deepEqual(await a.read(),saved);
  assert.equal((await a.save({...saved,formation:"3-5-2",slots:saved.slots.reverse()})).status,200);
  assert.equal((await a.read()).formation,"3-5-2");
  assert.deepEqual((await a.read()).slots,saved.slots);
  sql.close();
});

test("only losing the last copy clears its slot, even after reacquisition", async () => {
  const {sql,a} = fixture();
  const team = await a.read();
  team.slots[0]="one";
  team.slots[1]="two";
  await a.save(team);
  sql.exec("UPDATE collection SET quantity=1 WHERE card_id='one'");
  assert.equal((await a.read()).slots[0],"one");
  sql.exec("DELETE FROM collection WHERE card_id='one'; INSERT INTO collection VALUES ('a','one',1)");
  assert.deepEqual((await a.read()).slots.slice(0,2),[null,"two"]);
  sql.close();
});

test("unmigrated reads are side-effect free and first saves can race safely", async () => {
  const {sql,a,b} = fixture(false);
  const team = await a.read();
  assert.equal(sql.prepare("SELECT count(*) n FROM sqlite_master WHERE name LIKE 'lineup%'").get().n,0);
  team.slots[0] = "one";
  const other = {...team,slots:team.slots.with(0,"three")};
  const responses = await Promise.all([a.save(team),b.save(other)]);
  assert.deepEqual(responses.map(r => r.status),[200,200]);
  sql.exec(migration);
  assert.deepEqual((await a.read()).slots,team.slots);
  assert.deepEqual((await b.read()).slots,other.slots);
  assert.equal(sql.prepare("SELECT sum(quantity) n FROM collection").get().n,4);
  sql.close();
});
