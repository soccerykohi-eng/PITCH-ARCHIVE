import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import ts from "typescript";
import { createRequire } from "node:module";

const require=createRequire(import.meta.url);
const secret="local-regression-test";
const guestId="550e8400-e29b-41d4-a716-446655440000";

function load(path,modules={}) {
  const source=readFileSync(new URL("../app/"+path,import.meta.url),"utf8");
  const {outputText}=ts.transpileModule(source,{compilerOptions:{
    module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX,
  }});
  const exports={};
  Function("require","exports",outputText)(name=>Object.hasOwn(modules,name) ? modules[name] : require(name),exports);
  return exports;
}
const session=load("session.ts");
const lineBrowser=load("line-browser.ts");

function fixture() {
  const sql=new DatabaseSync(":memory:");
  sql.exec(`
    PRAGMA foreign_keys=ON;
    CREATE TABLE users(email TEXT PRIMARY KEY,display_name TEXT NOT NULL,avatar_key TEXT,role TEXT NOT NULL,
      status TEXT NOT NULL,points INTEGER NOT NULL DEFAULT 0,created_at INTEGER NOT NULL,last_seen_at INTEGER);
    CREATE TABLE google_identities(google_sub TEXT PRIMARY KEY,user_email TEXT NOT NULL UNIQUE REFERENCES users(email) ON DELETE CASCADE,
      google_email TEXT,google_name TEXT,created_at INTEGER NOT NULL,last_login_at INTEGER NOT NULL);
    CREATE TABLE admin_google_identities(google_sub TEXT PRIMARY KEY,admin_email TEXT NOT NULL UNIQUE REFERENCES users(email));
  `);
  let jar={};
  const cookies=async()=>({get:name=>jar[name]===undefined ? undefined : {value:jar[name]}});
  const batches=[];
  const db={
    prepare(query) {
      const statement=sql.prepare(query);
      return {bind:(...args)=>({ all:()=>({results:statement.all(...args)}),first:()=>statement.get(...args),run:()=>statement.run(...args) })};
    },
    batch(statements) {
      batches.push(statements.length);
      sql.exec("BEGIN");
      try {
        const results=statements.map(s=>s.all());
        sql.exec("COMMIT");
        return results;
      } catch (error) {
        sql.exec("ROLLBACK");
        throw error;
      }
    },
  };
  const dbModule={getRawDb:()=>db};
  const auth=load("server-auth.ts",{
    "cloudflare:workers":{env:{SESSION_SECRET:secret}},
    "next/headers":{cookies},"@/db":dbModule,"./session":session,
  });
  const google=load("google-auth.ts",{"./server-auth":auth,"./session":session});
  const create=load("api/auth/google/create/route.ts",{
    "next/headers":{cookies},"@/app/server-auth":auth,"@/app/google-auth":google,
    "@/app/session":session,"@/db":dbModule,
  });
  const insertUser=(email,role="player",status="approved")=>sql.prepare(
    "INSERT INTO users(email,display_name,role,status,points,created_at) VALUES (?,?,?,?,123,1)"
  ).run(email,"Existing player",role,status);
  const users=()=>sql.prepare("SELECT * FROM users ORDER BY email").all();
  const linked=()=>sql.prepare("SELECT * FROM google_identities").all();
  const pending=async(sub)=>session.createSignedFlowToken({purpose:"google-pending",googleSub:sub,googleEmail:"example@example.invalid"},secret);
  const setCookies=value=>{jar=value;};
  const post=()=>create.POST(new Request("https://example.invalid/api/auth/google/create",{method:"POST"}));
  return {sql,auth,insertUser,users,linked,pending,setCookies,post,batches,cookies,dbModule};
}

test("anonymous requests and stale valid session cookies never create or revive users",async()=>{
  const f=fixture();
  try {
    for(let i=0;i<10;i++) assert.equal(await f.auth.getMember(),null);
    assert.deepEqual(f.batches,[]);
    f.setCookies({[session.GUEST_SESSION_COOKIE]:await session.createGuestSessionToken(guestId,secret)});
    for(let i=0;i<10;i++) {
      assert.equal(await f.auth.getMember(),null);
      assert.equal((await f.auth.requireMember()).response.status,401);
    }
    assert.equal(f.users().length,0);
    // Old, unlinked player sessions still work if the real account exists.
    const email=session.guestPrincipal(guestId);
    f.insertUser(email);
    assert.equal((await f.auth.getMember()).points,123);
    assert.equal(f.users()[0].display_name,"Existing player");
    f.sql.prepare("DELETE FROM users WHERE email=?").run(email);
    assert.equal(await f.auth.getMember(),null);
    assert.equal(f.users().length,0);
  } finally {f.sql.close();}
});

test("an admin session also cannot recreate a deleted account",async()=>{
  const f=fixture();
  try {
    f.setCookies({[session.ADMIN_SESSION_COOKIE]:await session.createAdminSessionToken(secret)});
    assert.equal(await f.auth.getMember(),null);
    assert.equal(f.users().length,0);
    f.insertUser("admin@pitcharchive.local","admin");
    assert.equal((await f.auth.requireAdmin()).member.role,"admin");
    assert.equal(f.users().length,1);
  } finally {f.sql.close();}
});

test("account creation requires a valid signed Google pending flow",async()=>{
  const f=fixture();
  try {
    for(const value of [undefined,"not-signed",await session.createSignedFlowToken({purpose:"google-oauth",mode:"login"},secret)]) {
      f.setCookies({[session.GOOGLE_PENDING_COOKIE]:value});
      assert.equal((await f.post()).status,400);
    }
    assert.equal(f.users().length,0);
    assert.equal(f.linked().length,0);
  } finally {f.sql.close();}
});

test("simultaneous and retried registrations with the same Google identity share one account",async()=>{
  const f=fixture();
  try {
    f.setCookies({[session.GOOGLE_PENDING_COOKIE]:await f.pending("google-sub-1")});
    const responses=await Promise.all(Array.from({length:12},()=>f.post()));
    assert.equal(responses.filter(r=>r.status===201).length,1);
    assert.equal(responses.filter(r=>r.status===200).length,11);
    assert.equal(f.users().length,1);
    assert.equal(f.linked().length,1);
    const email=f.linked()[0].user_email;
    for(const response of responses) {
      const cookie=response.headers.getSetCookie().find(s=>s.startsWith(session.GUEST_SESSION_COOKIE+"="));
      const token=cookie.split(";")[0].slice(session.GUEST_SESSION_COOKIE.length+1);
      const id=await session.verifyGuestSessionToken(token,secret);
      assert.equal(session.guestPrincipal(id),email);
    }
    f.sql.prepare("UPDATE users SET display_name='Keep this name',points=250,status='suspended' WHERE email=?").run(email);
    assert.equal((await f.post()).status,200);
    assert.deepEqual(f.users().map(u=>[u.email,u.display_name,u.points,u.status]),[[email,"Keep this name",250,"suspended"]]);
    f.setCookies({[session.GOOGLE_PENDING_COOKIE]:await f.pending("different-google-sub")});
    assert.equal((await f.post()).status,201);
    assert.equal(f.users().length,2);
  } finally {f.sql.close();}
});

test("registration with a Google subject belonging to the admin creates no player",async()=>{
  const f=fixture();
  try {
    f.insertUser("admin@pitcharchive.local","admin");
    f.sql.prepare("INSERT INTO admin_google_identities VALUES (?,?)").run("admin-sub","admin@pitcharchive.local");
    f.setCookies({[session.GOOGLE_PENDING_COOKIE]:await f.pending("admin-sub")});
    assert.equal((await f.post()).status,409);
    assert.equal(f.users().length,1);
    assert.equal(f.linked().length,0);
  } finally {f.sql.close();}
});

test("LINE OAuth entry shows an external browser handoff without starting Google OAuth",async()=>{
  const lineUA="Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Mobile Safari Line/15.20.0";
  assert.equal(lineBrowser.isLineBrowser(lineUA),true);
  assert.equal(lineBrowser.isLineBrowser("Mozilla/5.0 Chrome/120.0 Safari/537.36"),false);
  assert.equal(lineBrowser.isLineBrowser(null),false);
  assert.equal(new URL(lineBrowser.LINE_SHARE_URL).searchParams.get("openExternalBrowser"),"1");
  let started=0;
  const route=load("api/auth/google/start/route.ts",{
    "@/app/google-auth":{beginGoogleOAuth:async()=>{started++;return {url:"https://accounts.google.com/example",cookie:"flow=1"};}},
    "@/app/server-auth":{getSessionIdentity:async()=>null},
    "@/app/line-browser":lineBrowser,"@/app/session":session,
  });
  const response=await route.GET(new Request("https://example.invalid/api/auth/google/start",{headers:{"user-agent":lineUA}}));
  assert.equal(response.status,303);
  assert.equal(new URL(response.headers.get("location")).searchParams.get("google"),"browser");
  assert.equal(started,0);
  const normal=await route.GET(new Request("https://example.invalid/api/auth/google/start"));
  assert.equal(normal.status,302);
  assert.equal(started,1);
});

test("a shared registration URL needs a valid pending cookie, and LINE shows the handoff",async()=>{
  const f=fixture();
  try {
    let ua="";
    const page=load("page.tsx",{
      "./account-gateway":{default:function Gateway(){}},
      "./server-auth":f.auth,"./session":session,"./line-browser":lineBrowser,"@/db":f.dbModule,
      "next/headers":{cookies:f.cookies,headers:async()=>new Headers({"user-agent":ua})},
      "next/navigation":{redirect:()=>{throw new Error("Unexpected redirect");}},
    });
    const render=()=>page.default({searchParams:Promise.resolve({google:"new"})});
    assert.equal((await render()).props.google,"expired");
    f.setCookies({[session.GOOGLE_PENDING_COOKIE]:await f.pending("verified-sub")});
    assert.equal((await render()).props.google,"new");
    assert.equal((await f.post()).status,201);
    assert.equal((await render()).props.google,"registered");
    ua="Mozilla/5.0 Line/15.20.0";
    assert.equal((await render()).props.inLine,true);
    assert.equal(f.users().length,1);
  } finally {f.sql.close();}
});

test("Google callback sends returning players straight home and recovers from provider outages",async()=>{
  const f=fixture();
  try {
    const email=session.guestPrincipal(guestId);
    f.insertUser(email);
    f.sql.prepare("INSERT INTO google_identities VALUES ('sub',?,NULL,NULL,1,1)").run(email);
    const google=load("google-auth.ts",{"./server-auth":f.auth,"./session":session});
    let offline=false;
    const callback=load("api/auth/google/callback/route.ts",{
      "next/headers":{cookies:f.cookies},"@/app/audit":{},"@/app/server-auth":f.auth,
      "@/app/google-auth":{...google,fetchGoogleIdentity:async()=>{
        if (offline) throw new Error("timeout");
        return {sub:"sub",name:"Player",email:"test@example.invalid"};
      }},
      "@/app/session":session,"@/db":f.dbModule,
    });
    f.setCookies({[session.GOOGLE_OAUTH_COOKIE]:await session.createSignedFlowToken({
      purpose:"google-oauth",state:"state",mode:"login",codeVerifier:"test",
    },secret)});
    const run=()=>callback.GET(new Request("https://example.invalid/api/auth/google/callback?state=state&code=test"));
    const ok=await run();
    assert.equal(ok.status,303);
    assert.equal(ok.headers.get("location"),"https://example.invalid/home");
    assert.ok(ok.headers.getSetCookie().some(c=>c.startsWith(session.GUEST_SESSION_COOKIE+"=")));
    offline=true;
    const failed=await run();
    assert.equal(failed.headers.get("location"),"https://example.invalid/?google=unavailable&reason=L02");
    assert.ok(failed.headers.getSetCookie().every(c=>c.includes("Max-Age=0")));
    assert.equal(f.users().length,1);
  } finally {f.sql.close();}
});

test("only transient Google profile reads retry, never the code exchange",async t=>{
  const google=load("google-auth.ts",{
    "./server-auth":{getGoogleClient:()=>({clientId:"test",clientSecret:"test"})},
    "./session":session,
  });
  const request=new Request("https://example.invalid/api/auth/google/callback");
  const calls=[];
  let status=503;
  t.mock.method(globalThis,"fetch",async url=>{
    calls.push(url);
    if (url===google.GOOGLE_TOKEN_ENDPOINT) return Response.json({access_token:"test"});
    if (calls.length===2) return new Response(null,{status});
    return Response.json({sub:"test"});
  });
  assert.equal((await google.fetchGoogleIdentity(request,"test","test")).sub,"test");
  assert.deepEqual(calls,[google.GOOGLE_TOKEN_ENDPOINT,google.GOOGLE_USERINFO_ENDPOINT,google.GOOGLE_USERINFO_ENDPOINT]);
  calls.length=0;
  status=401;
  assert.equal(await google.fetchGoogleIdentity(request,"test","test"),null);
  assert.equal(calls.length,2);
});

test("D1 failures at startup offer recovery without disclosing the database error", async()=>{
  const page=load("page.tsx",{
    "./account-gateway":{ServiceUnavailable:function Unavailable(){}},
    "./server-auth":{getMember:async()=>{throw Error("D1 exceeded daily limit (internal)")}},
    "./session":session,"./line-browser":lineBrowser,"@/db":{},
    "next/headers":{headers:async()=>new Headers()},
  });
  const result=await page.default({searchParams:Promise.resolve({})});
  assert.deepEqual(result.props,{limited:true});
});
