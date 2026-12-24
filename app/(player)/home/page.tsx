"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import GiftBox from "../../components/gift-box";
import Link from "next/link";
import { Coins, ArrowUpRight, Star, Pencil, UserRound } from "lucide-react";
import { useAppData } from "../../components/app/app-data-provider";
import { catalog, useFavorites } from "../../components/album";
import CollectionCardViewer from "../../components/collection-card-viewer";
import type { SharedCard } from "../../types";

export default function Home() {
  const { dashboard: d, refreshDashboard, error } = useAppData();
  const { session: s, collection } = d;
  const [editing, edit] = useState(false);
  const { ids, saving } = useFavorites();
  const byId = useMemo(() => new Map(collection.map(card => [card.id, card])), [collection]);
  const favorites = ids
    .flatMap(id => byId.get(id) ?? []);
  const [card, view] = useState<SharedCard | null>(null);
  const top = favorites.length ? favorites.slice(0, 3) : collection.slice(0, 3);
  const total = useMemo(() => catalog(d).length, [d]);
  if (s.status !== "approved")
    return (
      <main className="pa-home">利用状況について運営へ確認してください。</main>
    );
  return (
    <main className="pa-home">
      <header>
        <Link href="/settings?from=home">
          {s.avatarUrl ? <img src={s.avatarUrl} alt="" /> : <UserRound />}
          <b>{s.displayName}</b>
        </Link>
        <span>
          <Coins size={16} />
          {s.points.toLocaleString("ja-JP")}
        </span>
        <GiftBox />
      </header>
      {error && (
        <button onClick={() => void refreshDashboard()}>
          {error} ・ 再試行
        </button>
      )}
      <section className="pa-hero">
        {top[0] && <img className="pa-blur" alt="" src={top[0].imageUrl} />}
        <div className="pa-line">
          <small>PITCH ARCHIVE</small>
          {favorites.length > 1 ? (
            <button className="pa-edit-fan" disabled={saving} onClick={() => edit(true)}>
              <Pencil size={14} /> 編集
            </button>
          ) : <Star size={17} />}
        </div>
        {top.length ? (
          <div className="pa-fan">
            {top.map((c) => (
              <button key={c.id} onClick={() => view(c)}>
                <img src={c.imageUrl} alt={c.name} />
              </button>
            ))}
          </div>
        ) : (
          <div className="pa-intro">
            <h1>
              自分だけの
              <br />
              アーカイブを作ろう
            </h1>
            <Link className="pa-btn primary" href="/packs">
              パックを見る ↗
            </Link>
          </div>
        )}
        <h2>{favorites.length ? "お気に入り" : "マイコレクション"}</h2>
        <p>カード詳細の ★ でホームに最大3枚を表示</p>
      </section>
      {editing && <FanEditor cards={favorites} close={() => edit(false)} />}
      <Link className="pa-panel" href="/collection">
        <div className="pa-line">
          <b>コレクション達成率</b>
          <span>
            {total ? Math.floor((100 * collection.length) / total) : 0}% ·{" "}
            {collection.length} / {total} 種 <ArrowUpRight size={16} />
          </span>
        </div>
        <progress
          aria-label="コレクション達成率"
          max={total || 1}
          value={collection.length}
        />
      </Link>
      <div className="pa-line">
        <Link className="pa-panel" href="/friends/requests">
          フレンド申請 <b>{d.requests ?? 0}</b>
        </Link>
        <Link className="pa-panel" href="/friends/trades">
          受信トレード <b>{d.trades ?? 0}</b>
        </Link>
      </div>
      <section className="pa-panel">
        <h2>お知らせ</h2>
        {d.news?.length ? (
          d.news.map((n, i) => (
            <details key={i}>
              <summary>{n.title}</summary>
              <p>{n.message}</p>
            </details>
          ))
        ) : (
          <p>新しいお知らせはありません</p>
        )}
      </section>
      {collection.length > 0 && (
        <section>
          <h2>最近獲得したカード</h2>
          <div className="pa-recent">
            {collection.slice(0, 8).map((c) => (
              <button key={c.id} onClick={() => view(c)}>
                <img loading="lazy" decoding="async" alt={c.name} src={c.previewUrl ?? c.imageUrl} />
              </button>
            ))}
          </div>
        </section>
      )}
      {card && (
        <CollectionCardViewer
          card={card}
          cards={collection}
          onChange={view}
          onClose={() => view(null)}
        />
      )}
    </main>
  );
}

// The home fan paints the center card first.
const positions = ["中央", "左", "右"];

function FanEditor({ cards, close }: { cards: SharedCard[]; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const { saveHome, saving, saveError } = useFavorites();
  const [slots, setSlots] = useState(() => cards.slice(0, 3));
  const [target, select] = useState(0);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, []);

  function place(card: SharedCard) {
    const next = [...slots];
    const from = next.findIndex(item => item.id === card.id);
    if (from >= 0) next[from] = slots[target];
    next[target] = card;
    setSlots(next);
    setFailed(false);
  }

  async function commit() {
    if (await saveHome(slots.map(card => card.id))) close();
    else setFailed(true);
  }

  return (
    <dialog ref={dialog} className="pa-box pa-fan-editor" aria-labelledby="fan-title"
      onCancel={event => { event.preventDefault(); if (!saving) close(); }}>
      <div className="pa-line">
        <strong id="fan-title">お気に入りの配置</strong>
        <button disabled={saving} onClick={close}>キャンセル</button>
      </div>
      <div className="pa-slots">
        {[1, 0, 2].map(i => slots[i] && (
          <button key={i} aria-pressed={target === i} onClick={() => select(i)}>
            <img src={slots[i].imageUrl} alt={slots[i].name} />
            {positions[i]}
          </button>
        ))}
      </div>
      <div aria-live="polite">
        <b>{positions[target]}に置くカードを選択</b>
        <p>表示中のカードを選ぶと位置が入れ替わります。</p>
      </div>
      <div className="pa-options">
        {cards.map(card => {
          const slot = slots.findIndex(item => item.id === card.id);
          return (
            <button key={card.id} disabled={saving} onClick={() => place(card)}>
              <img loading="lazy" src={card.previewUrl || card.imageUrl} alt={card.name} />
              {slot >= 0 && <b>{positions[slot]}</b>}
            </button>
          );
        })}
      </div>
      <div>
        {failed && <p role="alert">{saveError || "もう一度お試しください"}</p>}
        <button className="pa-btn primary" disabled={saving} onClick={commit}>
          {saving ? "保存中…" : "この配置で保存"}
        </button>
      </div>
    </dialog>
  );
}
