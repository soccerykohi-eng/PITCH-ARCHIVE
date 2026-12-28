import assert from "node:assert/strict";
import test from "node:test";
import { register } from "node:module";

// Node does not provide the Workers virtual module. The signed-out home
// page needs no bindings. Keep the actual built worker and HTML renderer.
register(new URL("./fixtures/worker-loader.mjs", import.meta.url));

test("renders the signed-out PITCH ARCHIVE page with installable app metadata", async () => {
  const workerUrl = new URL("../dist/server/index.js", import.meta.url);
  workerUrl.searchParams.set("test", `${process.pid}-${Date.now()}`);
  const { default: worker } = await import(workerUrl.href);

  const response = await worker.fetch(
    new Request("http://localhost/", {
      headers: { accept: "text/html" },
    }),
    {
      ASSETS: {
        fetch: async () => new Response("Not found", { status: 404 }),
      },
    },
    {
      waitUntil() {},
      passThroughOnException() {},
    },
  );

  assert.equal(response.status, 200);
  assert.match(
    response.headers.get("content-type") ?? "",
    /^text\/html\b/i,
  );
  const html = await response.text();
  assert.match(html, /<title>PITCH ARCHIVE<\/title>/);
  assert.match(html, /<meta[^>]+name="application-name"[^>]+content="PITCH ARCHIVE"/);
  assert.match(html, /<link[^>]+rel="manifest"[^>]+href="\/site.webmanifest"/);
  assert.match(html, /Googleで続ける/);
});

test("signed-out deep links render login or LINE guidance without a streamed redirect", async () => {
  const {default: worker} = await import("../dist/server/index.js");
  for (const [path, agent, expected] of [
    ["/collection", "Mobile Safari", /Googleで続ける/],
    ["/home", "Mobile Safari", /Googleで続ける/],
    ["/collection/lineup", "Line/15.1", /外部ブラウザで開く/],
  ]) {
    const response = await worker.fetch(
      new Request("http://localhost"+path, {headers:{accept:"text/html","user-agent":agent}}),
      {ASSETS:{fetch:async () => new Response(null,{status:404})}},
      {waitUntil(){},passThroughOnException(){}},
    );
    const html = await response.text();
    assert.equal(response.status,200);
    assert.doesNotMatch(html,/NEXT_REDIRECT/);
    assert.match(html,expected);
  }
});

test("login recovery shows only known diagnostic codes", async () => {
  const {default: worker} = await import("../dist/server/index.js");
  for (const reason of ["L07", "L08", "unknown"]) {
    const response = await worker.fetch(
      new Request("http://localhost/?google=unavailable&reason="+reason, {headers:{accept:"text/html"}}),
      {ASSETS:{fetch:async () => new Response(null,{status:404})}},
      {waitUntil(){},passThroughOnException(){}},
    );
    const html = await response.text();
    assert.equal(html.includes("エラー "),reason!=="unknown");
    if (reason==="L07") assert.match(html,/日次上限の場合は日本時間の午前9時/);
  }
});
