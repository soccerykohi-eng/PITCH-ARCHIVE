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
