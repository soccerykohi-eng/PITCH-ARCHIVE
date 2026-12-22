"use client";
import { useEffect, useState } from "react";
import GiftBox from "../../components/gift-box";
import Link from "next/link";
import { Coins, ArrowUpRight, Star, UserRound } from "lucide-react";
import { useAppData } from "../../components/app/app-data-provider";
import { catalog, useFavorites } from "../../components/album";
import CollectionCardViewer from "../../components/collection-card-viewer";
import type { SharedCard } from "../../types";

export default function Home() {
  const { dashboard: d, refreshDashboard, error } = useAppData();
  const { session: s, collection } = d;
  useEffect(() => {
    const reload = () => void refreshDashboard();
    window.addEventListener("focus", reload);
    return () => window.removeEventListener("focus", reload);
  }, [refreshDashboard]);
  const { ids } = useFavorites(s.email);
  const favorites = ids
    .flatMap((id) => collection.filter((c) => c.id === id))
    .slice(0, 3);
  const [card, view] = useState<SharedCard | null>(null);
  const top = favorites.length ? favorites : collection.slice(0, 3);
  const total = catalog(d).length;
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
          <Star size={17} />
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
                <img alt={c.name} src={c.imageUrl} />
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
