import assert from "node:assert/strict";
import test from "node:test";
import { packSchedule } from "../app/admin-overview.ts";

test("orders planned releases and endings across packs, omitting past releases", () => {
  const packs = [
    { id: "next", status: "scheduled", publishAt: 20, endAt: 40 },
    { id: "live", status: "published", publishAt: 5, endAt: 10 },
    { id: "other", status: "scheduled", publishAt: 30, endAt: null },
  ];
  assert.deepEqual(packSchedule(packs).map(e => [e.id, e.label, e.at]), [
    ["live", "終了", 10],
    ["next", "公開", 20],
    ["other", "公開", 30],
    ["next", "終了", 40],
  ]);
  assert.equal(packs[0].id, "next");
});

test("excludes inactive packs and missing timestamps", () => {
  assert.deepEqual(packSchedule([
    { status: "archived", publishAt: 1, endAt: 2 },
    { status: "draft", publishAt: 3, endAt: 4 },
    { status: "published", endAt: null },
    { status: "scheduled", publishAt: null, endAt: null },
  ]), []);
});

test("coin grants have a dedicated admin tab and shortcut, with history under overview", async () => {
  const { readFile } = await import("node:fs/promises");
  const app = await readFile(new URL("../app/archive-app.tsx", import.meta.url), "utf8");
  const overview = await readFile(new URL("../app/components/admin-overview.tsx", import.meta.url), "utf8");
  assert.match(app, /\["coins", "コイン配布", Coins\]/);
  assert.match(app, /openAdmin\("coins"\)/);
  assert.match(app, /adminView === "coins" && participants \? \(\s*<CoinGrant/);
  assert.equal(app.match(/<CoinGrant/g)?.length, 1);
  assert.doesNotMatch(app, /"ツール"|adminView === "operations"/);
  assert.match(overview, /<summary>操作履歴<\/summary>\s*\{showLogs && <AdminOperations/);
});
