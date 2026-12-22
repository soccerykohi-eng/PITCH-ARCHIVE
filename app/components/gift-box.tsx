"use client";
import { Gift, X } from "lucide-react";
import { useRef, useState } from "react";
import { useAppData } from "./app/app-data-provider";

export default function GiftBox({ showLabel = false }: { showLabel?: boolean }) {
  const { dashboard, refreshDashboard, refreshing } = useAppData();
  const gifts = dashboard.gifts ?? [];
  const pending = gifts.filter((g) => !g.claimed);
  const [history, setHistory] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const box = useRef<HTMLDialogElement>(null);
  async function claim(ids: string[]) {
    setBusy(true);
    setNote("");
    try {
      const res = await fetch("/api/gifts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids }),
      });
      if (!res.ok) throw Error();
      const { total } = (await res.json()) as { total: number };
      setNote(
        total
          ? `${total.toLocaleString()}コインを受け取りました`
          : "すでに受け取り済みです",
      );
      await refreshDashboard();
    } catch {
      setNote("結果を確認できません。もう一度お試しください。");
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <button
        aria-label={`プレゼントボックス 未受取${pending.length}件`}
        onClick={() => {
          setNote("");
          setHistory(false);
          box.current?.showModal();
          void refreshDashboard();
        }}
      >
        <Gift size={19} />
        {showLabel && "プレゼント"}
        {pending.length ? (showLabel ? <b>{pending.length}</b> : pending.length) : null}
      </button>
      <dialog ref={box} className="pa-box" aria-label="プレゼントボックス">
        <div className="pa-line">
          <h2>プレゼントボックス</h2>
          <button aria-label="閉じる" onClick={() => box.current?.close()}>
            <X size={17} />
          </button>
        </div>
        <div className="pa-actions">
          <button aria-pressed={!history} onClick={() => setHistory(false)}>
            未受取 {pending.length}
          </button>
          <button aria-pressed={history} onClick={() => setHistory(true)}>
            受取履歴
          </button>
        </div>
        {note && <p role="status">{note}</p>}
        {!history && pending.length > 1 && (
          <button
            disabled={busy || refreshing}
            onClick={() => claim(pending.map((g) => g.id))}
          >
            すべて受け取る
          </button>
        )}
        {gifts
          .filter((g) => Boolean(g.claimed) === history)
          .map((g) => (
            <article className="pa-panel" key={g.id}>
              <b>＋{g.amount.toLocaleString()} COINS</b>
              <p>{g.message || "運営からのプレゼント"}</p>
              {g.claimed ? (
                <p>{new Date(g.claimed).toLocaleString("ja-JP")} 受取済み</p>
              ) : (
                <button
                  disabled={busy || refreshing}
                  onClick={() => claim([g.id])}
                >
                  受け取る
                </button>
              )}
            </article>
          ))}
        {(history ? gifts.length === pending.length : !pending.length) && (
          <p>
            {history
              ? "受取履歴はありません"
              : "未受取のプレゼントはありません"}
          </p>
        )}
      </dialog>
    </>
  );
}
