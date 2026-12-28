"use client";
import ArchiveImage from "./components/archive-image";

import { useCallback, useEffect, useEffectEvent, useRef, useState } from "react";
import { ArrowLeftRight, Check, ChevronRight, Search, Send, Plus, Copy, ClipboardPaste, UserRoundPlus, Inbox, Clock3 } from "lucide-react";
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
import { normalizeFriendId } from "./friend-id";
import { tradeCardSides, tradeSections, type Trade, type TradeTab } from "./trade-display";

type Person = {
  email: string;
  displayName: string;
  avatarUrl: string | null;
  relationship: "none" | "incoming" | "outgoing" | "friend";
  lastActiveAt?: number | null;
};
type Friend = Person & { showcase?: string[]; cards: SharedCard[] };
type SocialData = { ownFriendId: string; people: Person[]; friends: Friend[]; trades: Trade[] };

function MiniCard({ card, selected, onClick }: { card: SharedCard; selected?: boolean; onClick?: () => void }) {
  const body = (
    <>
      <i>{selected ? "✓" : ""}</i>
      <ArchiveImage src={card.previewUrl || card.imageUrl} alt={`${card.name}のカード`} loading="lazy" decoding="async" />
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
    <button type="button" className={`social-card ${selected ? "is-selected" : ""}`} aria-pressed={Boolean(selected)} onClick={onClick}>
      {body}
    </button>
  ) : (
    <div className="social-card">{body}</div>
  );
}
function PersonAvatar({ person }: { person: { displayName: string; avatarUrl: string | null } }) {
  return person.avatarUrl ? (
    <ArchiveImage className="person-avatar" src={person.avatarUrl} alt="" />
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
            {featured.map(c => <div key={c.id}><ArchiveImage src={c.previewUrl || c.imageUrl} alt={c.name}/></div>)}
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
  onAct: (payload: Record<string, unknown>, message: string) => Promise<boolean>;
  onNotice: (message: string) => void;
}) {
  const [id, setId] = useState("");
  const [copied, setCopied] = useState(false);
  const [tab, setTab] = useState<"incoming" | "outgoing">("incoming");
  const [touched, setTouched] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [decision, setDecision] = useState<{ email: string; relationship: "incoming" | "outgoing" } | null>(null);
  const incoming = data.people.filter(p => p.relationship === "incoming");
  const outgoing = data.people.filter(p => p.relationship === "outgoing");
  const people = tab === "incoming" ? incoming : outgoing;
  const normalized = normalizeFriendId(id);
  const isOwnId = Boolean(normalized && normalized === data.ownFriendId);
  const invalid = Boolean(id.trim() && !normalized && (touched || id.trim().length >= 11));
  const decisionPerson = decision && data.people.find(p => p.email === decision.email && p.relationship === decision.relationship);

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 1800);
    return () => window.clearTimeout(timer);
  }, [copied]);
  if (decision && !decisionPerson) setDecision(null);

  async function copy() {
    try {
      await navigator.clipboard.writeText(data.ownFriendId);
      setCopied(true);
      onNotice("フレンドIDをコピーしました");
    } catch {
      onNotice("コピーできませんでした。IDを長押ししてコピーしてください");
    }
  }

  async function paste() {
    try {
      const value = normalizeFriendId(await navigator.clipboard.readText());
      if (!value) {
        setFeedback("クリップボードの内容がフレンドIDの形式と一致しません。");
        return;
      }
      setId(value);
      setTouched(false);
      setFeedback("");
    } catch {
      setFeedback("入力欄を長押しして貼り付けてください。");
    }
  }

  async function submit() {
    if (busy || submitting) return;
    if (!normalized || isOwnId) {
      setTouched(true);
      return;
    }
    setSubmitting(true);
    setFeedback("");
    try {
      if (await onAct({ action: "friend.request", friendId: normalized }, "フレンド申請を送りました")) {
        setId("");
        setTouched(false);
        setFeedback("");
        setTab("outgoing");
      } else {
        setFeedback("申請を完了できませんでした。IDと申請状況を確認してください。");
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="requests-flow pa-friend-requests">
      <section className="pa-friend-add-card" aria-labelledby="friend-add-title">
        <div className="pa-friend-add-heading">
          <div className="pa-friend-add-icon"><UserRoundPlus size={22} aria-hidden="true" /></div>
          <div>
            <h3 id="friend-add-title">フレンドを追加</h3>
            <p>相手のフレンドIDで申請できます。</p>
          </div>
        </div>
        <form className="pa-friend-add-form" onSubmit={event => { event.preventDefault(); void submit(); }}>
          <label htmlFor="friend-request-id">フレンドID</label>
          <div className="pa-friend-input-row">
            <Input
              id="friend-request-id"
              value={id}
              onChange={event => {
                setId(event.target.value.normalize("NFKC").toUpperCase());
                setTouched(false);
                setFeedback("");
              }}
              onBlur={() => setTouched(true)}
              placeholder="PA-XXXXXXXX"
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              aria-invalid={invalid || isOwnId}
              aria-describedby={invalid || isOwnId || feedback ? "friend-id-feedback" : undefined}
              disabled={submitting}
            />
            <button type="button" className="pa-friend-paste" disabled={submitting} onClick={() => void paste()}>
              <ClipboardPaste size={16} aria-hidden="true" /> 貼り付け
            </button>
          </div>
          {(invalid || isOwnId || feedback) && (
            <p id="friend-id-feedback" className="pa-friend-form-feedback" role="status">
              {isOwnId ? "自分のIDには申請できません。" : invalid ? "PA-に続く8文字のIDを確認してください。" : feedback}
            </p>
          )}
          <Button type="submit" className="pa-friend-send" disabled={busy || submitting || !normalized || isOwnId}>
            {submitting ? "送信中…" : <><Send size={17} aria-hidden="true" /> 申請する</>}
          </Button>
        </form>
        <div className="pa-own-id">
          <div>
            <span>あなたのフレンドID</span>
            <strong>{data.ownFriendId || "取得中…"}</strong>
          </div>
          <button type="button" disabled={!data.ownFriendId} onClick={() => void copy()} aria-label={copied ? "コピー済み" : "自分のフレンドIDをコピー"}>
            {copied ? <Check size={17} /> : <Copy size={17} />} {copied ? "コピー済み" : "コピー"}
          </button>
        </div>
      </section>

      <section className="pa-friend-request-section" aria-labelledby="friend-requests-title">
        <h3 id="friend-requests-title">申請状況</h3>
        <div className="pa-friend-request-tabs" aria-label="フレンド申請の種類">
          {(["incoming", "outgoing"] as const).map(key => (
            <button type="button" key={key} aria-pressed={tab === key} onClick={() => setTab(key)}>
              {key === "incoming" ? <Inbox size={17} /> : <Send size={17} />}
              {key === "incoming" ? "受信" : "送信"}
              <b>{key === "incoming" ? incoming.length : outgoing.length}</b>
            </button>
          ))}
        </div>
        {people.length ? (
          <div className="pa-friend-request-list">
            {people.map(person => (
              <article className="pa-friend-request-row" key={person.email}>
                <div className="pa-friend-request-person">
                  <PersonAvatar person={person} />
                  <strong>{person.displayName}</strong>
                  {tab === "outgoing" && <span><Clock3 size={13} /> 承認待ち</span>}
                </div>
                <div className="pa-friend-request-actions">
                  {tab === "incoming" ? (
                    <>
                      <Button variant="outline" disabled={busy} onClick={() => setDecision({ email: person.email, relationship: "incoming" })}>辞退</Button>
                      <Button disabled={busy} onClick={() => void onAct({ action: "friend.accept", targetEmail: person.email }, "フレンドになりました")}><Check size={18} /> 承認する</Button>
                    </>
                  ) : (
                    <Button variant="outline" disabled={busy} onClick={() => setDecision({ email: person.email, relationship: "outgoing" })}>申請を取り消す</Button>
                  )}
                </div>
              </article>
            ))}
          </div>
        ) : (
          <div className="pa-friend-request-empty">
            {tab === "incoming" ? <Inbox size={23} aria-hidden="true" /> : <Send size={23} aria-hidden="true" />}
            <span>{tab === "incoming" ? "受信した申請はありません" : "送信中の申請はありません"}</span>
          </div>
        )}
      </section>
      <AlertDialog open={Boolean(decisionPerson)} onOpenChange={open => !open && !busy && setDecision(null)}>
        <AlertDialogContent className="pa-action-dialog">
          <AlertDialogHeader>
            <AlertDialogTitle>{decision?.relationship === "incoming" ? "フレンド申請を辞退しますか？" : "フレンド申請を取り消しますか？"}</AlertDialogTitle>
            <AlertDialogDescription>{decisionPerson?.displayName}さんとの申請を終了します。</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>戻る</AlertDialogCancel>
            <AlertDialogAction disabled={busy} onClick={event => {
              event.preventDefault();
              if (decisionPerson && decision) {
                void onAct({
                  action: decision.relationship === "incoming" ? "friend.decline" : "friend.remove",
                  targetEmail: decisionPerson.email,
                }, decision.relationship === "incoming" ? "申請を辞退しました" : "フレンド申請を取り消しました")
                  .then(ok => { if (ok) setDecision(null); });
              }
            }}>{busy ? "処理中…" : decision?.relationship === "incoming" ? "辞退する" : "取り消す"}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

const statusLabels = { pending: "返事待ち", accepted: "成立", declined: "辞退", cancelled: "取消" };

function TradePair({ give, receive }: { give?: SharedCard | null; receive?: SharedCard | null }) {
  return (
    <div className="pa-trade-pair">
      <div>
        <span>あなたが渡す</span>
        {give ? <MiniCard card={give} /> : <div className="pa-trade-unavailable">カードを確認できません</div>}
      </div>
      <ArrowLeftRight size={22} aria-hidden="true" />
      <div>
        <span>あなたが受け取る</span>
        {receive ? <MiniCard card={receive} /> : <div className="pa-trade-unavailable">カードを確認できません</div>}
      </div>
    </div>
  );
}

function TradeList({
  trades,
  busy,
  tab,
  onTab,
  hasFriends,
  onNew,
  onDecision,
  onAccept,
  ownCards,
}: {
  ownCards: SharedCard[];
  trades: Trade[];
  busy: boolean;
  tab: TradeTab;
  onTab: (tab: TradeTab) => void;
  hasFriends: boolean;
  onNew: () => void;
  onDecision: (trade: Trade) => void;
  onAccept: (trade: Trade) => void;
}) {
  const sections = tradeSections(trades);
  const items = sections[tab];
  return (
    <div className="trade-home pa-trade-inbox">
      <div className="pa-trade-heading">
        <h3>トレード申請</h3>
        <Button disabled={busy || !hasFriends} onClick={onNew}><Plus size={17} /> 新規申請</Button>
      </div>
      <div className="pa-trade-tabs" aria-label="トレード申請の種類">
        {(["incoming", "outgoing", "history"] as const).map((key, i) => (
          <button key={key} aria-pressed={tab === key} onClick={() => onTab(key)}>
            {["受信", "送信", "履歴"][i]} <b>{sections[key].length}</b>
          </button>
        ))}
      </div>
      {items.length ? <div className="pa-trade-list">
        {items.map(trade => {
          const received = trade.direction === "incoming";
          const pending = trade.status === "pending";
          const { give, receive } = tradeCardSides(trade);
          const ownedGive = ownCards.find(c => c.id === give?.id);
          return (
            <article className="pa-trade-request" key={trade.id}>
              <div className="pa-trade-person">
                <PersonAvatar person={{ displayName: trade.otherName, avatarUrl: trade.otherAvatarUrl }} />
                <div>
                  <strong>{trade.otherName}</strong>
                  <small>{new Date(trade.createdAt).toLocaleDateString("ja-JP")} · {received ? "受信" : "送信"}</small>
                </div>
                <span className="pa-trade-status" data-status={trade.status} data-incoming={received}>
                  {pending && received ? "確認待ち" : statusLabels[trade.status]}
                </span>
              </div>
              <TradePair give={pending ? ownedGive ?? give : give} receive={receive} />
              {pending && !ownedGive && <p className="pa-trade-warning">渡すカードの所持状況が変わっています。申請内容を確認してください。</p>}
              {pending && (
                <div className="pa-trade-row-actions">
                  {received ? (
                    <>
                      <Button variant="outline" disabled={busy} onClick={() => onDecision(trade)}>辞退</Button>
                      <Button disabled={busy || !give || !receive || !ownedGive} onClick={() => onAccept(trade)}>内容を確認 <ChevronRight size={17} /></Button>
                    </>
                  ) : (
                    <Button variant="outline" disabled={busy} onClick={() => onDecision(trade)}>申請を取り消す</Button>
                  )}
                </div>
              )}
            </article>
          );
        })}
      </div> : (
        <div className="pa-trade-empty">
          <ArrowLeftRight size={28} aria-hidden="true" />
          <strong>{tab === "incoming" ? "受信した申請はありません" : tab === "outgoing" ? "返事待ちの申請はありません" : "トレード履歴はありません"}</strong>
          {!hasFriends && <p>フレンドを追加するとトレードを申請できます。</p>}
        </div>
      )}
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
  const normalize = (text: string) => text.normalize("NFKC").trim().toLowerCase();
  const shown = cards.filter(
    (card) =>
      (rarity === "ALL" || card.rarity === rarity) &&
      normalize(`${card.name} ${card.team} ${card.series}`).includes(normalize(search)),
  );
  return (
    <div className="trade-picker-step pa-trade-picker">
      <h2>{title}</h2>
      <div className="pa-trade-search">
        <Search size={19} aria-hidden="true" />
        <Input type="search" aria-label="カードを検索" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="選手名・クラブ・シリーズ" />
      </div>
      <div className="trade-rarity-chips">
        {["ALL", "CORE", "RARE", "ELITE", "ICON"].map((item) => (
          <button
            type="button"
            aria-pressed={rarity === item}
            className={rarity === item ? "is-active" : ""}
            key={item}
            onClick={() => setRarity(item)}
          >
            {item === "ALL" ? "すべて" : item}
          </button>
        ))}
      </div>
      <p className="pa-trade-card-count">{shown.length}件 / {cards.length}種類</p>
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
  const page = useRef<HTMLElement>(null);
  const owned = new Set(ownCards.map((c) => c.id)),
    theirs = new Set(friend.cards.map((c) => c.id));
  const offers = ownCards.filter((c) => !theirs.has(c.id) && (c.quantity ?? 1) > 0);
  const requests = friend.cards.filter((c) => !owned.has(c.id) && (c.quantity ?? 1) > 0);
  const offer = offers.find((c) => c.id === offerId),
    request = requests.find((c) => c.id === requestId);
  const selected = step === 1 ? offer : request;
  const goBack = step === 1 ? onBack : () => setStep(step - 1);
  const canContinue = step === 1 ? Boolean(offer) : Boolean(offer && request);
  useEffect(() => {
    page.current?.scrollTo({ top: 0 });
    page.current?.querySelector("header")?.scrollIntoView({ block: "nearest" });
  }, [step]);
  return (
    <section ref={page} className={`native-subpage trade-composer pa-trade-composer ${step < 3 ? "has-selection-footer" : ""}`}>
      <header>
        <strong>トレード申請</strong>
        <span>STEP {step} / 3</span>
      </header>
      <div className="pa-trade-recipient">
        <PersonAvatar person={friend} />
        <div><small>申請先</small><strong>{friend.displayName}</strong></div>
      </div>
      <ol className="pa-trade-steps">
        {["渡すカード", "受け取るカード", "確認"].map((label, i) => (
          <li key={label} aria-current={step === i + 1 ? "step" : undefined} data-complete={step > i + 1}>
            <span>{step > i + 1 ? <Check size={15} aria-hidden="true" /> : i + 1}</span>{label}
          </li>
        ))}
      </ol>
      {step === 1 ? (
        <CardPicker key="offer" title="あなたが渡すカードを選ぶ" cards={offers} selected={offerId} onSelect={setOfferId} />
      ) : step === 2 ? (
        <>
          {!offer && <p className="pa-trade-warning" role="alert">選択したカードの所持状況が変わりました。戻って選び直してください。</p>}
          <CardPicker
            key="request"
            title="受け取りたいカードを選ぶ"
            cards={requests}
            selected={requestId}
            onSelect={setRequestId}
          />
        </>
      ) : (
        <div className="pa-trade-review">
          <h2>トレード確認</h2>
          {offer && (offer.quantity ?? 1) === 1 && <p className="pa-trade-warning" role="alert">渡すカードは最後の1枚です。成立すると手元に残りません。</p>}
          <TradePair give={offer} receive={request} />
          <div className="pa-trade-edit">
            <button disabled={busy} onClick={() => setStep(1)}>渡すカードを変更</button>
            <button disabled={busy} onClick={() => setStep(2)}>受け取るカードを変更</button>
          </div>
          {!offer || !request ? (
            <p className="pa-trade-warning" role="alert">所持状況が変わりました。選び直してください。</p>
          ) : (
            <p className="pa-trade-note">相手が承認すると交換が成立します。成立するまでは申請を取り消せます。</p>
          )}
        </div>
      )}
      <div className="trade-composer-actions pa-trade-footer">
        {step < 3 && (
          <div className="pa-trade-selection" role="status">
            {selected ? (
              <>
                <ArchiveImage src={selected.previewUrl || selected.imageUrl} alt="" />
                <div><small>{step === 1 ? "渡すカード" : "受け取るカード"} ・ {step === 1 ? "自分が" : "相手が"}{selected.quantity ?? 1}枚所持</small><strong>{selected.name}</strong></div>
                <Check size={21} aria-hidden="true" />
              </>
            ) : <span>{step === 1 ? "渡す" : "受け取る"}カードを1枚選択してください</span>}
          </div>
        )}
        <NativeBackButton disabled={busy} onClick={goBack} />
        <Button
          className="subpage-primary"
          disabled={busy || !canContinue}
          onClick={() => (step < 3 ? setStep(step + 1) : offer && request && onSubmit(offer, request))}
        >
          {busy ? "送信中…" : step === 3 ? <><Send size={17} /> 申請を送信</> : <>次へ <ChevronRight size={17} /></>}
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
  const [recipientQuery, searchRecipient] = useState("");
  const [choosingFriend, setChoosingFriend] = useState(false);
  const [tradeTab, setTradeTab] = useState<TradeTab>("incoming");
  const [decision, setDecision] = useState<Trade | null>(null);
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
  const snapshot = useRef({version:"", fetched:0});
  const apply = useEffectEvent((result: SocialData) => {
    if (!data || JSON.stringify(data.trades) !== JSON.stringify(result.trades)) onCollectionChanged();
  });
  const load = useCallback(async (background = false) => {
    current.current?.abort();
    const controller = new AbortController();
    current.current = controller;
    try {
      const headers = new Headers();
      const age = Date.now() - snapshot.current.fetched;
      if (background && snapshot.current.version && age >= 0 && age < 120_000) {
        headers.set("X-Social-Version", snapshot.current.version);
      }
      const response = await fetch("/api/social", { cache: "no-store", signal: controller.signal, headers });
      if (controller.signal.aborted) return;
      if (response.status === 204) {
        setFailed(false);
        return;
      }
      const result = await response.json();
      if (controller.signal.aborted) return;
      if (!response.ok) throw new Error();
      setFailed(false);
      snapshot.current = {version:response.headers.get("X-Social-Version") ?? "", fetched:Date.now()};
      setData(result);
      setFriend((old) => (old ? (result.friends.find((f: Friend) => f.email === old.email) ?? null) : null));
      setTradeFriend((old) => (old ? (result.friends.find((f: Friend) => f.email === old.email) ?? null) : null));
      setDecision((old) => old ? result.trades.find((t: Trade) => t.id === old.id && t.status === "pending") ?? null : null);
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
  const needsLiveCards = Boolean(friend || tradeFriend || choosingFriend || accept);
  useEffect(() => {
    const check = async (background = false) => {
      if (document.hidden || sending.current || current.current) return;
      if (navigator.onLine === false) {
        if (!snapshot.current.fetched) setFailed(true);
        return;
      }
      const age = Date.now() - snapshot.current.fetched;
      if (age >= 0 && age < 5_000) return;
      const result = await load(background && !needsLiveCards);
      if (result) apply(result);
    };
    const resume = () => void check();
    const start = window.setTimeout(resume, 0);
    const timer = window.setInterval(() => void check(true), 20_000);
    window.addEventListener("focus", resume);
    window.addEventListener("online", resume);
    document.addEventListener("visibilitychange", resume);
    return () => {
      clearTimeout(start);
      clearInterval(timer);
      window.removeEventListener("focus", resume);
      window.removeEventListener("online", resume);
      document.removeEventListener("visibilitychange", resume);
    };
  }, [load, view, needsLiveCards]);
  useEffect(() => () => { current.current?.abort(); current.current = null; }, []);
  const subpage = Boolean(friend || tradeFriend || choosingFriend);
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
          ).then((ok) => {
            if (ok) {
              setTradeFriend(null);
              setFriend(null);
              setChoosingFriend(false);
              setTradeTab("outgoing");
              setView("trades");
            }
          })
        }
      />
    );
  if (choosingFriend)
    return (
      <section className="native-subpage pa-trade-recipient-picker">
        <header><strong>申請先を選ぶ</strong></header>
        <SocialHome data={data} catalogIds={catalogIds} query={recipientQuery} search={searchRecipient} onFriend={setTradeFriend} />
        <div className="native-back-footer"><NativeBackButton onClick={() => setChoosingFriend(false)} /></div>
      </section>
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
      <nav className="social-subnav" aria-label="フレンドの表示切り替え">
        {(
          [
            { id: "friends", label: "フレンド", count: data.friends.length },
            { id: "requests", label: "申請", count: requestCount },
            { id: "trades", label: "トレード", count: pending },
          ] as const
        ).map((x) => (
          <button type="button" key={x.id} aria-pressed={view === x.id} className={view === x.id ? "is-active" : ""} onClick={() => setView(x.id)}>
            <span>{x.label}</span>
            {(x.count > 0 || x.id === "friends") && <b className="pa-count" aria-label={x.id === "friends" ? x.count+"人" : "返事待ち"+x.count+"件"}>{x.count > 99 ? "99+" : x.count}</b>}
          </button>
        ))}
      </nav>
      {view === "friends" ? (
        <SocialHome query={query} search={search} catalogIds={catalogIds} data={data} onFriend={setFriend} />
      ) : view === "requests" ? (
        <FriendRequests data={data} busy={busy} onAct={act} onNotice={onNotice} />
      ) : (
        <TradeList
          ownCards={ownCards}
          trades={data.trades}
          busy={busy}
          tab={tradeTab}
          onTab={setTradeTab}
          hasFriends={data.friends.length > 0}
          onNew={() => { searchRecipient(""); setChoosingFriend(true); }}
          onDecision={setDecision}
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
      <AlertDialog open={Boolean(decision)} onOpenChange={open => !open && !busy && setDecision(null)}>
        <AlertDialogContent className="pa-action-dialog">
          <AlertDialogHeader>
            <AlertDialogTitle>{decision?.direction === "incoming" ? "この申請を辞退しますか？" : "申請を取り消しますか？"}</AlertDialogTitle>
            <AlertDialogDescription>{decision?.otherName}さんとの交換申請が終了します。</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>戻る</AlertDialogCancel>
            <AlertDialogAction disabled={busy} onClick={event => {
              event.preventDefault();
              if (decision) void act({ action: decision.direction === "incoming" ? "trade.decline" : "trade.cancel", tradeId: decision.id },
                decision.direction === "incoming" ? "交換申請を辞退しました" : "交換申請を取り消しました")
                .then(ok => { if (ok) setDecision(null); });
            }}>{busy ? "処理中…" : decision?.direction === "incoming" ? "辞退する" : "取り消す"}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <AlertDialog open={Boolean(accept)} onOpenChange={(open) => !open && !busy && setAccept(null)}>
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
          {accept && <TradePair give={ownCards.find(c => c.id === accept.requestedCard?.id) ?? accept.requestedCard} receive={accept.offeredCard} />}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>戻る</AlertDialogCancel>
            <AlertDialogAction
              disabled={busy || !accept?.offeredCard || !accept?.requestedCard || !ownCards.some(c => c.id === accept.requestedCard?.id)}
              onClick={event => {
                event.preventDefault();
                if (accept) void act({ action: "trade.accept", tradeId: accept.id }, "✓ TRADE COMPLETE — カードを交換しました")
                  .then(ok => { if (ok) setAccept(null); });
              }}
            >
              {busy ? "処理中…" : "交換を確定"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
