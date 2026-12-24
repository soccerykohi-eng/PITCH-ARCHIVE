import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { stripTypeScriptTypes } from "node:module";
import test from "node:test";

const compile = path => stripTypeScriptTypes(readFileSync("app/" + path + ".ts", "utf8")
  .replace(/^import .*$/gm, "").replace(/^export /gm, ""));

test("admins can set, copy and clear a cumulative limit after publication without editing the release", async t => {
  const sql = new DatabaseSync(":memory:");
  t.after(() => sql.close());
  for (const file of readdirSync("drizzle").filter(f => f.endsWith(".sql")).sort())
    sql.exec(readFileSync("drizzle/" + file, "utf8"));
  const db = {
    prepare(query) {
      const s = sql.prepare(query);
      return { bind: (...args) => ({ first: () => s.get(...args), run: () => ({ meta:s.run(...args) }) }) };
    },
    batch: statements => statements.map(s => s.run()),
  };
  let allowed = true;
  const auth = () => allowed ? {member:{email:"admin"}} : {response:new Response(null,{status:403})};
  const route = (path, method) => Function("getRawDb","requireAdmin",
    [compile("pack-limit"),compile("audit"),compile("api/admin/packs/"+path+"route"),"return "+method].join("\n"))(() => db,auth);
  const create = route("", "POST");
  const update = route("[id]/", "PATCH");
  const copy = route("[id]/duplicate/", "POST");
  const req = data => ({json:async()=>data});
  const stored = id => sql.prepare("SELECT open_limit FROM packs WHERE id=?").get(id).open_limit;
  const {id} = await (await create(req({name:"test",openLimit:5}))).json();
  assert.equal(stored(id),-5);
  sql.prepare("UPDATE packs SET status='published' WHERE id=?").run(id);
  const ctx = {params:Promise.resolve({id})};
  const set = openLimit => update(req({openLimit}),ctx);
  for (const bad of [-1,1.2,null,"1",false,Number.MAX_SAFE_INTEGER+1]) assert.equal((await set(bad)).status,400);
  assert.equal((await set(1)).status,200);
  assert.equal(stored(id),-1);
  const duplicate = await (await copy(null,ctx)).json();
  assert.equal(stored(duplicate.id),-1);
  assert.equal((await update(req({name:"changed",openLimit:4}),ctx)).status,400);
  assert.equal((await set(0)).status,200);
  allowed=false;
  assert.equal((await set(4)).status,403);
  assert.equal(stored(id),0);
  assert.equal(sql.prepare("SELECT COUNT(*) n FROM audit_logs WHERE action='pack.limit'").get().n,2);
});
