import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";

test("coin grants always deliver gifts, with authorization, atomicity and idempotency", async () => {
  const sql = new DatabaseSync(":memory:");
  sql.exec(`CREATE TABLE users(email TEXT PRIMARY KEY,role TEXT,status TEXT,points INTEGER);
    INSERT INTO users VALUES ('a','player','approved',10),('b','player','approved',0),
      ('c','player','suspended',0),('d','admin','approved',0),('e','player','pending',0);
    CREATE TABLE notifications(id TEXT PRIMARY KEY,user_email TEXT,type TEXT,title TEXT,
      message TEXT,reference_type TEXT,reference_id TEXT,created_at INTEGER,read_at INTEGER);
    CREATE TABLE audit_logs(id TEXT PRIMARY KEY,actor_email TEXT,action TEXT,target_type TEXT,
      target_id TEXT,detail TEXT,created_at INTEGER);`);
  const db = {
    prepare: query => ({ bind: (...args) => () => ({ results: sql.prepare(query).all(...args) }) }),
    batch(statements) {
      sql.exec("BEGIN");
      try {
        const result = statements.map(run => run());
        sql.exec("COMMIT");
        return result;
      } catch (err) { sql.exec("ROLLBACK"); throw err; }
    },
  };
  let admin = false;
  const auth = () => admin ? { member: { email: "d" } } : { response: new Response(null, { status: 403 }) };
  const source = readFileSync(new URL("../app/api/admin/coins/route.ts", import.meta.url), "utf8");
  const post = Function("requireAdmin", "getRawDb",
    stripTypeScriptTypes(source.replace(/^import .*$/gm, "").replace("export async", "async")) + "\nreturn POST;")(auth, () => db);
  const id = crypto.randomUUID();
  const send = (emails, amount = 100, key = id, target, gift) => post(new Request("https://example.org/api/admin/coins", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id: key, emails, amount, target, gift }),
  })).then(res => res.status);
  const balances = () => sql.prepare("SELECT points FROM users ORDER BY email").all().map(p => p.points);
  assert.equal(await send(["a"]), 403);
  const selfId = crypto.randomUUID();
  const addSelf = (amount = 25) => send(undefined, amount, selfId, "self");
  assert.equal(await addSelf(), 403);
  admin = true;
  for (const n of [-1, 0, 1.5, "100", 100001]) assert.equal(await send(["a"], n), 400);
  for (const list of [[], ["a","a"]]) assert.equal(await send(list), 400);
  for (const email of ["c","d","e","missing"]) assert.equal(await send(["a", email]), 409);
  assert.deepEqual(balances(), [10,0,0,0,0]);
  assert.equal(await send(["a","b"]), 200);
  assert.equal(await send(["b","a"]), 200);
  assert.equal(await send(["a","b"], 200), 409);
  assert.equal(await send(["a"]), 409);
  assert.deepEqual(balances(), [10,0,0,0,0]);
  assert.equal(sql.prepare("SELECT count(*) AS n FROM audit_logs").get().n, 1);
  assert.equal(await send(["b"], 1, crypto.randomUUID(), "players", false), 200);
  assert.deepEqual(balances(), [10,0,0,0,0]);
  assert.equal(await send(["a"], 25, selfId, "self"), 400);
  assert.equal(await send(["d"], 25, selfId), 409);
  assert.equal(await addSelf(0), 400);
  assert.equal(await addSelf(100001), 400);
  assert.equal(await addSelf(), 200);
  assert.equal(await addSelf(), 200);
  assert.equal(await addSelf(26), 409);
  assert.equal(await send(["a"], 25, selfId), 409);
  assert.deepEqual(balances(), [10,0,0,0,0]);
  const logs = sql.prepare("SELECT actor_email,detail FROM audit_logs WHERE target_type='gift' AND json_extract(detail,'$.target')='self'").all();
  assert.equal(logs.length, 1);
  assert.equal(logs[0].actor_email, "d");
  assert.deepEqual(JSON.parse(logs[0].detail), { amount: 25, emails: ["d"], target: "self", gift: true, message: "" });
  const sendGift = async (id, emails) => (await post(new Request("https://example.org/api/admin/coins", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({id, emails, amount: 30, gift:true, message:"ありがとう"}),
  }))).status;
  const batch = crypto.randomUUID();
  assert.equal(await sendGift(batch, ["a","c"]),409);
  assert.equal(await sendGift(batch, ["a","b"]),200);
  assert.equal(await sendGift(batch, ["b","a"]),200);
  assert.equal(await sendGift(crypto.randomUUID(), ["a"]),200);
  assert.deepEqual(balances(), [10,0,0,0,0]);
  const inbox = email => sql.prepare("SELECT id FROM notifications WHERE user_email=? AND reference_type='coin-gift' ORDER BY rowid").all(email).map(g=>g.id);
  const gifts = inbox("a");
  assert.equal(inbox("b").length, 3);
  assert.equal(inbox("d").length, 1);
  let recipient = "a";
  assert.equal(gifts.length,3);
  const giftSource=readFileSync(new URL("../app/api/gifts/route.ts",import.meta.url),"utf8");
  const receive=Function("requireApprovedMember","getRawDb",
    stripTypeScriptTypes(giftSource.replace(/^import .*$/gm,"").replace("export async","async"))+"\nreturn POST;")(
      ()=>({member:{email:recipient}}),()=>db);
  async function claim(ids){
    const r=await receive(new Request("https://example.org/api/gifts",{
      method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({ids}),
    }));
    return (await r.json()).total;
  }
  assert.equal(await claim([...inbox("b"), ...inbox("d")]), 0);
  assert.equal(await claim([gifts[0],gifts[0]]), 100);
  assert.equal(await claim(gifts), 60);
  assert.equal(await claim(gifts), 0);
  assert.deepEqual(balances(), [170,0,0,0,0]);
  recipient = "d";
  assert.equal(await claim(inbox("d")), 25);
  assert.equal(await claim(inbox("d")), 0);
  recipient = "b";
  assert.equal(await claim(inbox("b")), 131);
  assert.deepEqual(balances(), [170,131,0,25,0]);
  sql.exec("CREATE TRIGGER fail BEFORE INSERT ON audit_logs BEGIN SELECT RAISE(ABORT,'audit failed'); END;");
  await assert.rejects(send(["a"], 1, crypto.randomUUID()), /audit failed/);
  await assert.rejects(send(undefined, 10, crypto.randomUUID(), "self"), /audit failed/);
  assert.equal(inbox("a").length, 3);
  assert.equal(inbox("d").length, 1);
  assert.deepEqual(balances(), [170,131,0,25,0]);
  sql.close();
});
