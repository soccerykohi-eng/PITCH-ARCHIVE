import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const [app,css]=await Promise.all([
  readFile(new URL("../app/archive-app.tsx",import.meta.url),"utf8"),
  readFile(new URL("../app/globals.css",import.meta.url),"utf8"),
]);

test("orders the mobile menu like a native account hub",() => {
  const profile=app.indexOf('className="menu-profile"');
  const today=app.indexOf('<p className="menu-section-label">今日</p>',profile);
  const bonus=app.indexOf("<DailyBonus",today);
  const other=app.indexOf('<p className="menu-section-label">その他</p>',bonus);
  assert.ok(profile>=0 && today>profile && bonus>today && other>bonus);
  assert.match(app,/className="menu-profile"[^>]*=> router.push\("\/settings"\)/);
  assert.doesNotMatch(app,/menu-section-label">アカウント|<strong>アカウント設定|<strong>管理者Googleアカウント|<strong>Googleアカウント/);
  assert.doesNotMatch(app,/\/notifications|<Bell|unreadCount|\/exchange|カード交換所/);
  assert.match(css,/\.menu-page>\.root-page-title\{margin-bottom:4px\}/);
  assert.match(css,/\.menu-page>\.menu-profile\{width:100%;grid-template-columns:68px/);
});

test("menu shows the member ID, social shortcuts and seven bonus days", async () => {
  const shortcuts = await readFile(new URL("../app/components/menu-shortcuts.tsx", import.meta.url), "utf8");
  assert.match(app, /<FriendCode notify=\{setNotice\}/);
  assert.match(shortcuts, /navigator\.clipboard\.writeText\(code\)/);
  assert.match(shortcuts, /href="\/friends\/requests"/);
  assert.match(shortcuts, /href="\/friends\/trades"/);
  assert.match(shortcuts, /<GiftBox showLabel/);
  assert.match(app, /Array\.from\(\{length:\s*7\}/);
  assert.match(app, /day <= daily\.streak/);
});
