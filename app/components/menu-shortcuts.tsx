"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowLeftRight, Copy, UserRoundPlus } from "lucide-react";
import { useAppData } from "./app/app-data-provider";
import GiftBox from "./gift-box";

export function FriendCode({ notify }: { notify: (text: string) => void }) {
  const [code, setCode] = useState("");
  const [failed, setFailed] = useState(false);
  const [attempt, retry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/social?view=id", { signal: controller.signal, cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) throw Error();
        const { ownFriendId } = await res.json() as { ownFriendId: string };
        if (!controller.signal.aborted) setCode(ownFriendId);
      })
      .catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [attempt]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      notify("フレンドIDをコピーしました");
    } catch {
      notify("IDを長押ししてコピーしてください");
    }
  }

  return (
    <div className="member-code">
      <span>フレンドID</span>
      {failed ? <button onClick={() => { setFailed(false); retry(n => n + 1); }}>再読み込み</button> : <>
        <strong>{code || "読み込み中…"}</strong>
        <button disabled={!code} aria-label="フレンドIDをコピー" onClick={copy}><Copy size={16} /></button>
      </>}
    </div>
  );
}

export function MenuShortcuts() {
  const { dashboard } = useAppData();
  return (
    <nav className="menu-shortcuts" aria-label="ショートカット">
      <Link prefetch={false} href="/friends/requests">
        <UserRoundPlus aria-hidden="true"/>フレンド申請
        {!!dashboard.requests && <b>{dashboard.requests}</b>}
      </Link>
      <Link prefetch={false} href="/friends/trades">
        <ArrowLeftRight aria-hidden="true"/>トレード
        {!!dashboard.trades && <b>{dashboard.trades}</b>}
      </Link>
      <GiftBox showLabel />
    </nav>
  );
}
