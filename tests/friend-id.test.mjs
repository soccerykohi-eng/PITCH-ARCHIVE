import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import ts from "typescript";

const source = readFileSync(new URL("../app/friend-id.ts", import.meta.url), "utf8");
const { outputText } = ts.transpileModule(source, { compilerOptions: {
  module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
} });
const helpers = {};
Function("exports", outputText)(helpers);
const { normalizeFriendId } = helpers;

test("accepts the game's friend ID format and normalizes keyboard and paste variants", () => {
  for (const input of ["PA-ABCD2345", "abcd2345", "paabcd2345", " ＰＡ－ＡＢＣＤ２３４５ ", "pa–abcd 2345"]) {
    assert.equal(normalizeFriendId(input), "PA-ABCD2345");
  }
});

test("does not silently truncate or accept disallowed characters, URLs, or unrelated text", () => {
  for (const input of ["", "PA-ABCD234", "PA-ABCD23456", "PA-ABCI0234", "PA-ABCD234O", "XX-ABCD2345", "https://example.invalid/PA-ABCD2345"]) {
    assert.equal(normalizeFriendId(input), null);
  }
});
