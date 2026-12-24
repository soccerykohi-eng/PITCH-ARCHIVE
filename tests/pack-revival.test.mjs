import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";
import ts from "typescript";

function fixture(t) {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  db.exec(`CREATE TABLE packs(id TEXT PRIMARY KEY,name,status,publish_at,end_at,open_limit);
    CREATE TABLE audit_logs(id TEXT PRIMARY KEY,actor_email,action,target_type,target_id,detail,created_at);
    CREATE TABLE pack_cards(pack_id,card_id);
    INSERT INTO packs VALUES('old','Classic','archived',1,2,6);
    INSERT INTO pack_cards VALUES('old','a');`);
  const adapter = {
    prepare(sql) {
      const stmt = db.prepare(sql);
      return {bind: (...args) => ({
        first: () => stmt.get(...args),
        run: () => ({meta:stmt.run(...args)}),
      })};
    },
    batch: statements => statements.map(stmt => stmt.run()),
  };
  const source = readFileSync(new URL("../app/api/admin/packs/[id]/publish/route.ts",import.meta.url),"utf8");
  const code = ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}});
  const api = {};
  Function("exports","require",code.outputText)(api,()=>({
    requireAdmin: async () => ({member:{email:"admin"}}),
    getRawDb: () => adapter,
    syncPackSchedule: async () => {},
  }));
  const revive = async days => (await api.POST(new Request("https://example.invalid",{
    method:"POST",body:JSON.stringify({status:"published",reviveDays:days}),
  }),{params:Promise.resolve({id:"old"})})).status;
  return {db,revive};
}

test("revival starts a fresh window on the same pack once",async t=>{
  const {db,revive} = fixture(t);
  assert.equal(await revive(3),200);
  const rows = db.prepare("SELECT * FROM packs").all();
  assert.equal(rows.length,1);
  const [pack] = rows;
  assert.equal(pack.id,"old");
  assert.equal(pack.status,"published");
  assert.equal(pack.end_at-pack.publish_at,3*86400000);
  assert.equal(pack.open_limit,6);
  assert.equal(await revive(7),409);
  assert.equal(db.prepare("SELECT count(*) AS n FROM audit_logs").get().n,1);
});

test("revival checks duration, active slots and cards without logging failed attempts",async t=>{
  const {db,revive} = fixture(t);
  assert.equal(await revive(-1),400);
  db.exec("INSERT INTO packs(id,status) VALUES('a','published'),('b','published'),('c','published')");
  assert.equal(await revive(7),409);
  db.exec("DELETE FROM packs WHERE id='a'; DELETE FROM pack_cards");
  assert.equal(await revive(7),409);
  assert.equal(db.prepare("SELECT status FROM packs WHERE id='old'").get().status,"archived");
  assert.equal(db.prepare("SELECT count(*) AS n FROM audit_logs").get().n,0);
});
