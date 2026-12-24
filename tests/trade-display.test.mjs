import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import ts from "typescript";

const source = readFileSync(new URL("../app/trade-display.ts", import.meta.url), "utf8");
const { outputText } = ts.transpileModule(source, { compilerOptions: {
  module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
} });
const helpers = {};
Function("exports", outputText)(helpers);
const { tradeCardSides, tradeSections } = helpers;

const offeredCard = { id: "offered" };
const requestedCard = { id: "requested" };
const trade = { id: "test", status: "pending", offeredCard, requestedCard };

test("trade display labels the cards from the viewing user's perspective", () => {
  assert.deepEqual(tradeCardSides({ ...trade, direction: "outgoing" }), { give: offeredCard, receive: requestedCard });
  assert.deepEqual(tradeCardSides({ ...trade, direction: "incoming" }), { give: requestedCard, receive: offeredCard });
  assert.equal(tradeCardSides({ ...trade, direction: "incoming", requestedCard: null }).give, null);
});

test("only pending trades appear in inbox or sent, completed trades remain in history", () => {
  const incoming = { ...trade, id: "in", direction: "incoming" };
  const outgoing = { ...trade, id: "out", direction: "outgoing" };
  const past = ["accepted","declined","cancelled"].map((status,i) => ({ ...trade, direction: "incoming", id: String(i), status }));
  const rows = [incoming, ...past, outgoing];
  assert.deepEqual(tradeSections(rows), { incoming: [incoming], outgoing: [outgoing], history: past });
  assert.equal(tradeSections(Array.from({ length: 12 }, (_,i) => ({ ...incoming, id: String(i), status: "accepted" }))).history.length, 10);
});
