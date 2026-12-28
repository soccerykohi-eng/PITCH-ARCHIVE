import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import ts from "typescript";
const load = (name, mods = {}) => {
  const out = {};
  Function(
    "require",
    "exports",
    ts.transpileModule(fs.readFileSync("app/" + name + ".ts", "utf8"), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText,
  )((m) => mods[m], out);
  return out;
};
function fixture(t, q = 1) {
  const s = new DatabaseSync(":memory:");
  t.after(() => s.close());
  for (let f of fs
    .readdirSync("drizzle")
    .filter((x) => x.endsWith(".sql"))
    .sort())
    s.exec(fs.readFileSync("drizzle/" + f, "utf8"));
  for (let x of "abcd")
    s.prepare("insert into users(email,display_name,status,created_at,friend_id)values(?,?,'approved',1,?)").run(
      x,
      x,
      x,
    );
  for (let x of "xyz")
    s.prepare(
      "insert into cards(id,name,position,country,rating,rarity,series,card_type,season,image_key,created_at)values(?,?,'','',1,'CORE','','','','',1)",
    ).run(x, x);
  s.exec(
    "insert into friendships values('a','b','a','accepted',1,1),('c','d','c','accepted',1,1),('a','d','a','accepted',1,1); insert into collection(user_email,card_id,quantity,acquired_at) values('a','x'," +
      q +
      ",1),('b','y',1,1),('c','x',1,1),('d','z',1,1);insert into trades values('t','a','b','x','y','pending',1,1),('u','c','d','x','z','pending',1,1)",
  );
  const db = {
    prepare(sql) {
      let st = s.prepare(sql);
      return {
        bind(...a) {
          return {
            first: () => st.get(...a),
            run: () => ({ meta: st.run(...a) }),
            all: () => ({ results: st.all(...a) }),
          };
        },
      };
    },
    batch(st) {
      db.before?.();
      s.exec("BEGIN");
      try {
        let r = st.map((x) => x.run());
        s.exec("COMMIT");
        return r;
      } catch (e) {
        s.exec("ROLLBACK");
        throw e;
      }
    },
  };
  const api = (email) =>
    load("api/social/route", {
      "@/app/server-auth": { requireApprovedMember: async () => ({ member: { email } }) },
      "@/app/server-data": { getCollections: async () => new Map(), publicCard: (c) => c },
      "@/db": { getRawDb: () => db },
    });
  const act = (email, action = "accept", tradeId = "t", extra = {}) =>
    api(email).POST(
      new Request("https://local.invalid", {
        method: "POST",
        body: JSON.stringify({ action: "trade." + action, tradeId, ...extra }),
      }),
    );
  const state = () => [
    s.prepare("select group_concat(user_email||':'||card_id||quantity) x from collection").get().x,
    s.prepare("select group_concat(id||':'||status) x from trades").get().x,
  ];
  const qty = (u, c) =>
    s.prepare("select quantity from collection where user_email=? and card_id=?").get(u, c)?.quantity ?? 0;
  const status = (id) => s.prepare("select status from trades where id=?").get(id).status;
  return { s, db, api, act, state, qty, status };
}

test("both parties give exactly one, unrelated trades stay pending and favorites follow ownership", async (t) => {
  for (const n of [1, 2, 3]) {
    const f = fixture(t, n);
    f.s.prepare("update collection set quantity=? where user_email='b'").run(n);
    f.s.exec("insert into card_showcase values('a','x',0),('b','y',0)");
    assert.equal((await f.act("b")).status, 200);
    assert.deepEqual([f.qty("a", "x"), f.qty("b", "y"), f.qty("a", "y"), f.qty("b", "x")], [n - 1, n - 1, 1, 1]);
    assert.equal(f.status("u"), "pending");
    assert.equal(f.status("t"), "accepted");
    assert.equal(f.s.prepare("select count(*) n from card_showcase").get().n, n === 1 ? 0 : 2);
    assert.equal((await f.act("b")).status, 409);
  }
});
test("cancellation between read and batch leaves collections and receipts untouched", async (t) => {
  const f = fixture(t);
  const before = f.state()[0];
  f.db.before = () => f.s.exec("update trades set status='cancelled' where id='t'");
  assert.equal((await f.act("b")).status, 409);
  assert.equal(f.state()[0], before);
  assert.equal(f.status("t"), "cancelled");
  assert.equal(f.s.prepare("select count(*) n from audit_logs where action='trade.accept'").get().n, 0);
});
test("simultaneous accepts cannot spend the last copy twice, but a spare keeps a valid proposal", async (t) => {
  for (const n of [1, 2]) {
    const f = fixture(t, n);
    f.s.exec("update trades set proposer_email='a' where id='u'");
    const result = await Promise.all([f.act("b"), f.act("d", "accept", "u")]);
    assert.equal(result.filter((r) => r.ok).length, n);
    assert.equal(f.qty("b", "x") + f.qty("d", "x"), n);
    assert.equal(f.qty("a", "x"), 0);
    assert.equal(f.qty("a", "y") + f.qty("a", "z"), n);
    assert.equal(f.s.prepare("select sum(quantity) n from collection").get().n, n + 3);
  }
});
test("create deduplicates both directions even on concurrent submissions", async (t) => {
  const f = fixture(t);
  f.s.exec("delete from trades");
  const send = () => f.act("a", "create", "", { targetEmail: "b", offeredCardId: "x", requestedCardId: "y" });
  assert.deepEqual((await Promise.all([send(), send()])).map((r) => r.status).sort(), [200, 409]);
  assert.equal(
    (await f.act("b", "create", "", { targetEmail: "a", offeredCardId: "y", requestedCardId: "x" })).status,
    409,
  );
});
test("invalidated trades and non-participants cannot change inventory", async (t) => {
  for (const change of [
    "update users set status='suspended' where email='a'",
    "delete from friendships",
    "insert into collection values('b','x',NULL,1,1)",
  ]) {
    const f = fixture(t);
    f.s.exec(change);
    const before = f.state()[0];
    assert.equal((await f.act("c")).status, 409);
    assert.equal(f.status("t"), "pending");
    assert.equal((await f.act("b")).status, 409);
    assert.equal(f.state()[0], before);
    assert.equal(f.status("t"), "cancelled");
  }
});
test("decline and cancel check the actor and report stale actions", async (t) => {
  const f = fixture(t);
  assert.equal((await f.act("b", "cancel")).status, 409);
  assert.equal((await f.act("a", "decline")).status, 409);
  assert.equal((await f.act("b", "decline")).status, 200);
  assert.equal((await f.act("a", "cancel")).status, 409);
  assert.equal((await f.act("c", "cancel", "u")).status, 200);
  assert.equal((await f.act("d", "decline", "u")).status, 409);
});
test("old pending trades stay visible even with 30 newer history items", async (t) => {
  const f = fixture(t);
  for (let i = 2; i <= 31; i++)
    f.s.prepare("insert into trades values(?,'a','b','x','y','declined',?,?)").run("h" + i, i, i);
  const items = (await (await f.api("b").GET(new Request("https://local.invalid"))).json()).trades;
  assert.equal(items.length, 11);
  assert.deepEqual(
    items.filter((t) => t.status === "pending").map((t) => t.id),
    ["t"],
  );
});

test("failure during delivery rolls back all cards, status and receipt", async (t) => {
  const f = fixture(t, 2);
  const before = f.state();
  f.s.exec(`CREATE TRIGGER delivery_error BEFORE INSERT ON collection
    WHEN NEW.user_email='b' AND NEW.card_id='x'
    BEGIN SELECT RAISE(ABORT,'delivery error'); END;`);
  await assert.rejects(f.act("b"), /delivery error/);
  assert.deepEqual(f.state(), before);
  assert.equal(f.s.prepare("SELECT COUNT(*) n FROM audit_logs WHERE action='trade.accept'").get().n, 0);
});

test("background social reads skip card queries only for the same user and unchanged relationships and trades", async t => {
  const {api,s,db}=fixture(t);
  const prepare=db.prepare.bind(db);
  let cardQueries=0;
  db.prepare=query=>{
    if (/FROM cards|card_showcase/.test(query)) cardQueries++;
    return prepare(query);
  };
  const read=(email,version)=>api(email).GET(new Request("https://local.invalid",{
    headers:version ? {"X-Social-Version":version} : {},
  }));
  const initial=await read("a");
  const version=initial.headers.get("X-Social-Version");
  assert.ok(version);
  assert.ok(cardQueries>0);
  cardQueries=0;
  assert.equal((await read("a",version)).status,204);
  assert.equal(cardQueries,0);
  assert.equal((await read("b",version)).status,200);
  s.exec("UPDATE trades SET status='declined' WHERE id='t'");
  const updated=await read("a",version);
  assert.equal(updated.status,200);
  s.exec("DELETE FROM friendships WHERE user_b_email='d'");
  assert.equal((await read("a",updated.headers.get("X-Social-Version"))).status,200);
});
