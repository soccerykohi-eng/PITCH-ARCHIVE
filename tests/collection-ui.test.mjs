import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const [shell,viewer,css]=await Promise.all([
  readFile(new URL("../app/archive-app.tsx",import.meta.url),"utf8"),
  readFile(new URL("../app/components/collection-card-viewer.tsx",import.meta.url),"utf8"),
  readFile(new URL("../app/globals.css",import.meta.url),"utf8"),
]);

const app = shell + await readFile(new URL("../app/components/card-book.tsx", import.meta.url), "utf8");

test("uses one collection tab without collection rewards",() => {
  assert.equal((app.match(/<TabsContent value="collection"/g) ?? []).length,1);
  assert.doesNotMatch(app,/CollectionMilestones/);
  assert.doesNotMatch(app,/\/api\/collection-milestones/);
});

test("keeps search, series, duplicate, and compound rarity filters with reset",() => {
  assert.match(app,/選手名・クラブ・シリーズで検索/);
  assert.match(app,/\["ALL","CORE","RARE","ELITE","ICON"\]/);
  assert.match(app,/すべてのシリーズ/);
  assert.match(app,/重複のみ/);
  assert.match(app,/絞り込みをリセット/);
  assert.match(app,/openCard\(card, visibleCollection\)/);
});

test("renders a stable responsive card grid and quantity badge",() => {
  assert.match(app,/duplicate-card-badge/);
  assert.match(app,/×\{card\.quantity\}/);
  assert.match(css,/\.collection-grid \.shared-card>img \{[^}]*aspect-ratio:5\/7;object-fit:contain/);
  assert.match(css,/@media \(max-width:767px\)[\s\S]*?\.collection-grid \{ gap:9px; \}/);
});

test("uses a native portal viewer with filtered paging, swipe, fade close, and scroll lock",() => {
  assert.match(app,/<CollectionCardViewer/);
  assert.match(viewer,/createPortal\(viewer,document\.body\)/);
  assert.match(viewer,/Math\.abs\(distance\) >= 50/);
  assert.match(viewer,/document\.body\.style\.overflow="hidden"/);
  assert.match(css,/\.collection-viewer \{ position:fixed;inset:0;/);
  assert.match(css,/\.collection-viewer\.is-closing \{ opacity:0;pointer-events:none; \}/);
  assert.match(css,/padding:calc\(env\(safe-area-inset-top\)/);
});

test("card viewer keeps favorites and zoom without foil or expandable details", async () => {
  const styles = await readFile(new URL("../app/player.css", import.meta.url), "utf8");
  assert.doesNotMatch(viewer, /光沢|>詳細<|pitch:foil|setMore|onPointerMove|pa-foil/);
  assert.doesNotMatch(styles, /pa-foil|--glint/);
  assert.match(viewer, /お気に入り/);
  assert.match(viewer, /setZoom\(v=>!v\)/);
  assert.match(styles, /\.collection-viewer-image\.zoom/);
});

test("collection and book share the same search, filter sheet and saved layout", async () => {
  const book = await readFile(new URL("../app/components/card-book.tsx",import.meta.url),"utf8");
  const styles = await readFile(new URL("../app/player.css",import.meta.url),"utf8");
  assert.match(shell, /<CardBook open=\{openCard\}/);
  assert.match(book, /book \? all : dashboard\.collection/);
  assert.match(book, /<dialog ref=\{sheet\}/);
  assert.match(book, /onClick=\{\(\) => openCard\(card, visibleCollection\)\}/);
  assert.match(book, /localStorage\.setItem\("pitch:collection-columns"/);
  assert.match(book, /\[2, 3, 4\]\.includes\(saved\)/);
  assert.match(book, /aria-label="お気に入りのみ"/);
  assert.match(styles, /\.album-grid img \{[^}]*object-fit:contain/);
  assert.match(styles, /\.album-tools \{ position:sticky; top:0/);
});
