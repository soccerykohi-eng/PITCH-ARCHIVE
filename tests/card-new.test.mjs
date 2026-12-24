import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import ts from "typescript";

const source = readFileSync(new URL("../app/components/card-new.ts", import.meta.url), "utf8");
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
});
const day = 86400000;
const start = day * 10;
const cards = [{ id:"a", acquiredAt:start-10 }, { id:"b", acquiredAt:start-20 }];

function screen(storage = new Map()) {
  let now = start, timer, ids, cleanup;
  const window = Object.assign(new EventTarget(), {
    setTimeout(run, delay) { timer = { run, delay }; return 1; },
    clearTimeout() { timer = undefined; },
  });
  const hooks = {
    useState: init => [init(), next => { ids = next; }],
    useEffect: effect => { cleanup = effect(); },
  };
  const api = {};
  Function("require", "exports", "window", "document", "localStorage", "Date", outputText)(
    () => hooks, api, window, new EventTarget(),
    { getItem: key => storage.get(key), setItem: (key,value) => storage.set(key,value) },
    { now: () => now },
  );
  return {
    open(account, list = cards) {
      cleanup?.();
      api.useNewCards(account, list);
      timer.run();
    },
    view: api.markCardViewed,
    badges: () => [...ids],
    expire() { now += timer.delay; timer.run(); },
    hasTimer: () => !!timer,
  };
}

test("viewing removes just that badge, survives reload and stays scoped to the account", () => {
  const storage = new Map();
  const first = screen(storage);
  first.open("one");
  assert.deepEqual(first.badges(), ["a","b"]);
  first.view("one","a",start-10);
  assert.deepEqual(first.badges(), ["b"]);
  const next = screen(storage);
  next.open("one");
  assert.deepEqual(next.badges(), ["b"]);
  next.open("two");
  assert.deepEqual(next.badges(), ["a","b"]);
  next.open("one", [{ id:"a", acquiredAt:start }]);
  assert.deepEqual(next.badges(), ["a"]);
});

test("unseen badges expire at 24 hours without navigation or a manual reload", () => {
  const page = screen();
  page.open("one", [...cards, {id:"expired",acquiredAt:start-day}, {id:"unknown"}]);
  assert.deepEqual(page.badges(), ["a","b"]);
  page.expire();
  assert.deepEqual(page.badges(), ["a"]);
  page.expire();
  assert.deepEqual(page.badges(), []);
  assert.equal(page.hasTimer(), false);
});

test("opening successive cards still clears badges when local storage is blocked", () => {
  const page = screen(null);
  page.open("one");
  for (const c of cards) page.view("one", c.id, c.acquiredAt);
  assert.deepEqual(page.badges(), []);
});
