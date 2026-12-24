"use client";

import { useCallback, useEffect, useEffectEvent, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import type { SharedCard } from "./types";
import NativeBackButton from "./components/native-back-button";

type Person = {
  email: string;
  displayName: string;
  avatarUrl: string | null;
  relationship: "none" | "incoming" | "outgoing" | "friend";
  lastActiveAt?: number | null;
};
type Friend = Person & { showcase?: string[]; cards: SharedCard[] };
type Trade = {
  id: string;
  direction: "incoming" | "outgoing";
  otherEmail: string;
  otherName: string;
  otherAvatarUrl: string | null;
  status: "pending" | "accepted" | "declined" | "cancelled";
  createdAt: number;
  offeredCard: SharedCard | null;
  requestedCard: SharedCard | null;
};
type SocialData = { ownFriendId: string; people: Person[]; friends: Friend[]; trades: Trade[] };

function MiniCard({ card, selected, onClick }: { card: SharedCard; selected?: boolean; onClick?: () => void }) {
  const body = (
    <>
      <i>{selected ? "✓" : ""}</i>
      <img src={card.imageUrl} alt={`${card.name}のカード`} loading="lazy" decoding="async" />
      <span>
        <strong>{card.name}</strong>
        <small>
          {card.rarity} · {card.team || card.country}
        </small>
        {card.quantity != null && <small>{card.quantity}枚所持</small>}
      </span>
    </>
  );
  return onClick ? (
    <button type="button" className={`social-card ${selected ? "is-selected" : ""}`} onClick={onClick}>
      {body}
    </button>
  ) : (
    <div className="social-card">{body}</div>
  );
}
function PersonAvatar({ person }: { person: { displayName: string; avatarUrl: string | null } }) {
  return person.avatarUrl ? (
    <img className="person-avatar" src={person.avatarUrl} alt="" />
  ) : (
    <div className="person-avatar">{person.displayName.slice(0, 1)}</div>
  );
}
function SocialHome({ data, onFriend, catalogIds, query, search }: {
  data: SocialData; onFriend: (friend: Friend) => void; catalogIds: Set<string>;
  query: string; search: (value: string) => void;
}) {
  const [sort, setSort] = useState("recent");
  const normalize = (text: string) => text.normalize("NFKC").trim().toLowerCase();
  const matches = data.friends.filter(f => normalize(f.displayName).includes(normalize(query)));
  if (sort === "name") matches.sort((a,b) => a.displayName.localeCompare(b.displayName,"ja"));
  if (sort === "count") matches.sort((a,b) => b.cards.length - a.cards.length);
  return (
    <section className="pa-directory">
      <div className="pa-friend-tools">
        <input type="search" value={query} placeholder="フレンドを検索" aria-label="フレンドを検索"
          onChange={e => search(e.target.value)} />
        <select aria-label="並び順" value={sort} onChange={e => setSort(e.target.value)}>
          <option value="recent">最近の活動順</option>
          <option value="name">名前順</option>
          <option value="count">所持数順</option>
        </select>
      </div>
      {!matches.length && <p className="social-empty boxed">{data.friends.length
        ? "該当するフレンドはいません" : "「追加」からフレンドを探せます"}</p>}
      {matches.map(friend => {
        const count = friend.cards.length;
        const total = catalogIds.size + friend.cards.filter(c => !catalogIds.has(c.id)).length;
        const percent = total ? Math.floor(count * 100 / total) : 0;
        return (
          <button className="pa-member" key={friend.email} onClick={() => onFriend(friend)}>
            <PersonAvatar person={friend} />
            <div>
              <strong>{friend.displayName}</strong>
              <div>所持 {count} / {total} 種類<b>{percent}%</b></div>
              <progress aria-label="コレクション達成率" value={count} max={total || 1}/>
            </div>
            <span aria-hidden="true">›</span>
          </button>
        );
      })}
    </section>
  );
}

function FriendDetail({
  friend,
  ownCards,
  busy,
  onBack,
  onTrade,
  onRemove,
}: {
  friend: Friend;
  ownCards: SharedCard[];
  busy: boolean;
  onBack: () => void;
  onTrade: () => void;
  onRemove: () => void;
}) {
  const [filter, select] = useState(0);
  const mine = new Set(ownCards.map(c => c.id));
  const theirs = new Map(friend.cards.map(c => [c.id,c]));
  const featured = (friend.showcase ?? []).flatMap(id => theirs.get(id) ?? []);
  const groups = [
    friend.cards,
    friend.cards.filter(c => mine.has(c.id)),
    friend.cards.filter(c => !mine.has(c.id)),
    ownCards.filter(c => !theirs.has(c.id)),
  ];
  const [more, setMore] = useState(false);
  return (
    <section className="native-subpage friend-profile">
      <header>
        <strong>フレンド詳細</strong>
        <button type="button" aria-label="その他の操作" onClick={() => setMore(!more)}>
          •••
        </button>
        {more ? (
          <div className="friend-more-menu">
            <button type="button" onClick={onRemove}>
              フレンドを解除
            </button>
          </div>
        ) : null}
      </header>
      <div className="friend-profile-identity">
        <PersonAvatar person={friend} />
        <h2>{friend.displayName}</h2>
        <p>所持 {friend.cards.length}種類 ・ 共通 {groups[1].length}種類</p>
        {!!featured.length && <div className="pa-showcase">
          <strong>お気に入り</strong>
          <div className="pa-fan">
            {featured.map(c => <div key={c.id}><img src={c.previewUrl || c.imageUrl} alt={c.name}/></div>)}
          </div>
        </div>}
      </div>
      <div className="friend-profile-section">
        {friend.cards[0] && <p className="pa-recent-card">最近入手したカード　<strong>{friend.cards[0].name}</strong></p>}
        <span>コレクション比較</span>
        <div className="pa-compare">
          {["相手の全カード","共通","相手だけ","自分だけ"].map((label,i) =>
            <button key={label} aria-pressed={filter===i} onClick={() => select(i)}>
              {label} <b>{groups[i].length}</b>
            </button>)}
        </div>
        {!groups[filter].length && <p className="social-empty">該当するカードはありません</p>}
        <div className="friend-profile-grid">
          {groups[filter].map((card) => (
            <MiniCard key={card.id} card={card} />
          ))}
        </div>
      </div>
      <div className="native-back-footer">
        <NativeBackButton onClick={onBack} />
        <Button
          className="subpage-primary"
          disabled={busy || !friend.cards.length || !ownCards.length}
          onClick={onTrade}
        >
          トレードを提案
        </Button>
      </div>
    </section>
  );
}

function FriendRequests({
  data,
  busy,
  onAct,
  onNotice,
}: {
  data: SocialData;
  busy: boolean;
  onAct: (payload: Record<string, unknown>, message: string) => void;
  onNotice: (message: string) => void;
}) {
  const [id, setId] = useState("");
  const [copied, setCopied] = useState(false);
  const incoming = data.people.filter((p) => p.relationship === "incoming"),
    outgoing = data.people.filter((p) => p.relationship === "outgoing");
  async function copy() {
    try {
      await navigator.clipboard.writeText(data.ownFriendId);
      setCopied(true);
      onNotice("フレンドIDをコピーしました");
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      onNotice("コピーできませんでした。IDを長押ししてコピーしてください");
    }
  }
  return (
    <div className="requests-flow">
      <section className="social-section">
        <div className="social-section-head">
          <div>
            <span>INCOMING</span>
            <h3>受信した申請</h3>
          </div>
          <b>{incoming.length}</b>
        </div>
        {incoming.length ? (
          <div className="people-list">
            {incoming.map((p) => (
              <div className="person-row" key={p.email}>
                <PersonAvatar person={p} />
                <strong>{p.displayName}</strong>
                <div>
                  <Button
                    variant="outline"
                    disabled={busy}
                    onClick={() => onAct({ action: "friend.decline", targetEmail: p.email }, "申請を辞退しました")}
                  >
                    辞退
                  </Button>
                  <Button
                    disabled={busy}
                    onClick={() => onAct({ action: "friend.accept", targetEmail: p.email }, "フレンドになりました")}
                  >
                    承認
                  </Button>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <p className="social-empty">受信した申請はありません</p>
        )}
      </section>
      <section className="social-section">
        <div className="social-section-head">
          <div>
            <span>SENT</span>
            <h3>送信中</h3>
          </div>
          <b>{outgoing.length}</b>
        </div>
        {outgoing.length ? (
          <div className="people-list">
            {outgoing.map((p) => (
              <div className="person-row" key={p.email}>
                <PersonAvatar person={p} />
                <strong>{p.displayName}</strong>
                <Button
                  variant="outline"
                  disabled={busy}
                  onClick={() =>
                    onAct({ action: "friend.remove", targetEmail: p.email }, "フレンド申請を取り消しました")
                  }
                >
                  取消
                </Button>
              </div>
            ))}
          </div>
        ) : (
          <p className="social-empty">送信中の申請はありません</p>
        )}
      </section>
      <section className="social-section friend-id-section">
        <div className="social-section-head">
          <div>
            <span>FRIEND ID</span>
            <h3>フレンドを追加</h3>
          </div>
        </div>
        <div className="friend-id-form">
          <Input
            value={id}
            onChange={(e) => setId(e.target.value.toUpperCase())}
            placeholder="PA-XXXXXXXX"
            maxLength={11}
          />
          <Button
            disabled={busy || !id.trim()}
            onClick={() => {
              onAct({ action: "friend.request", friendId: id.trim().toUpperCase() }, "フレンド申請を送りました");
              setId("");
            }}
          >
            申請する
          </Button>
        </div>
        <div className="own-friend-id">
          <span>あなたのID</span>
          <strong>{data.ownFriendId}</strong>
          <Button variant="outline" onClick={() => void copy()}>
            {copied ? "✓ コピー済み" : "コピー"}
          </Button>
        </div>
      </section>
    </div>
  );
}

function TradeList({
  trades,
  busy,
  onAct,
  onAccept,
  ownCards,
}: {
  ownCards: SharedCard[];
  trades: Trade[];
  busy: boolean;
  onAct: (payload: Record<string, unknown>, message: string) => void;
  onAccept: (trade: Trade) => void;
}) {
  const pending = trades.filter((t) => t.status === "pending"),
    history = trades.filter((t) => t.status !== "pending").slice(0, 10);
  return (
    <div className="trade-home">
      <section className="social-section">
        <div className="social-section-head">
          <div>
            <span>ACTIVE</span>
            <h3>進行中</h3>
          </div>
          <b>{pending.length}</b>
        </div>
        {pending.length ? (
          <div className="trade-list">
            {pending.map((trade) => {
              const give = trade.direction === "incoming" ? trade.requestedCard : trade.offeredCard,
                get = trade.direction === "incoming" ? trade.offeredCard : trade.requestedCard;
              return (
                <article className="trade-row" key={trade.id}>
                  <div className="trade-name">
                    <span>{trade.direction === "incoming" ? "受信" : "送信中"}</span>
                    <strong>{trade.otherName}</strong>
                  </div>
                  <div className="trade-cards">
                    <div>
                      <small>あなたが受け取る</small>
                      {get ? <MiniCard card={get} /> : null}
                    </div>
                    <b>⇄</b>
                    <div>
                      <small>あなたが渡す</small>
                      {give ? <MiniCard card={ownCards.find((c) => c.id === give.id) ?? give} /> : null}
                    </div>
                  </div>
                  <div className="trade-actions">
                    {trade.direction === "incoming" ? (
                      <>
                        <Button
                          variant="outline"
                          disabled={busy}
                          onClick={() =>
                            onAct({ action: "trade.decline", tradeId: trade.id }, "交換申請を辞退しました")
                          }
                        >
                          辞退
                        </Button>
                        <Button disabled={busy} onClick={() => onAccept(trade)}>
                          内容を確認
                        </Button>
                      </>
                    ) : (
                      <Button
                        variant="outline"
                        disabled={busy}
                        onClick={() => onAct({ action: "trade.cancel", tradeId: trade.id }, "交換申請を取り消しました")}
                      >
                        取消
                      </Button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          <p className="social-empty boxed">進行中のトレードはありません</p>
        )}
      </section>
      {history.length ? (
        <section className="social-section trade-history">
          <div className="social-section-head">
            <div>
              <span>HISTORY</span>
              <h3>履歴</h3>
            </div>
          </div>
          {history.map((trade) => (
            <div key={trade.id}>
              <span>
                {trade.otherName}
                <br />
                提供：{(trade.direction === "incoming" ? trade.requestedCard : trade.offeredCard)?.name} → 受取：
                {(trade.direction === "incoming" ? trade.offeredCard : trade.requestedCard)?.name}
              </span>
              <small>{trade.status === "accepted" ? "成立" : trade.status === "declined" ? "辞退" : "取消"}</small>
            </div>
          ))}
        </section>
      ) : null}
    </div>
  );
}

function CardPicker({
  title,
  cards,
  selected,
  onSelect,
}: {
  title: string;
  cards: SharedCard[];
  selected: string;
  onSelect: (id: string) => void;
}) {
  const [search, setSearch] = useState(""),
    [rarity, setRarity] = useState("ALL");
  const shown = cards.filter(
    (card) =>
      (rarity === "ALL" || card.rarity === rarity) &&
      (!search || `${card.name} ${card.team} ${card.series}`.toLowerCase().includes(search.toLowerCase())),
  );
  return (
    <div className="trade-picker-step">
      <h2>{title}</h2>
      <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="カードを検索" />
      <div className="trade-rarity-chips">
        {["ALL", "CORE", "RARE", "ELITE", "ICON"].map((item) => (
          <button
            type="button"
            className={rarity === item ? "is-active" : ""}
            key={item}
            onClick={() => setRarity(item)}
          >
            {item}
          </button>
        ))}
      </div>
      <div className="trade-picker-grid">
        {!shown.length && (
          <p className="social-empty">{cards.length ? "該当するカードがありません" : "交換できるカードがありません"}</p>
        )}
        {shown.map((card) => (
          <MiniCard key={card.id} card={card} selected={selected === card.id} onClick={() => onSelect(card.id)} />
        ))}
      </div>
    </div>
  );
}
function TradeComposer({
  friend,
  ownCards,
  busy,
  onBack,
  onSubmit,
}: {
  friend: Friend;
  ownCards: SharedCard[];
  busy: boolean;
  onBack: () => void;
  onSubmit: (offer: SharedCard, request: SharedCard) => void;
}) {
  const [step, setStep] = useState(1),
    [offerId, setOfferId] = useState(""),
    [requestId, setRequestId] = useState("");
  const owned = new Set(ownCards.map((c) => c.id)),
    theirs = new Set(friend.cards.map((c) => c.id));
  const offers = ownCards.filter((c) => !theirs.has(c.id) && (c.quantity ?? 1) > 0);
  const requests = friend.cards.filter((c) => !owned.has(c.id) && (c.quantity ?? 1) > 0);
  const offer = offers.find((c) => c.id === offerId),
    request = requests.find((c) => c.id === requestId);
  const goBack = step === 1 ? onBack : () => setStep(step - 1);
  return (
    <section className="native-subpage trade-composer">
      <header>
        <strong>トレード</strong>
        <span>STEP {step} / 3</span>
      </header>
      {step === 1 ? (
        <CardPicker title="あなたが渡すカードを選ぶ" cards={offers} selected={offerId} onSelect={setOfferId} />
      ) : step === 2 ? (
        <CardPicker
          key="request"
          title="受け取りたいカードを選ぶ"
          cards={requests}
          selected={requestId}
          onSelect={setRequestId}
        />
      ) : (
        <div className="trade-review">
          <p className="section-kicker">TRADE REVIEW</p>
          <h2>トレード確認</h2>
          <section>
            <span>あなたが渡す</span>
            {offer ? <MiniCard card={offer} /> : null}
          </section>
          <b>⇅</b>
          <section>
            <span>あなたが受け取る</span>
            {request ? <MiniCard card={request} /> : null}
          </section>
          {!offer || !request ? (
            <p role="alert">所持状況が変わりました。戻って選び直してください。</p>
          ) : (
            <>
              <p>{friend.displayName}さんへ送信します</p>
              {(offer.quantity ?? 1) === 1 && <p role="alert">最後の1枚です。成立すると手元に残りません。</p>}
            </>
          )}
        </div>
      )}
      <div className="trade-composer-actions">
        <NativeBackButton onClick={goBack} />
        <Button
          className="subpage-primary"
          disabled={busy || (step === 1 && !offer) || (step === 2 && !request) || (step === 3 && (!offer || !request))}
          onClick={() => (step < 3 ? setStep(step + 1) : offer && request && onSubmit(offer, request))}
        >
          {step === 3 ? `${friend.displayName}さんに提案する` : "次へ"}
        </Button>
      </div>
    </section>
  );
}
export default function SocialPanel({
  catalogIds,
  ownCards,
  onNotice,
  onCollectionChanged,
  onSubpageChange,
  initialView = "friends",
}: {
  catalogIds: Set<string>;
  ownCards: SharedCard[];
  onNotice: (message: string) => void;
  onCollectionChanged: () => void;
  onSubpageChange?: (open: boolean) => void;
  initialView?: "friends" | "requests" | "trades";
}) {
  const [query, search] = useState("");
  const [data, setData] = useState<SocialData | null>(null),
    [busy, setBusy] = useState(false),
    [view, setView] = useState<"friends" | "requests" | "trades">(initialView),
    [friend, setFriend] = useState<Friend | null>(null),
    [tradeFriend, setTradeFriend] = useState<Friend | null>(null),
    [remove, setRemove] = useState<Friend | null>(null),
    [accept, setAccept] = useState<Trade | null>(null);
  const current = useRef<AbortController | null>(null);
  const sending = useRef(false);
  const [failed, setFailed] = useState(false);
  const apply = useEffectEvent((result: SocialData) => {
    if (!data || JSON.stringify(data.trades) !== JSON.stringify(result.trades)) onCollectionChanged();
  });
  const load = useCallback(async () => {
    current.current?.abort();
    const controller = new AbortController();
    current.current = controller;
    try {
      const response = await fetch("/api/social", { cache: "no-store", signal: controller.signal });
      const result = await response.json();
      if (controller.signal.aborted) return;
      if (!response.ok) throw new Error();
      setFailed(false);
      setData(result);
      setFriend((old) => (old ? (result.friends.find((f: Friend) => f.email === old.email) ?? null) : null));
      setTradeFriend((old) => (old ? (result.friends.find((f: Friend) => f.email === old.email) ?? null) : null));
      setAccept((old) =>
        old ? (result.trades.find((t: Trade) => t.id === old.id && t.status === "pending") ?? null) : null,
      );
      return result as SocialData;
    } catch {
      if (!controller.signal.aborted) {
        setFailed(true);
        onNotice("フレンド情報を更新できませんでした");
      }
    } finally {
      if (current.current === controller) current.current = null;
    }
  }, [onNotice]);
  useEffect(() => {
    const check = async () => {
      if (document.hidden || sending.current || current.current) return;
      const result = await load();
      if (result) apply(result);
    };
    const start = window.setTimeout(check, 0);
    const timer = window.setInterval(check, 20000);
    window.addEventListener("focus", check);
    document.addEventListener("visibilitychange", check);
    return () => {
      clearTimeout(start);
      clearInterval(timer);
      window.removeEventListener("focus", check);
      document.removeEventListener("visibilitychange", check);
      current.current?.abort();
      current.current = null;
    };
  }, [load, view]);
  const subpage = Boolean(friend || tradeFriend);
  useEffect(() => onSubpageChange?.(subpage), [subpage, onSubpageChange]);
  async function act(payload: Record<string, unknown>, message: string) {
    if (sending.current) return false;
    sending.current = true;
    setBusy(true);
    try {
      const response = await fetch("/api/social", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      const result = await response.json();
      onNotice(response.ok ? message : (result.error ?? "操作を完了できませんでした"));
      return response.ok;
    } catch {
      onNotice("通信に失敗しました。申請状況を確認してください");
      return false;
    } finally {
      onCollectionChanged();
      await load();
      sending.current = false;
      setBusy(false);
    }
  }
  if (!data && failed) return <Button onClick={() => void load()}>再読み込み</Button>;
  if (!data)
    return (
      <section className="pa-loading" role="status" aria-label="フレンドを読み込み中">
        <i />
        <i />
        <i />
      </section>
    );
  if (friend && !tradeFriend)
    return (
      <FriendDetail
        friend={friend}
        ownCards={ownCards}
        busy={busy}
        onBack={() => setFriend(null)}
        onTrade={() => setTradeFriend(friend)}
        onRemove={() => setRemove(friend)}
      />
    );
  if (tradeFriend)
    return (
      <TradeComposer
        friend={tradeFriend}
        ownCards={ownCards}
        busy={busy}
        onBack={() => setTradeFriend(null)}
        onSubmit={(offer, request) =>
          void act(
            {
              action: "trade.create",
              targetEmail: tradeFriend.email,
              offeredCardId: offer.id,
              requestedCardId: request.id,
            },
            "交換申請を送りました",
          ).then((ok) => ok && setTradeFriend(null))
        }
      />
    );
  const requestCount = data.people.filter((p) => p.relationship === "incoming").length,
    pending = data.trades.filter((t) => t.status === "pending" && t.direction === "incoming").length;
  return (
    <div className="social-page">
      <section className="network-title social-title">
        <div>
          <p className="section-kicker">FRIENDS & TRADES</p>
          <h2>フレンド</h2>
        </div>
        {view === "friends" && <button className="pa-add" onClick={() => setView("requests")}>＋ 追加</button>}
      </section>
      <nav className="social-subnav">
        {(
          [
            { id: "friends", label: "フレンド", count: data.friends.length },
            { id: "requests", label: "申請", count: requestCount },
            { id: "trades", label: "トレード", count: pending },
          ] as const
        ).map((x) => (
          <button type="button" key={x.id} className={view === x.id ? "is-active" : ""} onClick={() => setView(x.id)}>
            <span>{x.label}</span>
            {(x.count > 0 || x.id === "friends") && <b className="pa-count" aria-label={x.id === "friends" ? x.count+"人" : "返事待ち"+x.count+"件"}>{x.count}</b>}
          </button>
        ))}
      </nav>
      {view === "friends" ? (
        <SocialHome query={query} search={search} catalogIds={catalogIds} data={data} onFriend={setFriend} />
      ) : view === "requests" ? (
        <FriendRequests data={data} busy={busy} onAct={(p, m) => void act(p, m)} onNotice={onNotice} />
      ) : (
        <TradeList
          ownCards={ownCards}
          trades={data.trades}
          busy={busy}
          onAct={(p, m) => void act(p, m)}
          onAccept={setAccept}
        />
      )}
      <AlertDialog open={Boolean(remove)} onOpenChange={(open) => !open && setRemove(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>フレンドを解除しますか？</AlertDialogTitle>
            <AlertDialogDescription>進行中のトレード申請も取り消されます。</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>戻る</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (remove) void act({ action: "friend.remove", targetEmail: remove.email }, "フレンドを解除しました");
                setRemove(null);
                setFriend(null);
              }}
            >
              解除する
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <AlertDialog open={Boolean(accept)} onOpenChange={(open) => !open && setAccept(null)}>
        <AlertDialogContent className="pa-action-dialog">
          <AlertDialogHeader>
            <AlertDialogTitle>このトレードを成立させますか？</AlertDialogTitle>
            <AlertDialogDescription>
              成立後は取り消せません。
              {accept && ownCards.find((c) => c.id === accept.requestedCard?.id)?.quantity === 1
                ? " 渡すカードは最後の1枚です。"
                : ""}
            </AlertDialogDescription>
          </AlertDialogHeader>
          {accept ? (
            <div className="accept-trade-summary">
              <div>
                <span>あなたが渡す</span>
                {accept.requestedCard ? <MiniCard card={accept.requestedCard} /> : null}
              </div>
              <b aria-hidden="true">⇄</b>
              <div>
                <span>あなたが受け取る</span>
                {accept.offeredCard ? <MiniCard card={accept.offeredCard} /> : null}
              </div>
            </div>
          ) : null}
          <AlertDialogFooter>
            <AlertDialogCancel>戻る</AlertDialogCancel>
            <AlertDialogAction
              disabled={busy}
              onClick={() => {
                if (accept)
                  void act({ action: "trade.accept", tradeId: accept.id }, "✓ TRADE COMPLETE — カードを交換しました");
                setAccept(null);
              }}
            >
              交換を確定
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
