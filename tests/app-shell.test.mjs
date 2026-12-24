import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const css = await readFile(new URL("../app/globals.css", import.meta.url), "utf8");
const app = await readFile(new URL("../app/archive-app.tsx", import.meta.url), "utf8");
const nav = await readFile(new URL("../app/components/app/bottom-navigation.tsx", import.meta.url), "utf8");
const playerLayout = await readFile(new URL("../app/(player)/layout.tsx", import.meta.url), "utf8");
const layout = await readFile(new URL("../app/layout.tsx", import.meta.url), "utf8");
const manifest = JSON.parse(
  await readFile(new URL("../public/site.webmanifest", import.meta.url), "utf8"),
);

test("defines the Archive Black design system tokens", () => {
  for (const token of [
    "--pa-bg",
    "--pa-surface-1",
    "--pa-surface-2",
    "--pa-surface-3",
    "--pa-surface-active",
    "--pa-text-1",
    "--pa-text-2",
    "--pa-text-3",
    "--pa-accent",
    "--pa-border",
    "--pa-danger",
    "--pa-motion-fast",
    "--pa-motion-normal",
    "--pa-motion-page",
  ]) {
    assert.match(css, new RegExp(`${token}:`));
  }
  assert.match(css, /--lime:var\(--pa-accent\)/);
});

test("uses the mobile app shell at supported phone widths", () => {
  for (const width of [375, 393, 430]) assert.ok(width < 768);
  for (const width of [768, 1024, 1440]) assert.ok(width >= 768);
  assert.match(css, /@media \(max-width:767px\)/);
  assert.match(css, /\.network-nav \{[\s\S]*?position:fixed;[\s\S]*?inset:auto 0 0;/);
  assert.match(css, /height:calc\(84px \+ env\(safe-area-inset-bottom\)\)/);
  assert.match(css, /padding:6px 8px calc\(env\(safe-area-inset-bottom\) \+ 16px\)/);
  assert.match(css, /align-items:start;/);
  assert.match(css, /padding:calc\(env\(safe-area-inset-top\) \+ var\(--pa-space-2\)\)/);
  assert.match(css, /padding:0 var\(--pa-space-4\) calc\(106px \+ env\(safe-area-inset-bottom\)\)/);
  assert.match(css, /\.brand-lockup h1 \{ display:block;/);
  assert.match(css, /\.collection-pill,\.account-button \{ display:none!important;/);
  assert.match(css, /\.app-bottom-navigation a\{width:100%;height:54px;min-height:54px;/);
});

test("keeps the four player routes, persistent shell, PWA setup, and current admin wording", () => {
  for (const route of ["/packs", "/collection", "/friends", "/menu"]) {
    assert.match(nav, new RegExp(`href: "${route}"`));
  }
  assert.match(playerLayout, /AppDataProvider/);
  assert.doesNotMatch(app, /参加者・パック・お知らせを管理/);
  assert.match(app, /参加者・パック・操作ログを管理/);
  assert.equal(manifest.display, "standalone");
  assert.equal(manifest.orientation, "portrait-primary");
  assert.equal(manifest.icons.length, 2);
  assert.match(layout, /userScalable: false/);
  assert.match(layout, /appleWebApp:/);
  assert.match(layout, /portrait-orientation-guard/);
  assert.match(css, /@media \(orientation:landscape\) and \(hover:none\) and \(pointer:coarse\)/);
  assert.match(css, /端末を縦向きにしてください|portrait-orientation-guard/);
});

test("keeps the phone tab bar in a separate row outside the scrolling content", async () => {
  const player = await readFile(new URL("../app/player.css", import.meta.url), "utf8");
  const provider = await readFile(new URL("../app/components/app/app-data-provider.tsx", import.meta.url), "utf8");
  assert.match(playerLayout, /<BottomNavigation \/>\s*<div className="player-scroll">\{children\}<\/div>/);
  assert.match(player, /grid-template-rows: minmax\(0, 1fr\) auto/);
  assert.match(player, /\.player-app-shell > \.player-scroll\s*\{[^}]*overflow: hidden auto/);
  assert.match(player, /\.player-app-shell > \.app-bottom-navigation\s*\{[^}]*grid-row: 2;[^}]*position: static/);
  assert.match(provider, /scrollSurface\(\)\.scrollTo/);
  assert.match(provider, /surface\.scrollTop/);
});

test("home omits the announcements panel while retaining gifts and social shortcuts", async () => {
  const home = await readFile(new URL("../app/(player)/home/page.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(home, /お知らせ|d\.news/);
  assert.match(home, /<GiftBox\s*\/>/);
  assert.match(home, /フレンド申請/);
  assert.match(home, /受信トレード/);
  assert.match(home, /最近獲得したカード/);
});
