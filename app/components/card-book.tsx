"use client";
import ArchiveImage from "./archive-image";

import { useEffect, useSyncExternalStore, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Network, ChevronRight, ArrowDownUp, Check, Grid2X2, Grid3X3, LayoutGrid, LockKeyhole, Search, SlidersHorizontal, Star, Trophy, X } from "lucide-react";
import { useAppData } from "./app/app-data-provider";
import { catalog, useFavorites } from "./album";
import { albumStats } from "./album-stats";
import { useNewCards } from "./card-new";
import type { SharedCard } from "../types";

const fields = { series: "シリーズ", position: "ポジション", country: "国籍", team: "クラブ" };
const keys = Object.keys(fields) as (keyof typeof fields)[];
const rarities = ["ALL","CORE","RARE","ELITE","ICON"] as const;
const orders = { date: "入手順", series: "シリーズ別", rarity: "レアリティ順", name: "選手名順" };
type Order = keyof typeof orders;
const initial = { series: "", position: "", country: "", team: "", rarity: "ALL", duplicates: false, favorites: false };

export default function CardBook({ open: openCard, totalCardCount }: {
  open: (card: SharedCard, cards: SharedCard[]) => void;
  totalCardCount: number;
}) {
  const { dashboard } = useAppData();
  const { ids } = useFavorites();
  const newIds = useNewCards(dashboard.session.email, dashboard.collection);
  const [book, setBook] = useState(false);
  const savedColumns = useSyncExternalStore(subscribeColumns, readColumns, defaultColumns);
  const [override, resize] = useState<number>();
  const columns = override ?? savedColumns;
  const [order, sort] = useState<Order>("date");
  const [query, search] = useState("");
  const [filters, setFilters] = useState(initial);
  const sheet = useRef<HTMLDialogElement>(null);
  const toolbar = useRef<HTMLDivElement>(null);
  const [previousOrder, setPreviousOrder] = useState<Order>("series");
  function switchView(nextBook: boolean) {
    if (book === nextBook) return;
    setPreviousOrder(order);
    sort(previousOrder);
    setBook(nextBook);
  }
  // Start new results at the first row if the toolbar is pinned during a search.
  useEffect(() => {
    const bar = toolbar.current;
    const pane = bar?.closest(".player-scroll");
    if (!pane || !bar || pane.scrollTop === 0) return;
    const top = bar.previousElementSibling?.getBoundingClientRect().bottom;
    if (top != null && top < pane.getBoundingClientRect().top)
      pane.scrollTop += top - pane.getBoundingClientRect().top;
  }, [query, filters, order]);
  const owned = useMemo(() => new Map(dashboard.collection.map((card, i) => [card.id, i])), [dashboard.collection]);
  const all = useMemo(() => catalog(dashboard), [dashboard]);
  const options = useMemo(() => new Map(keys.map(key => [
    key, [...new Set(all.map(card => card[key]).filter(Boolean))].sort(),
  ] as const)), [all]);
  const favorites = useMemo(() => new Set(ids), [ids]);
  const { series: totals, rarity, complete } = useMemo(() => albumStats(all, owned), [all, owned]);
  const source = book ? all : dashboard.collection;
  const term = query.trim().toLocaleLowerCase();
  const visible = source.filter(card =>
    (!filters.favorites || (favorites.has(card.id) && owned.has(card.id))) &&
    (!filters.duplicates || (card.quantity ?? 1) > 1) &&
    (filters.rarity === "ALL" || card.rarity === filters.rarity) &&
    keys.every(key => !filters[key] || card[key] === filters[key]) &&
    (!term || [card.name, card.team, card.country, card.series].join(" ").toLocaleLowerCase().includes(term))
  );
  if (order === "date" && book)
    visible.sort((a,b) => (owned.get(a.id) ?? Infinity) - (owned.get(b.id) ?? Infinity));
  if (order === "rarity")
    visible.sort((a,b) => rarities.indexOf(b.rarity) - rarities.indexOf(a.rarity));
  if (order === "name") visible.sort((a,b) => a.name.localeCompare(b.name,"ja"));

  const groups = new Map<string, SharedCard[]>();
  for (const card of visible) {
    const key = order === "series" ? card.series : "";
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(card);
  }
  const visibleCollection = [...groups.values()].flat().filter(card => owned.has(card.id));
  const count = keys.filter(key => filters[key]).length + Number(filters.rarity !== "ALL")
    + Number(filters.duplicates) + Number(filters.favorites);
  const reset = () => { setFilters(initial); search(""); };
  const Grid = columns === 2 ? Grid2X2 : columns === 3 ? Grid3X3 : LayoutGrid;
  const next = columns === 4 ? 2 : columns + 1;

  return (
    <section className="album">
      <header className="album-heading">
        <h1>コレクション</h1>
        <span>{dashboard.collection.length}種類 · {totalCardCount}枚</span>
      </header>
      <Link prefetch={false} href="/collection/lineup" className="xi-link"><Network size={20}/>ベストイレブン<ChevronRight size={18}/></Link>
      <details className="album-stats">
        <summary><Trophy size={17} aria-hidden="true"/> 収集記録
          <b>{complete} / {totals.size} シリーズ完成</b>
        </summary>
        <dl>
          {Object.entries(rarity).map(([label, value]) =>
            <div key={label}><dt>{label}</dt><dd>{value}種類</dd></div>)}
        </dl>
        <ul>
          {([
            ["初めての1枚", owned.size > 0],
            ["10種類を収集", owned.size >= 10],
            ["シリーズを完成", complete > 0],
          ] as const).map(([label, achieved]) => <li key={String(label)} data-achieved={achieved}>
            {label}<strong>{achieved ? "達成" : "未達成"}</strong>
          </li>)}
        </ul>
      </details>
      <div className="album-tabs" role="group" aria-label="コレクション表示">
        <button aria-pressed={!book} onClick={() => switchView(false)}>所持カード</button>
        <button aria-pressed={book} onClick={() => switchView(true)}>カード図鑑</button>
      </div>
      <div className="album-tools" ref={toolbar}>
        <div className="album-search">
          <Search size={18} aria-hidden="true"/>
          <input type="search" aria-label="カードを検索" placeholder="選手名・クラブ・シリーズで検索"
            value={query} onChange={e => search(e.target.value)} />
          {query && <button aria-label="検索をクリア" onClick={() => search("")}><X size={17}/></button>}
        </div>
        <button className="album-filter" aria-label={count ? `絞り込み ${count}件` : "絞り込み"}
          aria-haspopup="dialog" onClick={() => sheet.current?.showModal()}>
          <SlidersHorizontal size={19}/>{count > 0 && <b>{count}</b>}
        </button>
        <div className="album-row">
          <span role="status">{visible.length}件</span>
          <label><ArrowDownUp size={15}/>{orders[order]}
            <select aria-label="表示順" value={order} onChange={e => sort(e.target.value as Order)}>
              {Object.entries(orders).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </select>
          </label>
          <button aria-label="お気に入りのみ" aria-pressed={filters.favorites}
            onClick={() => setFilters({...filters, favorites: !filters.favorites})}>
            <Star size={18} fill={filters.favorites ? "currentColor" : "none"}/>
          </button>
          <button aria-label={`${next}列に変更`} onClick={() => {
            resize(next);
            try { localStorage.setItem("pitch:collection-columns", String(next)); } catch {}
          }}><Grid size={18}/>{columns}列</button>
        </div>
      </div>
      <dialog ref={sheet} className="album-sheet" aria-label="絞り込み"
        onClick={event => { if (event.target === sheet.current) sheet.current.close(); }}>
        <div>
          <header><h2>絞り込み</h2><button aria-label="閉じる" onClick={() => sheet.current?.close()}><X size={20}/></button></header>
          <section>
            <h3>レアリティ</h3>
            <div className="album-chips">
              {rarities.map(rarity => <button key={rarity} aria-pressed={filters.rarity === rarity}
                onClick={() => setFilters({...filters, rarity})}>{rarity === "ALL" ? "すべて" : rarity}</button>)}
            </div>
            <div className="album-fields">
              {keys.map(key => <label key={key}>{fields[key]}
                <select value={filters[key]} onChange={e => setFilters({...filters, [key]: e.target.value})}>
                  <option value="" aria-label={key === "series" ? "すべてのシリーズ" : `すべての${fields[key]}`}>すべて</option>
                  {options.get(key)?.map(v => <option key={v}>{v}</option>)}
                </select>
              </label>)}
            </div>
            {(["favorites","duplicates"] as const).map(key =>
              <button key={key} className="album-check" aria-pressed={filters[key]}
                onClick={() => setFilters({...filters, [key]: !filters[key]})}>
                {key === "favorites" ? "お気に入りのみ" : "重複のみ"}
                <span>{filters[key] && <Check size={16}/>}</span>
              </button>
            )}
          </section>
          <footer>
            <button onClick={() => setFilters(initial)}>リセット</button>
            <button onClick={() => sheet.current?.close()}>{visible.length}件を表示</button>
          </footer>
        </div>
      </dialog>
      {!visible.length && <div className="album-empty">
        {!book && !source.length ? <>
          <strong>最初のカードを集めよう</strong><Link prefetch={false} href="/packs">パックを見る</Link>
        </> : <>
          <strong>条件に合うカードがありません</strong><button onClick={reset}>絞り込みをリセット</button>
        </>}
      </div>}
      {[...groups].map(([key, list]) => {
        const { total, collected } = totals.get(key) ?? { total: all.length, collected: owned.size };
        return (
          <section key={key} className="album-group">
            {(book || order === "series") && <>
              <div className="album-progress">
                <h2>{order === "series" ? key || "未分類" : "全シリーズ"}</h2>
                {collected === total && <Trophy aria-label="コンプリート" size={16}/>}
                <span>{collected} / {total} · {Math.floor(100 * collected / total)}%</span>
              </div>
              <progress aria-label="収集率" value={collected} max={total}/>
            </>}
            <div className="album-grid" data-columns={columns}>
              {list.map(card => owned.has(card.id) ? (
                <button key={card.id} aria-label={`${card.name}・${card.rarity}・${card.quantity ?? 1}枚所持`}
                  onClick={() => openCard(card, visibleCollection)}>
                  <ArchiveImage loading="lazy" decoding="async" src={card.previewUrl ?? card.imageUrl} alt={card.name}/>
                  {favorites.has(card.id) && <Star className="album-star" size={16} fill="currentColor"/>}
                  {(card.quantity ?? 1) > 1 && <b>×{card.quantity}</b>}
                  {newIds.has(card.id) ? <small>NEW</small> : null}
                </button>
              ) : <div key={card.id} aria-label="未所持"><LockKeyhole size={17}/>{card.rarity}</div>)}
            </div>
          </section>
        );
      })}
    </section>
  );
}

const defaultColumns = () => 3;
function readColumns() {
  try {
    const saved = Number(localStorage.getItem("pitch:collection-columns"));
    if ([2, 3, 4].includes(saved)) return saved;
  } catch {}
  return defaultColumns();
}
function subscribeColumns(update: () => void) {
  window.addEventListener("storage", update);
  return () => window.removeEventListener("storage", update);
}
