import {test} from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {readFileSync,readdirSync} from "node:fs";
import {stripTypeScriptTypes} from "node:module";

const read = path => readFileSync(path,"utf8");
const sql = read("drizzle/0023_dashboard_indexes.sql");
const make = Function("env","requireAdmin","getRawDb","migration","fetch",
  stripTypeScriptTypes(read("app/api/admin/d1/route.ts").replace(/^import .*$/gm,"").replace(/^export /gm,""))+"\nreturn {GET,POST}");

test("admin installation is guarded, repeatable and indexes the actual queries", async t=>{
  const s=new DatabaseSync(":memory:");
  t.after(()=>s.close());
  for (const f of readdirSync("drizzle").filter(x=>x.endsWith(".sql") && x<"0023").sort()) s.exec(read("drizzle/"+f));
  const db={
    prepare:q=>({bind:value=>({first:()=>s.prepare(q).get(value)}),run:()=>s.exec(q)}),
    batch:items=>items.map(item=>item.run()),
  };
  let admin=false;
  const api=make({},()=>admin?{member:{}}:{response:new Response(null,{status:403})},()=>db,sql);
  const req=new Request("https://example.invalid",{method:"POST",headers:{"X-Install-Indexes":"0023"}});
  assert.equal((await api.GET()).status,403);
  assert.equal((await api.POST(req)).status,403);
  admin=true;
  assert.deepEqual(await (await api.GET()).json(),{ready:false,usage:"unconfigured"});
  for(let i=0;i<2;i++) assert.equal((await api.POST(req)).status,200);
  assert.equal((await (await api.GET()).json()).ready,true);
  const queries=[...read("app/api/social/route.ts").matchAll(/prepare\(`(SELECT (?:user_a_email AS|id,proposer_email)[^`]+)`/g),
    ...read("app/server-dashboard.ts").matchAll(/prepare\(`(SELECT n.id[^`]+)`/g)];
  assert.equal(queries.length,3);
  for(const [,query] of queries){
    const plan=s.prepare("EXPLAIN QUERY PLAN "+query.replace(/\?[12]/g,"?")).all(...Array(query.split("?").length-1).fill("a"));
    assert.ok(plan.some(r=>r.detail.includes("idx_")));
    assert.ok(!plan.some(r=>/^SCAN (friendships|trades|n)\b/.test(r.detail)));
  }
});

test("analytics cache is admin-only and credentials stay out of responses", async()=>{
  let calls=0;
  const api=make({CF_ANALYTICS_ACCOUNT_ID:"account",CF_ANALYTICS_TOKEN:"sensitive"},()=>({member:{}}),
    ()=>({prepare:()=>({bind:()=>({first:()=>({n:4})})})}),sql,
    async()=>{calls++;return Response.json({data:{viewer:{accounts:[{d1AnalyticsAdaptiveGroups:[{sum:{rowsRead:1234,rowsWritten:567}}]}]}}})});
  for(let i=0;i<2;i++){
    const body=await (await api.GET()).json();
    assert.equal(body.usage.read,1234);
    assert.equal(body.usage.written,567);
    assert.ok(!JSON.stringify(body).includes("sensitive"));
  }
  assert.equal(calls,1);
});
