"use client";
import { useState } from "react";
import { LockKeyhole, Trophy } from "lucide-react";
import { useAppData } from "./app/app-data-provider";
import { catalog, useFavorites } from "./album";
import type { SharedCard } from "../types";

export default function CardBook({
  open,
}: {
  open: (card: SharedCard, cards: SharedCard[]) => void;
}) {
  const { dashboard } = useAppData();
  const { ids } = useFavorites(dashboard.session.email);
  const [columns, resize] = useState(3);
  const [order, sort] = useState("series");
  const [onlyStars, star] = useState(false);
  const [filters, set] = useState<Record<string, string>>({});
  const cards = catalog(dashboard);
  const owned = new Map(dashboard.collection.map((c, i) => [c.id, i]));
  const fields = {
    series: "シリーズ",
    position: "ポジション",
    country: "国籍",
    team: "クラブ",
    rarity: "レアリティ",
  };
  const keys = Object.keys(fields) as (keyof typeof fields)[];
  const rank = ["ICON", "ELITE", "RARE", "CORE"];
  const visible = cards.filter(
    (c) =>
      (!onlyStars || (ids.includes(c.id) && owned.has(c.id))) &&
      keys.every((k) => !filters[k] || filters[k] === c[k]),
  );
  if (order === "date")
    visible.sort(
      (a, b) => (owned.get(a.id) ?? Infinity) - (owned.get(b.id) ?? Infinity),
    );
  if (order === "rarity")
    visible.sort((a, b) => rank.indexOf(a.rarity) - rank.indexOf(b.rarity));
  const groups = new Map<string, SharedCard[]>();
  for (const c of visible) {
    const key = order === "series" ? c.series : "全シリーズ";
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(c);
  }
  const scope = visible.filter((c) => owned.has(c.id));
  return (
    <section className="pa-book">
      <div className="pa-actions">
        {keys.map((k) => (
          <select
            aria-label={fields[k]}
            key={k}
            value={filters[k] || ""}
            onChange={(e) => set({ ...filters, [k]: e.target.value })}
          >
            <option value="">{fields[k]}</option>
            {[...new Set(cards.map((c) => c[k]).filter(Boolean))]
              .sort()
              .map((v) => (
                <option key={v}>{v}</option>
              ))}
          </select>
        ))}
        <button aria-pressed={onlyStars} onClick={() => star(!onlyStars)}>
          ★ お気に入り
        </button>
        <button
          onClick={() => {
            set({});
            star(false);
            sort("series");
          }}
        >
          リセット
        </button>
      </div>
      <div className="pa-line pa-actions">
        <select
          aria-label="表示順"
          value={order}
          onChange={(e) => sort(e.target.value)}
        >
          <option value="series">シリーズ別</option>
          <option value="date">入手順</option>
          <option value="rarity">レアリティ順</option>
        </select>
        {[2, 3, 4].map((n) => (
          <button
            key={n}
            aria-pressed={columns === n}
            onClick={() => resize(n)}
          >
            {n}列
          </button>
        ))}
      </div>
      {!visible.length && <p>該当するカードはありません</p>}
      {[...groups].map(([key, list]) => {
        const full = cards.filter(
          (c) => order !== "series" || c.series === key,
        );
        const count = full.filter((c) => owned.has(c.id)).length;
        return (
          <section key={key} className="pa-panel">
            <div className="pa-line">
              <strong>{key || "未分類"}</strong>
              {count === full.length && (
                <Trophy aria-label="コンプリート" color="#ffd46a" size={18} />
              )}
              <span>
                {count} / {full.length} ·{" "}
                {Math.floor((100 * count) / full.length)}%
              </span>
            </div>
            <progress aria-label="収集率" value={count} max={full.length} />
            <div
              className="pa-grid"
              style={{
                gridTemplateColumns: `repeat(${columns}, minmax(0,1fr))`,
              }}
            >
              {list.map((c) =>
                owned.has(c.id) ? (
                  <button key={c.id} onClick={() => open(c, scope)}>
                    <img loading="lazy" src={c.imageUrl} alt={c.name} />
                    {ids.includes(c.id) && <b>★</b>}
                    {c.acquiredAt && Date.now() - c.acquiredAt < 86400000 ? (
                      <small>NEW</small>
                    ) : null}
                  </button>
                ) : (
                  <div key={c.id} aria-label="未所持">
                    <LockKeyhole size={16} />
                    <small>{c.rarity}</small>
                  </div>
                ),
              )}
            </div>
          </section>
        );
      })}
    </section>
  );
}
