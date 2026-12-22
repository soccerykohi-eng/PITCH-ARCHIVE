"use client";

import {
  useCallback,
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
} from "react";
import { useRouter } from "next/navigation";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import AdminOverview from "./components/admin-overview";
import CoinGrant from "./coin-grant";
import NativeBackButton from "./components/native-back-button";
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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Coins,
  FileText,
  LayoutDashboard,
  LibraryBig,
  KeyRound,
  PackageOpen,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  UsersRound,
} from "lucide-react";
import type { PackView, SharedCard } from "./types";
import { FriendCode, MenuShortcuts } from "./components/menu-shortcuts";
import SocialPanel from "./social-panel";
import AdminCardLibrary, { type CatalogCard } from "./admin-card-library";
import PackOpeningExperience from "./components/pack-opening-experience";
import CardBook from "./components/card-book";
import CollectionCardViewer from "./components/collection-card-viewer";
import { useAppData } from "./components/app/app-data-provider";
import type { DashboardUser } from "./dashboard-types";

type UserView = DashboardUser;
type PurgePreview = {
  userCount:number;
  googleLinkedCount:number;
  cardCopies:number;
  packOpenings:number;
  friendRelations:number;
  trades:number;
  pointsTotal:number;
};
export type RootRoute="/packs" | "/collection" | "/friends" | "/friends/requests" | "/friends/trades" | "/menu";

const CARD_IMAGE_MAX_SIDE = 1200;
const UPLOAD_CHUNK_BYTES = 160 * 1024;
const MAX_PUBLISHED_PACKS = 3;
const USERS_PER_PAGE = 6;
const PACKS_PER_PAGE = 4;

function localDateTimeValue(value: number) {
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
    .toISOString()
    .slice(0, 16);
}

function canvasBlob(canvas: HTMLCanvasElement, type: string, quality: number) {
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (blob) =>
        blob ? resolve(blob) : reject(new Error("画像を変換できませんでした")),
      type,
      quality,
    ),
  );
}

async function optimizeCardImage(file: File) {
  const bitmap = await createImageBitmap(file, {
    imageOrientation: "from-image",
  });
  const canvas = document.createElement("canvas");
  const initialScale = Math.min(
    1,
    CARD_IMAGE_MAX_SIDE / Math.max(bitmap.width, bitmap.height),
  );
  const width = Math.max(1, Math.round(bitmap.width * initialScale));
  const height = Math.max(1, Math.round(bitmap.height * initialScale));
  let output: Blob | null = null;
  try {
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d", { alpha: false });
    if (!context) throw new Error("画像を処理できませんでした");
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = "high";
    context.fillStyle = "#090a09";
    context.fillRect(0, 0, width, height);
    context.drawImage(bitmap, 0, 0, width, height);

    output = await canvasBlob(canvas, "image/webp", 0.85);
  } finally {
    bitmap.close();
  }
  if (!output) throw new Error("画像を圧縮できませんでした");
  const base = file.name.replace(/\.[^.]+$/, "") || "card";
  return new File([output], `${base}.webp`, {
    type: "image/webp",
    lastModified: Date.now(),
  });
}

function CardTile({
  card,
  onSelect,
}: {
  card: SharedCard;
  onSelect?: () => void;
}) {
  const content = (
    <>
      {(card.quantity ?? 1) > 1 ? (
        <b
          className="duplicate-card-badge"
          aria-label={`${card.quantity}枚所持`}
        >
          ×{card.quantity}
        </b>
      ) : null}
      <img
        src={card.imageUrl}
        alt={`${card.name}のカード`}
        loading="lazy"
        decoding="async"
      />
      <div className="shared-card-meta">
        <span>{card.rarity}</span>
        <strong>{card.name}</strong>
        <small>
          {card.team || card.country} · {card.position}
        </small>
      </div>
    </>
  );
  return onSelect ? (
    <button
      type="button"
      className="shared-card shared-card-button"
      onClick={onSelect}
      aria-label={`${card.name}の詳細を見る`}
    >
      {content}
    </button>
  ) : (
    <article className="shared-card">{content}</article>
  );
}

function getOwnedIds(collection: SharedCard[]) {
  return new Set(collection.filter(card => (card.quantity ?? 1) > 0).map(card => card.id));
}

function PublicPack({
  pack,
  ownedIds,
  onOpen,
  onViewCards,
}: {
  pack: PackView;
  ownedIds: ReadonlySet<string>;
  onOpen: () => void;
  onViewCards: () => void;
}) {
  const [cardIndex, setCardIndex] = useState(0);
  const swipeStart = useRef<number | null>(null);
  const cardCount = pack.cards.length;
  const owned = pack.cards.filter(card => ownedIds.has(card.id)).length;
  const complete = cardCount > 0 && owned === cardCount;
  const changeCard = (offset: number) => {
    if (cardCount < 2) return;
    setCardIndex((index) => (index + offset + cardCount) % cardCount);
  };
  const carouselCards = cardCount < 2
    ? pack.cards.map((card) => ({ card, position:"center" as const }))
    : [
        { card:pack.cards[(cardIndex - 1 + cardCount) % cardCount],position:"left" as const },
        { card:pack.cards[cardIndex % cardCount],position:"center" as const },
        { card:pack.cards[(cardIndex + 1) % cardCount],position:"right" as const },
      ];
  const firstOpen = pack.openCount === 0;
  const openingStatus = firstOpen ? "初回無料" : "1回 100 COINS";
  return (
    <section className="featured-pack">
      <span className="sr-only">CURRENT PACK</span>
      <div
        className="pack-showcase pack-card-carousel"
        role="group"
        aria-label={`${pack.name}の収録カード`}
        onPointerDown={(event) => {
          event.stopPropagation();
          if ((event.target as HTMLElement).closest("button")) return;
          swipeStart.current=event.clientX;
          event.currentTarget.setPointerCapture(event.pointerId);
        }}
        onPointerUp={(event) => {
          event.stopPropagation();
          const start=swipeStart.current;
          swipeStart.current=null;
          if (start === null) return;
          const distance=event.clientX-start;
          if (Math.abs(distance) >= 32) changeCard(distance < 0 ? 1 : -1);
        }}
        onPointerCancel={() => { swipeStart.current=null; }}
      >
        <div className="pack-orbit" />
        {carouselCards.length ? (
          carouselCards.map(({ card,position }) => (
            <img
              key={`${position}-${card.id}`}
              className={`pack-carousel-card is-${position}`}
              src={card.imageUrl}
              alt={position === "center" ? card.name : ""}
              aria-hidden={position !== "center"}
              loading="lazy"
              decoding="async"
            />
          ))
        ) : (
          <div className="empty-pack-mark">
            <PackageOpen size={42} />
          </div>
        )}
        {cardCount > 1 ? <>
          <button type="button" className="pack-carousel-control is-previous" aria-label="前の収録カード" onClick={(event) => { event.stopPropagation();changeCard(-1); }}><ChevronLeft /></button>
          <button type="button" className="pack-carousel-control is-next" aria-label="次の収録カード" onClick={(event) => { event.stopPropagation();changeCard(1); }}><ChevronRight /></button>
          <span className="pack-carousel-count" aria-live="polite">{cardIndex + 1} / {cardCount}</span>
        </> : null}
      </div>
      <div className="featured-pack-copy">
        <h2>{pack.name}</h2>
      </div>
      <div className="featured-pack-status">
        <div>
          <span>{complete ? "全種類所持" : openingStatus}</span>
          {pack.endAt != null ? <time dateTime={new Date(pack.endAt).toISOString()}>
            {new Date(pack.endAt).toLocaleString("ja-JP", {
              timeZone:"Asia/Tokyo", month:"numeric", day:"numeric", hour:"2-digit", minute:"2-digit", hourCycle:"h23",
            })} 終了（日本時間）
          </time> : <small>終了日時の設定なし</small>}
        </div>
        <div className="pack-progress">
          <span>{complete ? "コンプリート" : "収集状況"}</span>
          <strong>{owned} / {cardCount} 種類</strong>
          <progress value={owned} max={cardCount || 1} aria-label="収集状況"/>
        </div>
      </div>
      <div className="featured-pack-actions">
        <Button disabled={complete || !pack.cards.length} onClick={onOpen}>
          {complete ? "コンプリート済み" : <>
            <Sparkles size={16} />
            <span className="pack-action-full">{firstOpen ? "無料でパックを開ける" : "100コインでパックを開ける"}</span>
            <span className="pack-action-short">{firstOpen ? "無料で開ける" : "100コインで開ける"}</span>
          </>}
        </Button>
        <button type="button" onClick={onViewCards}>
          <span className="pack-action-full">収録カードを見る</span>
          <span className="pack-action-short">収録一覧</span>
          <ChevronRight size={15} />
        </button>
      </div>
    </section>
  );
}

function PackCardCatalog({
  pack,
  collection,
  onBack,
  onCardSelect,
}: {
  pack: PackView;
  collection: SharedCard[];
  onBack: () => void;
  onCardSelect: (card: SharedCard, scope: SharedCard[]) => void;
}) {
  const [missingOnly, setMissingOnly] = useState(false);
  const ownedIds = getOwnedIds(collection);
  const missing = pack.cards.filter(card => !ownedIds.has(card.id));
  return (
    <section className="pack-catalog-page">
      <header className="pack-catalog-header">
        <div>
          <h1>{pack.name}</h1>
          <span>{pack.cards.length} CARDS</span>
          <span>所持 {pack.cards.length - missing.length} / {pack.cards.length} 種類</span>
        </div>
        <button type="button" className="pack-missing" aria-pressed={missingOnly}
          onClick={() => setMissingOnly(value => !value)}>
          未所持のみ（{missing.length}）
        </button>
      </header>
      {missingOnly && !missing.length && <p className="pack-complete">
        {pack.cards.length ? "全種類を所持しています" : "収録カードはありません"}
      </p>}
      <div className="pack-catalog-grid">
        {pack.cards.map((card, index) => missingOnly && ownedIds.has(card.id) ? null : (
          <div
            className={`select-card ${ownedIds.has(card.id) ? "is-selected" : ""}`}
            key={card.id}
          >
            <i className="pack-card-number">
              {String(index + 1).padStart(2, "0")}
            </i>
            <CardTile card={card} onSelect={() => onCardSelect(card, missingOnly ? missing : pack.cards)} />
            {ownedIds.has(card.id) ? (
              <span className="drawn-label">所持</span>
            ) : null}
          </div>
        ))}
      </div>
      <div className="native-back-footer pack-catalog-back"><NativeBackButton onClick={onBack}/></div>
    </section>
  );
}

function DailyBonus({ onChanged,onNotice }: {
  onChanged: () => void;
  onNotice: (message: string) => void;
}) {
  type LoginBonus = {
    date: string;
    reward: number;
    claimed: boolean;
    available: boolean;
    points: number;
    streak: number;
    streakDay: number;
    nextStreakReward: number;
    bonusType: "daily" | "wednesday" | "streak";
  };
  const [daily, setDaily] = useState<LoginBonus | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const load = useCallback(async () => {
    setFailed(false);
    try {
      const res = await fetch("/api/login-bonus", { cache: "no-store" });
      if (!res.ok) throw Error();
      setDaily(await res.json() as LoginBonus);
    } catch { setFailed(true); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function claim() {
    if (!daily?.available || busy) return;
    setBusy(true);
    try {
      const res = await fetch("/api/login-bonus", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "claim" }),
      });
      const data = await res.json() as {reward:number;error?:string};
      onNotice(res.ok ? `${data.reward}コインを受け取りました` : data.error ?? "受け取れませんでした");
    } catch {
      onNotice("通信に失敗しました。受取状況を確認してください");
    } finally {
      await load();
      onChanged();
      setBusy(false);
    }
  }
  if (failed) return <button className="menu-reload" onClick={() => void load()}>ログインボーナスを再読み込み</button>;
  if (!daily) return <div className="menu-loading" role="status">ログインボーナスを確認中…</div>;
  return (
    <section className="daily-bonus-panel">
      <div className="login-bonus-card">
        <header>
          <div>
            <p className="section-kicker">
              {daily?.bonusType === "streak"
                ? "7 DAY LOGIN BONUS"
                : daily?.bonusType === "wednesday"
                  ? "WEDNESDAY BONUS"
                  : "DAILY BONUS"}
            </p>
            <strong>ログインボーナス</strong>
          </div>
          <small>毎日 0:00 更新</small>
        </header>
        <strong className="login-bonus-reward"><Coins size={22}/>＋{daily.reward}<small>COINS</small></strong>
        <Button disabled={!daily.available || busy} onClick={() => void claim()}>
          {busy ? "確認中…" : daily.claimed ? "受取済み" : "受け取る"}
        </Button>
        <div className="bonus-week" aria-label="7日間の受取状況">
          {Array.from({length:7}, (_, i) => {
            const day = i + 1;
            const done = day <= daily.streak;
            return <span key={day} data-done={done} aria-current={day === daily.streakDay ? "date" : undefined}
              aria-label={`${day}日目${done ? " 受取済み" : ""}`}>
              {done ? <Check size={16} aria-hidden="true"/> : day}
            </span>;
          })}
        </div>
        <div className="login-bonus-streak">
          <strong>連続ログイン {daily.streakDay}日目</strong>
          <small>7日目 {daily.nextStreakReward} COINS</small>
        </div>
      </div>
    </section>
  );
}

function AdminPack({
  pack,
  catalog,
  publishedCount,
  onChanged,
  onNotice,
}: {
  pack: PackView;
  catalog: SharedCard[];
  publishedCount: number;
  onChanged: () => void;
  onNotice: (message: string) => void;
}) {
  const [json, setJson] = useState("");
  const [image, setImage] = useState<File | null>(null);
  const [fileKey, setFileKey] = useState(0);
  const [busy, setBusy] = useState(false);
  const [busyLabel, setBusyLabel] = useState("追加中…");
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [manageOpen, setManageOpen] = useState(false);
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const [editName, setEditName] = useState(pack.name);
  const [editDescription, setEditDescription] = useState(pack.description);
  const [publishAtInput, setPublishAtInput] = useState(
    localDateTimeValue(Date.now() + 24 * 60 * 60 * 1000),
  );
  const [endAtInput, setEndAtInput] = useState(
    localDateTimeValue(Date.now() + 8 * 24 * 60 * 60 * 1000),
  );
  const [catalogSearch, setCatalogSearch] = useState("");
  const imagePreview = useMemo(
    () => (image ? URL.createObjectURL(image) : ""),
    [image],
  );
  useEffect(
    () => () => {
      if (imagePreview) URL.revokeObjectURL(imagePreview);
    },
    [imagePreview],
  );

  const packCardIds = useMemo(
    () => new Set(pack.cards.map((card) => card.id)),
    [pack.cards],
  );
  const availableCards = useMemo(() => {
    const query = catalogSearch.trim().toLocaleLowerCase();
    return catalog.filter(
      (card) =>
        !packCardIds.has(card.id) &&
        (!query ||
          `${card.name} ${card.team} ${card.country} ${card.series} ${card.rarity}`
            .toLocaleLowerCase()
            .includes(query)),
    );
  }, [catalog, catalogSearch, packCardIds]);

  let jsonPreview: {
    name?: string;
    rarity?: string;
    series?: string;
  } | null = null;
  if (json.trim()) {
    try {
      const normalized = json
        .replace(/&#(?:x20|32);/gi, " ")
        .replace(/&nbsp;/gi, " ")
        .replace(/```(?:json)?/gi, "")
        .replace(/```/g, "")
        .trim();
      jsonPreview = JSON.parse(
        normalized.slice(
          normalized.indexOf("{"),
          normalized.lastIndexOf("}") + 1,
        ),
      );
    } catch {
      jsonPreview = null;
    }
  }

  async function uploadCard() {
    if (!image || !json.trim())
      return onNotice("画像とJSONを両方選択してください");
    setBusy(true);
    setBusyLabel("画像を最適化中…");
    try {
      const uploadImage = await optimizeCardImage(image);
      const uploadId = crypto.randomUUID();
      const totalChunks = Math.ceil(uploadImage.size / UPLOAD_CHUNK_BYTES);
      for (let index = 0; index < totalChunks; index++) {
        setBusyLabel(`画像を送信中… ${index + 1}/${totalChunks}`);
        const start = index * UPLOAD_CHUNK_BYTES;
        const chunkForm = new FormData();
        chunkForm.set("uploadId", uploadId);
        chunkForm.set("index", String(index));
        chunkForm.set(
          "chunk",
          uploadImage.slice(
            start,
            Math.min(start + UPLOAD_CHUNK_BYTES, uploadImage.size),
          ),
          `chunk-${index}`,
        );
        const chunkResponse = await fetch(`/api/admin/packs/${pack.id}/cards`, {
          method: "PUT",
          body: chunkForm,
        });
        const chunkRaw = await chunkResponse.text();
        let chunkResult: { error?: string } = {};
        try {
          chunkResult = chunkRaw ? JSON.parse(chunkRaw) : {};
        } catch {
          chunkResult = {};
        }
        if (!chunkResponse.ok)
          throw new Error(
            chunkResult.error ??
              `画像の送信に失敗しました（${chunkResponse.status}）`,
          );
      }
      setBusyLabel("カード情報を保存中…");
      const response = await fetch(`/api/admin/packs/${pack.id}/cards`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          uploadId,
          totalChunks,
          json,
          contentType: uploadImage.type,
          fileName: uploadImage.name,
        }),
      });
      const raw = await response.text();
      let result: { error?: string; id?: string } = {};
      try {
        result = raw ? JSON.parse(raw) : {};
      } catch {
        result = {};
      }
      if (!response.ok)
        onNotice(
          result.error ?? `カードを追加できませんでした（${response.status}）`,
        );
      else {
        setJson("");
        setImage(null);
        setFileKey((value) => value + 1);
        onNotice("カードをパックに追加しました");
        onChanged();
      }
    } catch (error) {
      onNotice(
        error instanceof Error
          ? error.message
          : "画像の処理または通信に失敗しました",
      );
    } finally {
      setBusy(false);
      setBusyLabel("追加中…");
    }
  }

  async function changeReleaseStatus(
    next: "draft" | "scheduled" | "published" | "archived",
  ) {
    if (next === "published" && publishedCount >= MAX_PUBLISHED_PACKS)
      return onNotice(
        "公開上限は3パックです。公開中のパックを終了してください",
      );
    const response = await fetch(`/api/admin/packs/${pack.id}/publish`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        status: next,
        publishAt: new Date(publishAtInput).getTime(),
        endAt:
          next === "published"
            ? Date.now() + 7 * 24 * 60 * 60 * 1000
            : new Date(endAtInput).getTime(),
      }),
    });
    const result = await response.json();
    if (!response.ok)
      onNotice(result.error ?? "公開状態を変更できませんでした");
    else {
      setScheduleOpen(false);
      onNotice(
        next === "scheduled"
          ? "公開を予約しました"
          : next === "published"
            ? "パックを公開しました"
            : next === "draft"
              ? "公開予約を取り消しました"
              : "パックの公開を終了しました",
      );
      onChanged();
    }
  }

  async function duplicatePack() {
    const response = await fetch(`/api/admin/packs/${pack.id}/duplicate`, {
      method: "POST",
    });
    const result = await response.json();
    if (!response.ok) onNotice(result.error ?? "パックを複製できませんでした");
    else {
      onNotice("カードを引き継いだ下書きを作成しました");
      onChanged();
    }
  }

  async function saveDetails() {
    const response = await fetch(`/api/admin/packs/${pack.id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: editName, description: editDescription }),
    });
    const result = await response.json();
    if (!response.ok)
      onNotice(result.error ?? "基本情報を保存できませんでした");
    else {
      setEditOpen(false);
      onNotice("リリース情報を保存しました");
      onChanged();
    }
  }

  async function changePackCard(cardId: string, action: "add" | "remove") {
    const response = await fetch(`/api/admin/packs/${pack.id}/cards`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ cardId, action }),
    });
    const result = await response.json();
    if (!response.ok)
      onNotice(result.error ?? "収録カードを変更できませんでした");
    else {
      onNotice(
        action === "add"
          ? "登録済みカードを追加しました"
          : "パックからカードを外しました",
      );
      onChanged();
    }
  }

  async function deletePack() {
    const response = await fetch(`/api/admin/packs/${pack.id}`, {
      method: "DELETE",
    });
    const result = await response.json();
    setDeleteOpen(false);
    if (!response.ok) onNotice(result.error ?? "パックを削除できませんでした");
    else {
      onNotice("パックを削除しました");
      onChanged();
    }
  }

  const statusLabel =
    pack.status === "published"
      ? "公開中"
      : pack.status === "scheduled"
        ? "公開予約"
        : pack.status === "archived"
          ? "終了"
          : "下書き";
  return (
    <article className={`admin-pack ${manageOpen ? "is-managing" : ""}`}>
      <div className="admin-pack-head">
        <div>
          <div className="admin-pack-meta">
            <span className={`pack-status status-${pack.status}`}>
              {statusLabel}
            </span>
            <span>{pack.cards.length}枚</span>
            {pack.status === "scheduled" && pack.publishAt ? (
              <span>
                {new Date(pack.publishAt).toLocaleString("ja-JP", {
                  timeZone: "Asia/Tokyo",
                  month: "numeric",
                  day: "numeric",
                  hour: "2-digit",
                  minute: "2-digit",
                })}
              </span>
            ) : null}
          </div>
          <h3>{pack.name}</h3>
          <p>{pack.description || "説明なし"}</p>
        </div>
        <div className="admin-pack-actions">
          <Button variant="outline" onClick={() => setPreviewOpen(true)}>
            プレビュー
          </Button>
          <Button onClick={() => setManageOpen((value) => !value)}>
            {manageOpen ? "閉じる" : "管理"}
          </Button>
        </div>
      </div>
      <div className="admin-card-strip">
        {pack.cards.length ? (
          pack.cards.map((card) => (
            <div className="admin-card-item" key={card.id}>
              <CardTile card={card} />
              {pack.status === "draft" ? (
                <button
                  type="button"
                  className="remove-pack-card"
                  onClick={() => void changePackCard(card.id, "remove")}
                  aria-label={`${card.name}をパックから外す`}
                >
                  外す
                </button>
              ) : null}
            </div>
          ))
        ) : (
          <p className="mini-empty">カードはまだありません</p>
        )}
      </div>
      {manageOpen ? (
        <div className="admin-pack-manager">
          <div className="admin-pack-commandbar">
            {pack.status === "draft" ? (
              <>
                <Button
                  variant="outline"
                  onClick={() => {
                    setEditName(pack.name);
                    setEditDescription(pack.description);
                    setEditOpen(true);
                  }}
                >
                  基本情報
                </Button>
                <Button variant="outline" onClick={() => setScheduleOpen(true)}>
                  公開予約
                </Button>
                <Button
                  variant="outline"
                  onClick={() => void changeReleaseStatus("published")}
                >
                  今すぐ公開
                </Button>
              </>
            ) : null}
            {pack.status === "scheduled" ? (
              <Button
                variant="outline"
                onClick={() => void changeReleaseStatus("draft")}
              >
                予約取消
              </Button>
            ) : null}
            {pack.status === "published" ? (
              <Button
                variant="outline"
                onClick={() => void changeReleaseStatus("archived")}
              >
                公開終了
              </Button>
            ) : null}
            <Button variant="outline" onClick={duplicatePack}>
              複製
            </Button>
            {pack.status !== "published" ? (
              <Button
                variant="outline"
                className="delete-pack-button"
                onClick={() => setDeleteOpen(true)}
              >
                削除
              </Button>
            ) : null}
          </div>
          {pack.status === "draft" ? (
            <>
              <div className="card-upload-head">
                <div>
                  <strong>収録カード</strong>
                  <small>登録済みから選択、または新しいカードを登録</small>
                </div>
                <Button variant="outline" onClick={() => setPickerOpen(true)}>
                  収録カードを選ぶ
                </Button>
              </div>
              <div className="card-upload">
                <div className={`image-drop ${image ? "has-image" : ""}`}>
                  <label htmlFor={`card-image-${pack.id}`}>
                    完成カード画像
                  </label>
                  <Input
                    key={fileKey}
                    id={`card-image-${pack.id}`}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={(event) =>
                      setImage(event.target.files?.[0] ?? null)
                    }
                  />
                  {image ? (
                    <div className="upload-preview">
                      <img
                        src={imagePreview}
                        alt="追加するカードのプレビュー"
                      />
                      <span>
                        <strong>{image.name}</strong>
                        <small>
                          {(image.size / 1024 / 1024).toFixed(1)} MB
                        </small>
                      </span>
                    </div>
                  ) : (
                    <p>PNG・JPEG・WebP</p>
                  )}
                </div>
                <div className="json-field">
                  <label htmlFor={`card-json-${pack.id}`}>専用GPTのJSON</label>
                  <Textarea
                    id={`card-json-${pack.id}`}
                    rows={7}
                    value={json}
                    onChange={(event) => setJson(event.target.value)}
                    placeholder={'{"schema":"pitch-archive-card-v2", ...}'}
                  />
                  {json.trim() ? (
                    <div
                      className={`json-check ${jsonPreview ? "is-valid" : "is-invalid"}`}
                    >
                      {jsonPreview ? (
                        <>
                          <strong>{jsonPreview.name || "選手名なし"}</strong>
                          <span>
                            {jsonPreview.rarity || "RARITYなし"} ·{" "}
                            {jsonPreview.series || "SERIESなし"}
                          </span>
                        </>
                      ) : (
                        <span>JSONの形式を確認してください</span>
                      )}
                    </div>
                  ) : null}
                </div>
                <Button
                  className="upload-submit"
                  onClick={uploadCard}
                  disabled={busy || !image || !jsonPreview}
                >
                  {busy ? busyLabel : "カードを追加"}
                </Button>
              </div>
            </>
          ) : (
            <div className="pack-locked">
              <strong>
                {pack.status === "published"
                  ? "公開中の内容は固定されています"
                  : "終了したパックです"}
              </strong>
              <p>
                内容を変更する場合は複製して新しい下書きを作成してください。
              </p>
            </div>
          )}
        </div>
      ) : null}
      <AlertDialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <AlertDialogContent className="delete-pack-dialog">
          <AlertDialogHeader>
            <AlertDialogTitle>「{pack.name}」を削除しますか？</AlertDialogTitle>
            <AlertDialogDescription>
              パックと選択履歴は削除されます。この操作は元に戻せません。参加者が獲得済みのカードと登録済みカード画像は残ります。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>キャンセル</AlertDialogCancel>
            <AlertDialogAction onClick={deletePack}>
              パックを削除
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <Dialog open={editOpen} onOpenChange={setEditOpen}>
        <DialogContent className="pack-create-dialog">
          <DialogHeader>
            <p className="section-kicker">EDIT RELEASE</p>
            <DialogTitle>基本情報を編集</DialogTitle>
            <DialogDescription>
              下書きの名前と説明を変更できます。
            </DialogDescription>
          </DialogHeader>
          <div className="pack-create-form">
            <div>
              <label htmlFor={`edit-name-${pack.id}`}>リリース名</label>
              <Input
                id={`edit-name-${pack.id}`}
                value={editName}
                onChange={(event) => setEditName(event.target.value)}
              />
            </div>
            <div>
              <label htmlFor={`edit-description-${pack.id}`}>説明</label>
              <Textarea
                id={`edit-description-${pack.id}`}
                rows={4}
                value={editDescription}
                onChange={(event) => setEditDescription(event.target.value)}
              />
            </div>
            <Button onClick={saveDetails} disabled={!editName.trim()}>
              変更を保存
            </Button>
          </div>
        </DialogContent>
      </Dialog>
      <Dialog open={scheduleOpen} onOpenChange={setScheduleOpen}>
        <DialogContent className="pack-create-dialog">
          <DialogHeader>
            <p className="section-kicker">SCHEDULE RELEASE</p>
            <DialogTitle>公開を予約</DialogTitle>
            <DialogDescription>
              指定した日時に自動公開し、終了日時にパック画面から非表示になります。
            </DialogDescription>
          </DialogHeader>
          <div className="pack-create-form schedule-form">
            <div>
              <label htmlFor={`publish-at-${pack.id}`}>公開日時</label>
              <Input
                id={`publish-at-${pack.id}`}
                type="datetime-local"
                value={publishAtInput}
                onChange={(event) => setPublishAtInput(event.target.value)}
              />
            </div>
            <div>
              <label htmlFor={`end-at-${pack.id}`}>終了日時</label>
              <Input
                id={`end-at-${pack.id}`}
                type="datetime-local"
                value={endAtInput}
                onChange={(event) => setEndAtInput(event.target.value)}
              />
            </div>
            <Button
              onClick={() => void changeReleaseStatus("scheduled")}
              disabled={!publishAtInput || !endAtInput}
            >
              この内容で予約
            </Button>
          </div>
        </DialogContent>
      </Dialog>
      <Dialog open={pickerOpen} onOpenChange={setPickerOpen}>
        <DialogContent className="card-picker-dialog">
          <DialogHeader>
            <p className="section-kicker">CARD LIBRARY</p>
            <DialogTitle>収録カードを選択</DialogTitle>
            <DialogDescription>
              登録済みカードを「{pack.name}
              」に追加します。追加済みのカードは表示されません。
            </DialogDescription>
          </DialogHeader>
          <div className="card-picker-summary">
            <span>
              現在の収録<strong>{pack.cards.length}枚</strong>
            </span>
            <span>
              追加可能<strong>{availableCards.length}枚</strong>
            </span>
          </div>
          <Input
            className="card-picker-search"
            value={catalogSearch}
            onChange={(event) => setCatalogSearch(event.target.value)}
            placeholder="選手名・チーム・シリーズで検索"
          />
          {availableCards.length ? (
            <div className="card-picker-grid">
              {availableCards.map((card) => (
                <button
                  type="button"
                  key={card.id}
                  onClick={() => void changePackCard(card.id, "add")}
                >
                  <img
                    src={card.imageUrl}
                    alt=""
                    loading="lazy"
                    decoding="async"
                  />
                  <span>
                    <strong>{card.name}</strong>
                    <small>
                      {card.rarity} · {card.team || card.country}
                    </small>
                  </span>
                  <b>収録する</b>
                </button>
              ))}
            </div>
          ) : (
            <div className="picker-empty">
              条件に合う追加可能なカードはありません
            </div>
          )}
        </DialogContent>
      </Dialog>
      <Dialog open={previewOpen} onOpenChange={setPreviewOpen}>
        <DialogContent className="pack-preview-dialog">
          <DialogHeader>
            <p className="section-kicker">PLAYER PREVIEW</p>
            <DialogTitle>参加者画面のプレビュー</DialogTitle>
            <DialogDescription>
              公開前にリリースの表示を確認できます。
            </DialogDescription>
          </DialogHeader>
          <section className="public-pack preview-pack">
            <div className="public-pack-head">
              <div>
                <p className="section-kicker">RANDOM DRAW</p>
                <h3>{pack.name}</h3>
                <p>{pack.description || "説明はまだありません"}</p>
              </div>
              <div className="pack-badges">
                <span>{pack.cards.length} CARDS</span>
                <strong>1 RANDOM</strong>
              </div>
            </div>
            {pack.cards.length ? (
              <>
                <div className="public-card-grid">
                  {pack.cards.map((card) => (
                    <div className="select-card" key={card.id}>
                      <CardTile card={card} />
                    </div>
                  ))}
                </div>
                <div className="pack-draw-bar">
                  <span>収録カードから1枚をランダムで獲得</span>
                  <Button disabled>パックを開ける</Button>
                </div>
              </>
            ) : (
              <div className="picker-empty">
                カードを追加するとここに表示されます
              </div>
            )}
          </section>
        </DialogContent>
      </Dialog>
    </article>
  );
}

export default function ArchiveApp({ initialTab="packs",initialSocialView="friends" }: { initialTab?:"packs"|"collection"|"social"|"menu";initialSocialView?:"friends"|"requests"|"trades" }) {
  const router = useRouter();
  const { dashboard, activeRoot,refreshDashboard } = useAppData();
  const routeTab=activeRoot==="/collection"?"collection":activeRoot==="/friends"?"social":activeRoot==="/menu"?"menu":activeRoot==="/packs"?"packs":initialTab;
  const [cardCatalog, setCardCatalog] = useState<CatalogCard[]>([]);
  const [notice, setNotice] = useState("");
  const [packName, setPackName] = useState("");
  const [packDescription, setPackDescription] = useState("");
  const [packDialogOpen, setPackDialogOpen] = useState(false);
  const [creatingPack, setCreatingPack] = useState(false);
  const [claim, setClaim] = useState<PackView | null>(null);
  const packRail = useRef<HTMLDivElement>(null);
  const [selectedPackId, setSelectedPackId] = useState("");
  const [viewingPack, setViewingPack] = useState<PackView | null>(null);
  const [selectedCardScope, setSelectedCardScope] = useState<SharedCard[]>([]);
  const [selectedCard, setSelectedCard] = useState<SharedCard | null>(null);
  const [book,setBook]=useState(false);
  const publishedPacks = dashboard.packs.filter(
    (pack) => pack.status === "published",
  );
  const selectedPack = Math.max(0, publishedPacks.findIndex(pack => pack.id === selectedPackId));
  const restorePack = useEffectEvent((rail: HTMLDivElement) => {
    rail.scrollLeft = rail.clientWidth * selectedPack;
  });
  const releaseIds = JSON.stringify(publishedPacks.map(pack => pack.id));
  useEffect(() => {
    const rail = packRail.current;
    if (!rail) return;
    const resize = new ResizeObserver(() => restorePack(rail));
    resize.observe(rail);
    return () => resize.disconnect();
  }, [viewingPack, releaseIds, activeRoot]);
  const [collectionSearch, setCollectionSearch] = useState("");
  const [rarityFilter, setRarityFilter] = useState("ALL");
  const [seriesFilter, setSeriesFilter] = useState("ALL");
  const [duplicatesOnly, setDuplicatesOnly] = useState(false);
  const [adminPackFilter, setAdminPackFilter] = useState<
    "ALL" | PackView["status"]
  >("ALL");
  const [userSearch, setUserSearch] = useState("");
  const [userFilter, setUserFilter] = useState<"all" | "pending" | "unlinked" | "candidate">("all");
  const [selectedUserEmails, setSelectedUserEmails] = useState<string[]>([]);
  const [purgePreview, setPurgePreview] = useState<PurgePreview | null>(null);
  const [purgeConfirmation, setPurgeConfirmation] = useState("");
  const [purgingUsers, setPurgingUsers] = useState(false);
  const [userPage, setUserPage] = useState(1);
  const [adminPackSearch, setAdminPackSearch] = useState("");
  const [adminPackPage, setAdminPackPage] = useState(1);
  const [adminView, setAdminView] = useState<
    "overview" | "players" | "packs" | "cards" | "coins"
  >("packs");
  const [googleLinked, setGoogleLinked] = useState<boolean | null>(null);
  const [adminGoogleLinked, setAdminGoogleLinked] = useState<boolean | null>(null);
  const [managedUser, setManagedUser] = useState<UserView | null>(null);
  const [activeTab, setActiveTab] = useState<string>(routeTab);
  function openAdmin(view: typeof adminView) {
    if (view === "players") {
      setUserSearch("");
      setUserFilter("all");
      setSelectedUserEmails([]);
      setUserPage(1);
    }
    if (view === "packs") {
      setAdminPackSearch("");
      setAdminPackFilter("ALL");
      setAdminPackPage(1);
    }
    setAdminView(view);
    setActiveTab("admin");
    document.querySelector(".player-app-shell > .player-scroll")?.scrollTo(0, 0);
    window.scrollTo(0, 0);
  }
  const [activeRouteTab, setActiveRouteTab] = useState(routeTab);
  const [socialSubpageOpen, setSocialSubpageOpen] = useState(false);
  if (activeRouteTab !== routeTab) {
    setActiveRouteTab(routeTab);
    setActiveTab(routeTab);
    setSocialSubpageOpen(false);
  }
  useEffect(() => {
    router.prefetch("/settings");
  }, [router]);
  const load = useCallback(async () => {
    const result = await refreshDashboard();
    if (result?.session.role === "admin") {
        const cardsResponse = await fetch("/api/admin/cards", {
          cache: "no-store",
        });
        const cardsResult = await cardsResponse.json();
        if (cardsResponse.ok) setCardCatalog(cardsResult.cards ?? []);
    }
  }, [refreshDashboard]);
  useEffect(() => {
    if (dashboard?.session.role !== "admin" || cardCatalog.length) return;
    const controller = new AbortController();
    void fetch("/api/admin/cards", {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (response) => {
        const result = await response.json();
        if (response.ok) setCardCatalog(result.cards ?? []);
      })
      .catch((error) => {
        if (error instanceof Error && error.name !== "AbortError") {
          setNotice("データを読み込めませんでした");
        }
      });
    return () => controller.abort();
  }, [cardCatalog.length, dashboard?.session.role]);
  useEffect(() => {
    if (!dashboard || dashboard.session.role === "admin") return;
    const controller=new AbortController();
    void fetch("/api/auth/google/status",{ cache:"no-store",signal:controller.signal })
      .then(async (response) => {
        if (!response.ok) return;
        const result=await response.json() as { linked:boolean;email:string | null };
        setGoogleLinked(result.linked);
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, [dashboard]);
  useEffect(() => {
    if (!dashboard || dashboard.session.role !== "admin") return;
    const controller=new AbortController();
    void fetch("/api/admin/auth/google/status",{ cache:"no-store",signal:controller.signal })
      .then(async (response) => {
        if (!response.ok) return;
        const result=await response.json() as { linked:boolean;email:string | null };
        setAdminGoogleLinked(result.linked);
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, [dashboard]);
  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(""), 3000);
    return () => window.clearTimeout(timer);
  }, [notice]);
  async function createPack() {
    if (!packName.trim()) return setNotice("パック名を入力してください");
    setCreatingPack(true);
    try {
      const response = await fetch("/api/admin/packs", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: packName, description: packDescription }),
      });
      const result = await response.json();
      if (!response.ok)
        return setNotice(result.error ?? "パックを作成できませんでした");
      setPackName("");
      setPackDescription("");
      setPackDialogOpen(false);
      setNotice("新しいパックを作成しました");
      void load();
    } catch {
      setNotice("通信に失敗しました。もう一度お試しください");
    } finally {
      setCreatingPack(false);
    }
  }

  function seedInitialPack() {
    setAdminView("cards");
    setNotice("登録済みカード一覧を開きました");
  }

  async function updateUser(
    email: string,
    status: "approved" | "pending" | "suspended",
  ) {
    const response = await fetch("/api/admin/users", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email, status }),
    });
    const result = await response.json();
    if (!response.ok)
      return setNotice(result.error ?? "参加者を更新できませんでした");
    setNotice(
      status === "approved"
        ? "参加を承認しました"
        : status === "suspended"
          ? "アカウントを停止しました"
          : "承認を取り消しました",
    );
    setManagedUser(null);
    void load();
  }

  async function resetUserProfile(email: string) {
    const response = await fetch("/api/admin/users", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email, action: "reset-profile" }),
    });
    const result = await response.json();
    if (!response.ok)
      return setNotice(result.error ?? "プロフィールを初期化できませんでした");
    setNotice("名前とプロフィール画像を初期化しました");
    setManagedUser(null);
    void load();
  }

  async function previewUserPurge() {
    if (!selectedUserEmails.length) return;
    try {
      const response=await fetch("/api/admin/users/purge-preview",{
        method:"POST",headers:{ "content-type":"application/json" },body:JSON.stringify({ emails:selectedUserEmails }),
      });
      const result=await response.json() as PurgePreview & { error?:string };
      if (!response.ok) return setNotice(result.error ?? "削除内容を確認できませんでした");
      setPurgeConfirmation("");
      setPurgePreview(result);
    } catch { setNotice("削除内容を確認できませんでした"); }
  }

  async function purgeSelectedUsers() {
    if (!purgePreview) return;
    setPurgingUsers(true);
    try {
      const response=await fetch("/api/admin/users/purge",{
        method:"POST",headers:{ "content-type":"application/json" },body:JSON.stringify({ emails:selectedUserEmails,confirmation:purgeConfirmation }),
      });
      const result=await response.json() as { error?:string;userCount?:number };
      if (!response.ok) {
        setPurgePreview(null);
        return setNotice(result.error ?? "アカウントを削除できませんでした");
      }
      setNotice(`${result.userCount ?? selectedUserEmails.length}件のアカウントを削除しました`);
      setSelectedUserEmails([]);
      setPurgePreview(null);
      setPurgeConfirmation("");
      void load();
    } catch { setNotice("アカウントを削除できませんでした"); }
    finally { setPurgingUsers(false); }
  }

  function openCard(card: SharedCard, cards: SharedCard[]) {
    setSelectedCardScope(cards);
    setSelectedCard(card);
  }

  function openPackCatalog(pack: PackView) {
    setSelectedPackId(pack.id);
    setViewingPack(pack);
  }

  if (dashboard.session.status === "suspended")
    return (
      <main className="state-shell">
        <div className="pending-card">
          <img src="/icon-192.png" alt="" />
          <p className="section-kicker">ACCOUNT SUSPENDED</p>
          <h1>アカウントは停止中です</h1>
          <p>利用状況については運営へ確認してください。</p>
        </div>
      </main>
    );
  if (dashboard.session.status === "pending")
    return (
      <main className="state-shell">
        <div className="pending-card">
          <img src="/icon-192.png" alt="" />
          <p className="section-kicker">SESSION UNAVAILABLE</p>
          <h1>現在利用できません</h1>
          <p>{dashboard.session.displayName}さんの利用状況については運営へ確認してください。</p>
        </div>
      </main>
    );

  const isAdmin = dashboard.session.role === "admin";
  const pendingUsers = dashboard.users.filter(
    (user) => user.role === "player" && user.status === "pending",
  );
  const ownedIds = getOwnedIds(dashboard.collection);
  const playerUsers = dashboard.users.filter((user) => user.role === "player");
  const normalizedUserSearch = userSearch.trim().toLocaleLowerCase();
  const isCleanupCandidate=(user:UserView) => !user.googleLinked && user.cardCount === 0 && user.friendCount === 0 && user.tradeCount === 0 && user.packOpeningCount === 0;
  const filteredUsers = playerUsers.filter((user) =>
    (userFilter === "all" || (userFilter === "pending" && user.status === "pending") || (userFilter === "unlinked" && !user.googleLinked) || (userFilter === "candidate" && isCleanupCandidate(user))) &&
    (!normalizedUserSearch || `${user.displayName} ${user.email}`.toLocaleLowerCase().includes(normalizedUserSearch)),
  );
  const userPageCount = Math.max(
    1,
    Math.ceil(filteredUsers.length / USERS_PER_PAGE),
  );
  const currentUserPage = Math.min(userPage, userPageCount);
  const pagedUsers = filteredUsers.slice(
    (currentUserPage - 1) * USERS_PER_PAGE,
    currentUserPage * USERS_PER_PAGE,
  );
  const normalizedPackSearch = adminPackSearch.trim().toLocaleLowerCase();
  const filteredAdminPacks = dashboard.packs.filter(
    (pack) =>
      (adminPackFilter === "ALL" || pack.status === adminPackFilter) &&
      (!normalizedPackSearch ||
        `${pack.name} ${pack.description}`
          .toLocaleLowerCase()
          .includes(normalizedPackSearch)),
  );
  const adminPackPageCount = Math.max(
    1,
    Math.ceil(filteredAdminPacks.length / PACKS_PER_PAGE),
  );
  const currentAdminPackPage = Math.min(adminPackPage, adminPackPageCount);
  const visibleAdminPacks = filteredAdminPacks.slice(
    (currentAdminPackPage - 1) * PACKS_PER_PAGE,
    currentAdminPackPage * PACKS_PER_PAGE,
  );
  const seriesOptions = Array.from(
    new Set(dashboard.collection.map((card) => card.series)),
  ).sort();
  const normalizedCollectionSearch = collectionSearch
    .trim()
    .toLocaleLowerCase();
  const visibleCollection = dashboard.collection.filter(
    (card) =>
      (!duplicatesOnly || (card.quantity ?? 1) > 1) &&
      (rarityFilter === "ALL" || card.rarity === rarityFilter) &&
      (seriesFilter === "ALL" || card.series === seriesFilter) &&
      (!normalizedCollectionSearch ||
        `${card.name} ${card.team} ${card.country} ${card.series}`
          .toLocaleLowerCase()
          .includes(normalizedCollectionSearch)),
  );
  const totalCardCount = dashboard.collection.reduce(
    (total, card) => total + (card.quantity ?? 1),
    0,
  );
  const duplicateCardCount = totalCardCount - dashboard.collection.length;
  const managedCardCount = new Set(
    dashboard.packs.flatMap((pack) => pack.cards.map((card) => card.id)),
  ).size;
  const selectedCardList = selectedCardScope.length
    ? selectedCardScope
    : selectedCard &&
        visibleCollection.some((card) => card.id === selectedCard.id)
      ? visibleCollection
      : dashboard.collection;

  return (
    <main className={`network-shell ${socialSubpageOpen || viewingPack || selectedCard || claim || activeTab==="admin" ? "has-native-subpage" : ""}`}>
      <Tabs
        value={activeTab}
        className="network-tabs"
      >
        <TabsContent
          value="packs"
          className="network-page"
        >
          {viewingPack ? (
            <PackCardCatalog
              pack={viewingPack}
              collection={dashboard.collection}
              onBack={() => setViewingPack(null)}
              onCardSelect={openCard}
            />
          ) : (
            <>
              <section className="packs-heading">
                <div>
                  <p className="section-kicker">BOOSTER RELEASES</p>
                  <div className="pack-title-row">
                    <h1>パック</h1>
                    <span className="published-pack-count" role="status">
                      公開中 {publishedPacks.length}件
                    </span>
                  </div>
                </div>
                <span className="pack-balance" aria-label={`所持コイン ${dashboard.session.points}`}>
                  <Coins aria-hidden="true" />
                  <strong>{dashboard.session.points.toLocaleString("ja-JP")}</strong>
                  <small>COINS</small>
                </span>
              </section>
              <section className="pack-view-content">
                <h2 className="pack-section-title">現在のパック</h2>
                {publishedPacks.length ? (
                  <>
                    {publishedPacks.length > 1 && (
                      <div className="pack-picker" role="group" aria-label="公開パックを選択">
                        {publishedPacks.map((pack, index) => (
                          <button key={pack.id} type="button" aria-pressed={index === selectedPack}
                            onClick={() => {
                              const rail = packRail.current;
                              if (rail) rail.scrollTo({ left: index * rail.clientWidth, behavior: "instant" });
                            }}>{pack.name}</button>
                        ))}
                      </div>
                    )}
                    <div className="featured-pack-rail" ref={packRail}
                      onScroll={event => {
                        const rail = event.currentTarget;
                        const index = Math.round(rail.scrollLeft / rail.clientWidth);
                        if (publishedPacks[index]) setSelectedPackId(publishedPacks[index].id);
                      }}>
                      {publishedPacks.map((pack) => (
                        <PublicPack
                          key={pack.id}
                          pack={pack}
                          ownedIds={ownedIds}
                          onOpen={() => setClaim(pack)}
                          onViewCards={() => openPackCatalog(pack)}
                        />
                      ))}
                    </div>
                  </>
                ) : (
                  <div className="network-empty pack-empty">
                    <PackageOpen size={30} />
                    <strong>公開中のパックはありません</strong>
                    <p>新しいパックが公開されると、ここに表示されます。</p>
                  </div>
                )}
              </section>
            </>
          )}
        </TabsContent>
        <TabsContent value="collection" className="network-page">
          <section className="collection-dashboard">
            <div>
              <p className="section-kicker">MY ARCHIVE</p>
              <h1>コレクション</h1>
              <p>
                {dashboard.collection.length}種類 · {totalCardCount}枚
              </p>
            </div>
          </section>
          <div className="pa-actions pa-switch"><button aria-pressed={!book} onClick={()=>setBook(false)}>所持カード</button><button aria-pressed={book} onClick={()=>setBook(true)}>カード図鑑</button></div>
          {book ? <CardBook open={openCard}/> : dashboard.collection.length ? (
            <>
              <div className="collection-tools">
                <label className="collection-search">
                  <Search size={17} aria-hidden="true" />
                  <Input
                    value={collectionSearch}
                    onChange={(event) =>
                      setCollectionSearch(event.target.value)
                    }
                    placeholder="選手名・クラブ・シリーズで検索"
                    aria-label="カードを検索"
                  />
                </label>
                <div className="rarity-chips" aria-label="レアリティで絞り込み">
                  {(["ALL","CORE","RARE","ELITE","ICON"] as const).map((rarity) => <button type="button" key={rarity} className={rarityFilter === rarity ? "is-active" : ""} onClick={() => setRarityFilter(rarity)}>{rarity === "ALL" ? "すべて" : rarity}</button>)}
                </div>
                <div className="collection-filters">
                  <Select value={seriesFilter} onValueChange={setSeriesFilter}>
                    <SelectTrigger
                      className="filter-select"
                      aria-label="シリーズで絞り込み"
                    >
                      <SelectValue placeholder="シリーズ" />
                    </SelectTrigger>
                    <SelectContent className="filter-select-content">
                      <SelectItem value="ALL">すべてのシリーズ</SelectItem>
                      {seriesOptions.map((series) => (
                        <SelectItem key={series} value={series}>
                          {series}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <button
                    type="button"
                    className={`duplicate-filter ${duplicatesOnly ? "is-active" : ""}`}
                    aria-pressed={duplicatesOnly}
                    onClick={() => setDuplicatesOnly((value) => !value)}
                  >
                    重複のみ
                    {duplicateCardCount ? <b>{duplicateCardCount}</b> : null}
                  </button>
                  <span>{visibleCollection.length}件</span>
                </div>
              </div>
              {visibleCollection.length ? (
                <div className="owned-grid collection-grid">
                  {visibleCollection.map((card) => (
                    <CardTile
                      key={card.id}
                      card={card}
                      onSelect={() => openCard(card, visibleCollection)}
                    />
                  ))}
                </div>
              ) : (
                <div className="network-empty">
                  <Search size={26} />
                  <strong>
                    {duplicatesOnly
                      ? "重複カードはありません"
                      : "条件に合うカードがありません"}
                  </strong>
                  <p>
                    {duplicatesOnly
                      ? "同じカードを2枚以上獲得すると、ここに表示されます。"
                      : "検索または絞り込み条件を変更してください。"}
                  </p>
                  <Button variant="outline" onClick={() => { setCollectionSearch("");setRarityFilter("ALL");setSeriesFilter("ALL");setDuplicatesOnly(false); }}>絞り込みをリセット</Button>
                </div>
              )}
            </>
          ) : (
            <div className="network-empty collection-empty">
              <LibraryBig size={32} />
              <strong>最初のカードを集めよう</strong>
              <p>公開パックを開けると、獲得したカードがここに並びます。</p>
              <Button onClick={() => router.push("/packs")}>
                パックを見る
              </Button>
            </div>
          )}
        </TabsContent>
        <TabsContent value="social" className="network-page">
          <SocialPanel
            key={initialSocialView}
            ownCards={dashboard.collection}
            onNotice={setNotice}
            onCollectionChanged={() => void load()}
            onSubpageChange={setSocialSubpageOpen}
            initialView={initialSocialView}
          />
        </TabsContent>
        <TabsContent value="menu" className="network-page">
          <section className="menu-page"><h1 className="root-page-title">メニュー</h1>
            <div className="member-pass">
              <button type="button" className="menu-profile" aria-label="プロフィールを編集" onClick={() => router.push("/settings")}>
                {dashboard.session.avatarUrl ? <img src={dashboard.session.avatarUrl} alt=""/> : <span>{dashboard.session.displayName.slice(0, 1)}</span>}
                <div>
                  <small>{isAdmin ? "PA / ADMIN" : "PA / MEMBER"}</small>
                  <h2>{dashboard.session.displayName}</h2>
                </div>
                <ChevronRight aria-hidden="true"/>
              </button>
              <dl>
                <div><dt>所持コイン</dt><dd>{dashboard.session.points.toLocaleString("ja-JP")}</dd></div>
                <div><dt>カード種類</dt><dd>{dashboard.collection.length.toLocaleString("ja-JP")}</dd></div>
                <div><dt>合計枚数</dt><dd>{totalCardCount.toLocaleString("ja-JP")}</dd></div>
              </dl>
              <FriendCode notify={setNotice}/>
            </div>
            <MenuShortcuts/>
            <p className="menu-section-label">今日</p><DailyBonus
              onChanged={() => void load()}
              onNotice={setNotice}
            />
            <p className="menu-section-label">アカウント</p><div className="menu-list">
              <button type="button" onClick={() => router.push("/settings")}>
                <Settings />
                <span>
                  <strong>アカウント設定</strong>
                  <small>名前とプロフィール画像を変更</small>
                </span>
                <ChevronRight />
              </button>
              {!isAdmin && googleLinked === false ? (
                <a href="/api/auth/google/start?mode=link">
                  <KeyRound aria-hidden="true" />
                  <span><strong>Googleアカウントを連携</strong><small>データを保護して別の端末でも復元</small></span>
                  <ChevronRight aria-hidden="true" />
                </a>
              ) : !isAdmin && googleLinked === true ? (
                <button type="button" onClick={() => router.push("/settings")}>
                  <KeyRound aria-hidden="true" />
                  <span><strong>Googleアカウント</strong><small>アカウントは保護されています</small></span>
                  <b className="menu-status">連携済み</b>
                </button>
              ) : null}
              {isAdmin && adminGoogleLinked === false ? (
                <button type="button" onClick={() => router.push("/settings")}>
                  <KeyRound aria-hidden="true" />
                  <span><strong>管理者Googleアカウント</strong><small>連携設定を完了してください</small></span>
                  <ChevronRight aria-hidden="true" />
                </button>
              ) : isAdmin && adminGoogleLinked === true ? (
                <button type="button" onClick={() => router.push("/settings")}>
                  <KeyRound aria-hidden="true" />
                  <span><strong>管理者Googleアカウント</strong><small>本人確認を設定済み</small></span>
                  <b className="menu-status">連携済み</b>
                </button>
              ) : null}
            </div>
            {isAdmin ? <>
              <p className="menu-section-label">運営</p><div className="menu-list">
                <button
                  type="button"
                  className="admin-menu-link"
                  onClick={() => openAdmin("overview")}
                >
                  <ShieldCheck />
                  <span>
                    <strong>運営ダッシュボード</strong>
                    <small>参加者・パック・操作ログを管理</small>
                  </span>
                  {pendingUsers.length ? <b>{pendingUsers.length}</b> : null}
                  <ChevronRight />
                </button>
              </div>
              <div className="menu-admin-shortcuts">
                <button onClick={() => openAdmin("packs")}><PackageOpen size={17}/>パック管理</button>
                <button onClick={() => openAdmin("players")}><UsersRound size={17}/>参加者管理</button>
                <button onClick={() => openAdmin("coins")}><Coins size={17}/>コイン配布</button>
              </div>
            </> : null}
            <p className="menu-section-label">その他</p><div className="menu-list"><a href="/privacy"><FileText aria-hidden="true" /><span><strong>プライバシーポリシー</strong></span><ChevronRight aria-hidden="true" /></a></div>
          </section>
        </TabsContent>
        {isAdmin ? (
          <TabsContent value="admin" className="network-page">
            <div className="native-back-footer">
              <NativeBackButton onClick={() => setActiveTab("menu")} ariaLabel="メニューに戻る" />
            </div>
            <section className="admin-compact-header">
              <div>
                <p className="section-kicker">ADMIN CONTROL</p>
                <h2>運営ダッシュボード</h2>
              </div>
              <Button onClick={() => setPackDialogOpen(true)}>
                ＋ パック作成
              </Button>
            </section>
            <nav className="admin-view-nav" aria-label="運営機能">
              {([
                ["overview", "概要", LayoutDashboard],
                ["packs", "パック", PackageOpen],
                ["cards", "カード", LibraryBig],
                ["players", "参加者", UsersRound],
                ["coins", "コイン配布", Coins],
              ] as const).map(([view, label, Icon]) => (
                <button key={view} type="button" aria-pressed={adminView === view}
                  className={adminView === view ? "is-active" : ""}
                  onClick={() => setAdminView(view)}>
                  <Icon aria-hidden="true"/>{label}
                  {view === "players" && pendingUsers.length > 0 && <b>{pendingUsers.length}</b>}
                </button>
              ))}
            </nav>
            {adminView === "overview" && (
              <AdminOverview packs={dashboard.packs} capacity={MAX_PUBLISHED_PACKS}
                pending={pendingUsers.length} players={playerUsers.length}
                showPending={() => {
                  openAdmin("players");
                  setUserFilter("pending");
                }}
                showPacks={(status, id) => {
                  openAdmin("packs");
                  setAdminPackFilter(status);
                  if (id) setAdminPackSearch(dashboard.packs.find(pack => pack.id === id)?.name ?? "");
                }}
              />
            )}
            {adminView === "players" ? (
              <section className="admin-section admin-compact-panel">
                <div className="admin-section-head">
                  <div>
                    <h3>参加者管理</h3>
                    <p>承認・停止・プロフィール初期化</p>
                  </div>
                  <span>{pendingUsers.length} PENDING</span>
                </div>
                <div className="admin-list-toolbar">
                  <Input
                    value={userSearch}
                    onChange={(event) => {
                      setUserSearch(event.target.value);
                      setUserPage(1);
                      setSelectedUserEmails([]);
                    }}
                    placeholder="名前・メールで検索"
                    aria-label="参加者を検索"
                  />
                  <span>{filteredUsers.length}人</span>
                </div>
                <div className="user-cleanup-filters" aria-label="参加者フィルター">
                  {([ ["all","全員"],["pending","承認待ち"],["unlinked","Google未連携"],["candidate","整理候補"] ] as const).map(([value,label]) => (
                    <button type="button" className={userFilter === value ? "is-active" : ""} key={value} onClick={() => { setUserFilter(value);setUserPage(1);setSelectedUserEmails([]); }}>{label}</button>
                  ))}
                  <button type="button" onClick={() => {
                    const selectable=filteredUsers.filter((user) => !user.googleLinked).slice(0,50).map((user) => user.email);
                    setSelectedUserEmails(selectedUserEmails.length === selectable.length && selectable.every((email) => selectedUserEmails.includes(email)) ? [] : selectable);
                  }}>表示中を全選択</button>
                </div>
                <div className="user-list">
                  {pagedUsers.length ? (
                    pagedUsers.map((user) => (
                      <div className="user-row" key={user.email}>
                        <div>
                          <input className="user-select-checkbox" type="checkbox" aria-label={`${user.displayName}を選択`} disabled={Boolean(user.googleLinked)} checked={selectedUserEmails.includes(user.email)} onChange={(event) => setSelectedUserEmails((current) => event.target.checked ? [...current,user.email].slice(0,50) : current.filter((email) => email !== user.email))} />
                          {user.avatarUrl ? (
                            <img
                              className="admin-user-avatar"
                              src={user.avatarUrl}
                              alt=""
                            />
                          ) : null}
                          <span>
                            <strong>{user.displayName}</strong>
                            <small>{user.email}</small>
                            <em>
                              {user.cardCount}カード · {user.friendCount}フレンド · {user.packOpeningCount}開封 · {user.tradeCount}トレード
                            </em>
                            <em className={user.googleLinked ? "google-linked" : "google-unlinked"}>{user.googleLinked ? "Google 連携済み" : "Google 未連携"}</em>
                            <em>コイン {user.points} · 最終利用 {user.lastSeenAt ? new Date(user.lastSeenAt).toLocaleDateString("ja-JP",{ timeZone:"Asia/Tokyo" }) : "記録なし"}</em>
                            {isCleanupCandidate(user) ? <b className="cleanup-candidate">整理候補</b> : null}
                          </span>
                        </div>
                        <div>
                          <span className={`user-status status-${user.status}`}>
                            {user.status === "approved"
                              ? "利用中"
                              : user.status === "suspended"
                                ? "停止中"
                                : "承認待ち"}
                          </span>
                          <Button
                            variant="outline"
                            onClick={() => setManagedUser(user)}
                          >
                            管理
                          </Button>
                        </div>
                      </div>
                    ))
                  ) : (
                    <p className="mini-empty">
                      {playerUsers.length
                        ? "条件に合う参加者はいません"
                        : "参加申請はまだありません"}
                    </p>
                  )}
                </div>
                {selectedUserEmails.length ? (
                  <div className="user-selection-bar"><strong>{selectedUserEmails.length}件選択中</strong><Button onClick={() => void previewUserPurge()}>削除内容を確認</Button></div>
                ) : null}
                {filteredUsers.length > USERS_PER_PAGE ? (
                  <div className="admin-pagination">
                    <Button
                      variant="outline"
                      disabled={currentUserPage === 1}
                      onClick={() => setUserPage(currentUserPage - 1)}
                    >
                      前へ
                    </Button>
                    <span>
                      {currentUserPage} / {userPageCount}
                    </span>
                    <Button
                      variant="outline"
                      disabled={currentUserPage === userPageCount}
                      onClick={() => setUserPage(currentUserPage + 1)}
                    >
                      次へ
                    </Button>
                  </div>
                ) : null}
              </section>
            ) : null}
            {adminView === "packs" ? (
              <section className="admin-compact-panel">
                <div className="admin-compact-title">
                  <div>
                    <h3>パック管理</h3>
                    <p>下書き・予約・公開・カード追加</p>
                  </div>
                  <Button variant="outline" onClick={seedInitialPack}>
                    既存カード登録
                  </Button>
                </div>
                <div className="admin-pack-controls">
                  <div className="admin-pack-filters">
                    {(
                      [
                        "ALL",
                        "draft",
                        "scheduled",
                        "published",
                        "archived",
                      ] as const
                    ).map((status) => (
                      <button
                        type="button"
                        className={
                          adminPackFilter === status ? "is-active" : ""
                        }
                        key={status}
                        onClick={() => {
                          setAdminPackFilter(status);
                          setAdminPackPage(1);
                        }}
                      >
                        {status === "ALL"
                          ? "すべて"
                          : status === "draft"
                            ? "下書き"
                            : status === "scheduled"
                              ? "予約"
                              : status === "published"
                                ? "公開中"
                                : "終了"}
                        <span>
                          {status === "ALL"
                            ? dashboard.packs.length
                            : dashboard.packs.filter(
                                (pack) => pack.status === status,
                              ).length}
                        </span>
                      </button>
                    ))}
                  </div>
                  <div className="admin-list-toolbar pack-search">
                    <Input
                      value={adminPackSearch}
                      onChange={(event) => {
                        setAdminPackSearch(event.target.value);
                        setAdminPackPage(1);
                      }}
                      placeholder="パックを検索"
                      aria-label="パックを検索"
                    />
                    <span>{filteredAdminPacks.length}件</span>
                  </div>
                </div>
                <div className="admin-pack-list">
                  {visibleAdminPacks.length ? (
                    visibleAdminPacks.map((pack) => (
                      <AdminPack
                        key={pack.id}
                        pack={pack}
                        catalog={cardCatalog}
                        publishedCount={publishedPacks.length}
                        onChanged={() => void load()}
                        onNotice={setNotice}
                      />
                    ))
                  ) : (
                    <div className="network-empty">
                      <strong>該当するパックはありません</strong>
                      <p>新しいパックを作成してください。</p>
                    </div>
                  )}
                </div>
                {filteredAdminPacks.length > PACKS_PER_PAGE ? (
                  <div className="admin-pagination pack-pagination">
                    <Button
                      variant="outline"
                      disabled={currentAdminPackPage === 1}
                      onClick={() => setAdminPackPage(currentAdminPackPage - 1)}
                    >
                      前へ
                    </Button>
                    <span>
                      {currentAdminPackPage} / {adminPackPageCount}
                    </span>
                    <Button
                      variant="outline"
                      disabled={currentAdminPackPage === adminPackPageCount}
                      onClick={() => setAdminPackPage(currentAdminPackPage + 1)}
                    >
                      次へ
                    </Button>
                  </div>
                ) : null}
              </section>
            ) : null}
            {adminView === "cards" ? (
              <AdminCardLibrary
                cards={cardCatalog}
                onChanged={() => void load()}
                onNotice={setNotice}
              />
            ) : null}
            {adminView === "coins" ? (
              <CoinGrant users={playerUsers} refresh={refreshDashboard} />
            ) : null}
          </TabsContent>
        ) : null}
      </Tabs>
      {notice ? (
        <button className="toast" onClick={() => setNotice("")} type="button">
          {notice}
        </button>
      ) : null}
      {claim ? <PackOpeningExperience pack={claim} onClose={() => setClaim(null)} onClaimed={(card) => { setNotice(card ? `${card.name}を獲得しました` : "カードを獲得しました");void load(); }} onViewCollection={() => { setClaim(null);router.push("/collection"); }} /> : null}
      <AlertDialog open={Boolean(purgePreview)} onOpenChange={(open) => { if (!open && !purgingUsers) { setPurgePreview(null);setPurgeConfirmation(""); } }}>
        <AlertDialogContent className="user-purge-dialog">
          <AlertDialogHeader>
            <p className="section-kicker">ADMIN ACCOUNT CLEANUP</p>
            <AlertDialogTitle>アカウントを完全削除</AlertDialogTitle>
            <AlertDialogDescription>アカウントと関連データは完全に削除されます。この操作は元に戻せません。</AlertDialogDescription>
          </AlertDialogHeader>
          {purgePreview ? <div className="purge-summary">
            <span>対象アカウント<strong>{purgePreview.userCount}</strong></span>
            <span>Google連携<strong>{purgePreview.googleLinkedCount}</strong></span>
            <span>所持カード<strong>{purgePreview.cardCopies}</strong></span>
            <span>パック開封履歴<strong>{purgePreview.packOpenings}</strong></span>
            <span>フレンド関係<strong>{purgePreview.friendRelations}</strong></span>
            <span>トレード<strong>{purgePreview.trades}</strong></span>
            <span>所持コイン<strong>{purgePreview.pointsTotal}</strong></span>
          </div> : null}
          {purgePreview ? <div className="purge-confirmation"><label htmlFor="purge-confirmation">確認のため <strong>{`DELETE ${purgePreview.userCount} ACCOUNTS`}</strong> と入力</label><Input id="purge-confirmation" value={purgeConfirmation} onChange={(event) => setPurgeConfirmation(event.target.value)} autoComplete="off" /></div> : null}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={purgingUsers}>キャンセル</AlertDialogCancel>
            <AlertDialogAction className="purge-users-button" disabled={!purgePreview || purgeConfirmation !== `DELETE ${purgePreview.userCount} ACCOUNTS` || purgePreview.googleLinkedCount > 0 || purgingUsers} onClick={(event) => { event.preventDefault();void purgeSelectedUsers(); }}>{purgingUsers ? "削除中..." : "完全削除する"}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      {selectedCard ? <CollectionCardViewer card={selectedCard} cards={selectedCardList} onChange={setSelectedCard} onClose={() => { setSelectedCard(null);setSelectedCardScope([]); }} /> : null}
      <Dialog open={packDialogOpen} onOpenChange={setPackDialogOpen}>
        <DialogContent className="pack-create-dialog">
          <DialogHeader>
            <p className="section-kicker">CREATE NEW RELEASE</p>
            <DialogTitle>新しいリリースを作成</DialogTitle>
            <DialogDescription>
              下書きとして作成し、カードを追加した後で公開します。
            </DialogDescription>
          </DialogHeader>
          <div className="pack-create-form">
            <div>
              <label htmlFor="pack-name">リリース名</label>
              <Input
                id="pack-name"
                value={packName}
                onChange={(event) => setPackName(event.target.value)}
                placeholder="例：FIRST EDITION"
              />
            </div>
            <div>
              <label htmlFor="pack-description">説明</label>
              <Textarea
                id="pack-description"
                rows={3}
                value={packDescription}
                onChange={(event) => setPackDescription(event.target.value)}
                placeholder="収録テーマや説明を入力"
              />
            </div>
            <Button
              onClick={createPack}
              disabled={creatingPack || !packName.trim()}
            >
              {creatingPack ? "作成中…" : "下書きを作成"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
      <Dialog
        open={Boolean(managedUser)}
        onOpenChange={(open) => {
          if (!open) setManagedUser(null);
        }}
      >
        <DialogContent className="user-manage-dialog">
          {managedUser ? (
            <>
              <DialogHeader>
                <p className="section-kicker">PLAYER MANAGEMENT</p>
                <DialogTitle>{managedUser.displayName}</DialogTitle>
                <DialogDescription>
                  {managedUser.email} · {managedUser.friendCount}フレンド ·{" "}
                  {managedUser.tradeCount}トレード
                </DialogDescription>
              </DialogHeader>
              <div className="user-manage-actions">
                {managedUser.status !== "approved" ? (
                  <Button
                    onClick={() =>
                      void updateUser(managedUser.email, "approved")
                    }
                  >
                    利用を承認・再開
                  </Button>
                ) : null}
                {managedUser.status === "approved" ? (
                  <Button
                    variant="outline"
                    className="suspend-user-button"
                    onClick={() =>
                      void updateUser(managedUser.email, "suspended")
                    }
                  >
                    アカウントを停止
                  </Button>
                ) : null}
                <Button
                  variant="outline"
                  onClick={() => void resetUserProfile(managedUser.email)}
                >
                  名前・画像を初期化
                </Button>
              </div>
            </>
          ) : null}
        </DialogContent>
      </Dialog>
    </main>
  );
}
