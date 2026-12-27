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
