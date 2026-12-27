import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const app = await readFile(new URL("../app/archive-app.tsx", import.meta.url), "utf8");
const css = await readFile(new URL("../app/globals.css", import.meta.url), "utf8");
const opening = await readFile(new URL("../app/components/pack-opening-experience.tsx", import.meta.url), "utf8");

test("presents packs with focused Japanese opening states", () => {
  assert.match(app, /CURRENT PACK/);
  assert.match(app, /firstOpen \? "初回無料" : "1回 100 COINS"/);
  assert.match(app, /firstOpen \? "無料でパックを開ける" : "100コインでパックを開ける"/);
  assert.match(app, /収録カードを見る/);
  assert.match(app, /<h1>パック<\/h1>/);
  const screen = app.slice(app.indexOf('<section className="packs-heading">'), app.indexOf('<TabsContent value="collection"'));
  assert.match(screen, /公開中 \{publishedPacks\.length\}件/);
  assert.match(screen, /publishedPacks\.map/);
  assert.match(screen, /公開中のパックはありません/);
  assert.doesNotMatch(screen, /archivedPacks|過去パック|TabsTrigger|pack-view-switch/);
  assert.doesNotMatch(css, /past-pack-list|is-past-pack-view|pack-view-switch/);
  assert.match(app, /className="pack-balance"/);
  assert.match(app, /dashboard\.session\.points\.toLocaleString\("ja-JP"\)/);
  assert.match(css, /packs-heading>\.pack-balance/);
});

test("fits the active mobile pack screen to the usable viewport", () => {
  assert.match(css, /network-shell:has\(\.network-page \.packs-heading\)/);
  assert.match(css, /height:100dvh;min-height:100svh;overflow:hidden/);
  assert.match(css, /padding-bottom:calc\(84px \+ env\(safe-area-inset-bottom\)\)/);
  assert.match(css, /pack-view-content[\s\S]*?flex:1/);
  assert.match(css, /pack-showcase[\s\S]*?flex:1 1 auto/);
  assert.match(css, /featured-pack-actions[\s\S]*?grid-template-columns:1\.25fr 1fr/);
});

test("cycles enlarged included cards inside each pack showcase", () => {
  assert.doesNotMatch(app, /pack\.cards\.slice\(0, 1\)/);
  assert.match(app, /className="pack-showcase pack-card-carousel"/);
  assert.match(app, /setCardIndex\(\(index\) => \(index \+ offset \+ cardCount\) % cardCount\)/);
  assert.match(app, /Math\.abs\(distance\) >= 32/);
  assert.match(app, /前の収録カード/);
  assert.match(app, /次の収録カード/);
  assert.match(css, /pack-carousel-card\.is-center[\s\S]*?scale\(1\.08\)/);
  assert.match(css, /touch-action:pan-y/);
});

test("makes the first draw free and charges 100 coins for repeat draws", async () => {
  const claim = await readFile(new URL("../app/api/packs/[id]/claim/route.ts", import.meta.url), "utf8");
  assert.match(claim, /const REOPEN_COST=100/);
  assert.match(claim, /const paid=\(count\?\.total \?\? 0\)>0/);
  assert.match(claim, /UPDATE users SET points=points-\?/);
  assert.match(claim, /points>=\?/);
  assert.match(claim, /INSERT INTO pack_claims/);
  assert.match(claim, /INSERT INTO pack_openings/);
  assert.match(claim, /quantity=collection\.quantity\+1/);
  assert.match(claim, /開封上限/);
  assert.match(opening, /pack\.openCount === 0 \? "無料で開封" : "100コインで開封"/);
});

test("keeps pack claiming behavior in one native full-screen state machine", () => {
  assert.match(app, /<PackOpeningExperience/);
  assert.match(opening, /type PackOpeningPhase="ready" \| "opening" \| "reveal" \| "result" \| "error" \| "closing"/);
  assert.match(opening, /fetch\(`\/api\/packs\/\$\{pack\.id\}\/claim`/);
  assert.match(opening, /distance >= THRESHOLD/);
  assert.match(opening, /MIN_OPENING_MS=700/);
  assert.match(opening, /createPortal\(overlay,document\.body\)/);
  assert.match(css, /\.pack-opening-overlay \{ position:fixed;inset:0;[\s\S]*?height:100dvh/);
  assert.doesNotMatch(opening, /AlertDialog|DialogContent/);
});

test("uses a two-column catalog and restrained rarity result screens", () => {
  assert.match(app, /<span>\{pack\.cards\.length\} CARDS<\/span>/);
  assert.match(app, /<span className="drawn-label">所持<\/span>/);
  assert.match(css, /\.pack-catalog-grid \{ grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
  assert.match(css, /\.native-revealed-card img \{[\s\S]*?max-height:58dvh/);
  for (const rarity of ["rare", "elite", "icon"]) {
    assert.match(css, new RegExp(`\\.pack-opening-overlay\\.rarity-${rarity}`));
  }
  assert.match(opening, /\{resultCard\.rarity\} · \{resultCard\.series\}/);
  assert.match(css, /prefers-reduced-motion:reduce/);
});

test("removes pack opening modal hacks and only fades the fixed overlay when closing", () => {
  assert.doesNotMatch(app, /pack-open-dialog|draw-result-dialog|drawnCard|packSwipeDistance/);
  assert.doesNotMatch(css, /body:has\(\.pack-open-dialog\)/);
  assert.match(css, /\.pack-opening-overlay\.phase-closing \{ opacity:0;pointer-events:none; \}/);
  assert.match(opening, /document\.body\.style\.overflow="hidden"/);
  assert.match(opening, /document\.body\.style\.overflow=previous/);
});

test("catalog marks all currently owned cards independently of the last draw", async () => {
  const { default: ts } = await import("typescript");
  const { default: React } = await import("react");
  const { renderToStaticMarkup } = await import("react-dom/server");
  const source = app.match(/^function getOwnedIds\([\s\S]*?^}/m)[0] + "\n" + app.match(/^function PackCardCatalog\([\s\S]*?^}\s*$/m)[0];
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { jsx: ts.JsxEmit.React, target: ts.ScriptTarget.ES2022 },
  });
  const Catalog = Function("React", "useState", "CardTile", "NativeBackButton", outputText + "\nreturn PackCardCatalog;")(
    React, React.useState, ({ card }) => card.id, () => null,
  );
  assert.match(app, /<PackCardCatalog\s+pack=\{viewingPack\}\s+collection=\{dashboard.collection\}/);
  const cards = ["first", "traded", "last"].map(id => ({ id }));
  const render = (collection, claimedCardId = "last") => renderToStaticMarkup(
    React.createElement(Catalog, { pack: { cards, claimedCardId }, collection }),
  );
  const full = render(cards.map(card => ({ ...card, quantity: 1 })));
  assert.equal(full.match(/class="drawn-label"/g)?.length, 3);
  assert.equal(full.match(/is-selected/g)?.length, 3);
  const partial = render([{ id: "traded", quantity: 2 }, { id: "last", quantity: 0 }]);
  assert.equal(partial.match(/class="drawn-label"/g)?.length, 1);
  assert.match(partial, /traded<span class="drawn-label">所持/);
  assert.doesNotMatch(render([]), /drawn-label|is-selected/);
  assert.match(render([{ id: "first", quantity: 1 }], null), /first<span class="drawn-label">所持/);
});

test("shows unique pack progress and the release deadline in Japan time", async () => {
  const { default: ts } = await import("typescript");
  const { default: React } = await import("react");
  const { renderToStaticMarkup } = await import("react-dom/server");
  const source = app.match(/^function PublicPack\([\s\S]*?^}$/m)[0];
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { jsx: ts.JsxEmit.React, target: ts.ScriptTarget.ES2022 },
  });
  const icon = () => null;
  const Pack = Function("React", "useState", "useRef", "Button", "Sparkles", "ChevronLeft", "ChevronRight", "PackageOpen", "ArchiveImage", outputText + "\nreturn PublicPack;")(
    React, React.useState, React.useRef, "button", icon, icon, icon, icon, "img",
  );
  const cards = ["a", "b"].map(id => ({ id, name: id }));
  function render(owned, endAt = null, openLimit = 0, openCount = 0) {
    return renderToStaticMarkup(React.createElement(Pack, {
      pack: { name: "TEST", cards, endAt, openLimit, openCount },
      ownedIds: new Set(owned),
    }));
  }
  assert.match(render([], null, 5, 2), /残り 3 \/ 5 回/);
  const capped = render([], null, 2, 3);
  assert.match(capped, /残り 0 \/ 2 回/);
  assert.match(capped, /<button disabled="">開封上限に達しました/);
  assert.match(render(["a","b"], null, 2, 2), /コンプリート済み/);
  const partial = render(["a", "a", "other"], Date.UTC(2026, 11, 31, 15, 30));
  assert.match(partial, /1 \/ 2 種類/);
  assert.match(partial, /1\/1 00:30 終了（日本時間）/);
  assert.doesNotMatch(partial, /コンプリート/);
  const complete = render(["a", "b"]);
  assert.match(complete, /<button disabled="">コンプリート済み<\/button>/);
  assert.doesNotMatch(complete, /初回無料|コインで開ける/);
  assert.match(complete, /収録カードを見る/);
  assert.doesNotMatch(partial, /disabled=""/);
  assert.match(render([]), /0 \/ 2 種類/);
});
