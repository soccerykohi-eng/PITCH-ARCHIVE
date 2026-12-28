import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";

const read = file => readFileSync(new URL("../app/" + file, import.meta.url), "utf8");
const compile = file => stripTypeScriptTypes(read(file).replace(/^import .*$/gm,"").replace(/^export /gm,""));

function fixture() {
  const sql = new DatabaseSync(":memory:");
  sql.exec(`
    CREATE TABLE packs(id TEXT PRIMARY KEY,name,description,status,publish_at,end_at,created_at,open_limit INTEGER DEFAULT 1);
    CREATE TABLE pack_cards(pack_id,card_id,sort_order);
    CREATE TABLE cards(id TEXT PRIMARY KEY,name,position,country,team,rarity,series,image_key,created_at);
    CREATE TABLE collection(user_email,card_id,quantity,acquired_at,source_pack_id);
    CREATE TABLE pack_claims(user_email,pack_id,card_id);
    CREATE TABLE pack_openings(user_email,pack_id,card_id,opened_at);
    CREATE TABLE audit_logs(target_type,target_id,action);
    INSERT INTO packs(id,status,created_at) VALUES ('current','published',4),('past','archived',3),('empty','published',2),('hidden','draft',1);
    INSERT INTO cards(id,image_key) VALUES ('a','card.preview.webp'),('b','/cards/b.webp'),('private','private.webp');
    INSERT INTO pack_cards VALUES ('current','b',2),('current','a',1),('past','b',1),('hidden','private',1);
    INSERT INTO collection VALUES ('u','a',2,3,NULL),('v','b',1,2,NULL);
  `);
  const batches=[];
  const db = {
    prepare(query) {
      const statement = sql.prepare(query);
      const result = (args) => ({ results: statement.all(...args) });
      return { all: () => result([]), bind: (...args) => ({ all: () => result(args) }) };
    },
    batch(statements) {
      batches.push(statements.length);
      return statements.map(s => s.all());
    },
  };
  const sync=Function("getRawDb",compile("pack-schedule.ts")+"\nreturn syncPackSchedule;")(() => db);
  const data=Function("getRawDb","syncPackSchedule",compile("server-data.ts")+"\nreturn { getPacksForUser, getCollections };")(() => db,sync);
  return { ...data, sql, batches };
}

test("pack query count stays constant, ordering and draft visibility are preserved", async () => {
  const { sql, getPacksForUser, batches } = fixture();
  const packs = await getPacksForUser("u");
  assert.deepEqual(packs.map(p => p.id), ["current","past","empty"]);
  assert.deepEqual(packs[0].cards.map(c => c.id), ["a","b"]);
  assert.equal(packs[2].cards.length, 0);
  assert.equal(packs[0].cards[0].previewUrl, packs[0].cards[0].imageUrl+"&size=small");
  assert.equal(packs[0].cards[1].previewUrl, undefined);
  for (let i=0;i<100;i++) sql.prepare("INSERT INTO packs(id,status) VALUES (?,'archived')").run(String(i));
  const admin=await getPacksForUser("u",true);
  assert.equal(admin.length,104);
  assert.equal(admin.find(p=>p.id==="hidden").cards[0].id,"private");
  assert.deepEqual(batches,[3,2,2,2]);
  sql.close();
});

test("schedule expires releases and fills only remaining slots in order", async () => {
  const { sql, getPacksForUser }=fixture();
  sql.exec(`UPDATE packs SET end_at=1 WHERE id='empty';
    INSERT INTO packs(id,status,publish_at) VALUES ('a','scheduled',2),('b','scheduled',3),('c','scheduled',4);`);
  const packs=await getPacksForUser("u",true);
  assert.deepEqual(packs.filter(p=>p.status==="published").map(p=>p.id).sort(), ["a","b","current"]);
  assert.equal(packs.find(p=>p.id==="c").status,"scheduled");
  sql.close();
});

test("batched friend collections stay scoped to the requested owners",async () => {
  const { sql, getCollections }=fixture();
  const one=await getCollections(["u"]);
  assert.deepEqual([...one.keys()],["u"]);
  const both=await getCollections(["u","v"]);
  assert.equal(both.get("u")[0].quantity,2);
  assert.equal(both.get("v")[0].id,"b");
  assert.ok(!("owner" in both.get("v")[0]));
  sql.close();
});

test("album progress counts distinct cards and complete series from current holdings", () => {
  const stats = Function(compile("components/album-stats.ts")+"\nreturn albumStats;")();
  const cards = [
    { id:"a", series:"One", rarity:"CORE" },
    { id:"b", series:"One", rarity:"RARE" },
    { id:"c", series:"Two", rarity:"ICON" },
  ];
  assert.equal(stats([], new Map()).complete, 0);
  const owned = new Map([["a", 3], ["c", 1]]);
  const result = stats(cards, owned);
  assert.deepEqual(result.rarity, { CORE:1, RARE:0, ELITE:0, ICON:1 });
  assert.deepEqual(result.series.get("One"), { collected:1, total:2 });
  assert.equal(result.complete, 1);
  owned.set("b", 1);
  assert.equal(stats(cards, owned).complete, 2);
  owned.delete("c");
  assert.equal(stats(cards, owned).complete, 1);
});

test("dashboard reads never clean up traded cards or query retired announcements", async () => {
  const db = {
    prepare(sql) {
      assert.match(sql, /^\s*SELECT\b/i);
      assert.doesNotMatch(sql, /\b(announcements|news|delete)\b/i);
      return { bind() { return this; }, all: async () => ({ results:[] }) };
    },
    batch: async statements => statements.map(() => ({ results:[] })),
  };
  const get = Function("getRawDb","getPacksForUser","getCollection","favoriteList","favoriteIds",
    compile("server-dashboard.ts")+"\nreturn getDashboardData;")(
    () => db, async () => [], async () => [], () => ({}), () => [],
  );
  for (const role of ["admin","user"]) {
    const result = await get({ role, email:"u", status:"approved" });
    assert.deepEqual(result.gifts, []);
    assert.equal(result.trades, 0);
  }
});

test("admin counts both sides of friendships and trades without scanning them per user", () => {
  const sql = new DatabaseSync(":memory:");
  sql.exec(`
    CREATE TABLE users(email TEXT PRIMARY KEY,display_name,avatar_key,role,status,points,last_seen_at,created_at);
    CREATE TABLE google_identities(user_email TEXT UNIQUE);
    CREATE TABLE collection(user_email,quantity);
    CREATE TABLE pack_openings(user_email);
    CREATE TABLE pack_claims(user_email);
    CREATE TABLE friendships(user_a_email,user_b_email);
    CREATE TABLE trades(proposer_email,recipient_email);
    INSERT INTO users(email) VALUES ('a'),('b'),('c'),('d');
    INSERT INTO friendships VALUES ('a','b'),('b','c');
    INSERT INTO trades VALUES ('a','b'),('b','a'),('c','b');
  `);
  const query = read("server-dashboard.ts").match(/SELECT u\.email,[\s\S]*?ORDER BY u\.created_at DESC/)[0];
  const rows = sql.prepare(query).all();
  assert.deepEqual(Object.fromEntries(rows.map(r=>[r.email,[r.friendCount,r.tradeCount]])),
    {a:[1,2],b:[2,3],c:[1,1],d:[0,0]});
  assert.doesNotMatch(query,/FROM (friendships|trades) WHERE [^\n]*u\.email/);
  sql.close();
});

test("only legacy recovery is cached, current releases still expire on the next request",async()=>{
  const {sql,getPacksForUser,batches}=fixture();
  sql.exec("INSERT INTO audit_logs VALUES ('pack','hidden','pack.publish')");
  const first=await getPacksForUser("u",true);
  assert.equal(first.find(p=>p.id==="hidden").status,"archived");
  sql.exec("UPDATE packs SET end_at=1 WHERE id='current'");
  const second=await getPacksForUser("v",true);
  assert.equal(second.find(p=>p.id==="current").status,"archived");
  assert.deepEqual(batches,[3,2,2,2]);
  sql.close();
});

test("admin card aggregates count owners once, preserve empty cards and do not multiply pack counts",()=>{
  const {sql}=fixture();
  const query=read("api/admin/cards/route.ts").match(/SELECT id,name,[\s\S]*?ORDER BY created_at DESC/)[0];
  sql.exec("INSERT INTO collection VALUES ('w','b',4,1,NULL)");
  const rows=sql.prepare(query).all();
  assert.deepEqual(Object.fromEntries(rows.map(r=>[r.id,[r.ownerCount,r.packCount]])),
    {a:[1,1],b:[2,2],private:[0,1]});
  sql.close();
});
