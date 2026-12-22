"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { DashboardUser } from "./dashboard-types";

type Grant = { id: string; amount: number; emails?: string[]; target?: "self"; gift?:boolean; message?:string };

export default function CoinGrant({ users, refresh }: {
  users: DashboardUser[];
  refresh: () => Promise<unknown>;
}) {
  const players = users.filter(user => user.role === "player" && user.status === "approved");
  const [mode, setMode] = useState<"individual" | "all" | "self">("individual");
  const self = mode === "self";
  const [gift,setGift]=useState(false);
  const [note,setNote]=useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [query, setQuery] = useState("");
  const [value, setValue] = useState("");
  const [grant, setGrant] = useState<Grant | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const emails = players.filter(p => mode === "all" || selected.includes(p.email)).map(p => p.email);
  const amount = Number(value);
  const valid = (self || emails.length > 0) && Number.isInteger(amount) && amount >= 1 && amount <= 100000;

  async function send() {
    if (!grant || busy) return;
    setBusy(true);
    setMessage("");
    try {
      const res = await fetch("/api/admin/coins", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(grant),
      });
      const result = await res.json() as {error?:string;count:number;amount:number};
      if (!res.ok) {
        setMessage(result.error ?? "配布結果を確認できません。同じ内容で再試行してください。");
        return;
      }
      setGift(false);setNote("");
      setGrant(null);
      setSelected([]);
      setMode("individual");
      setValue("");
      setQuery("");
      setMessage(grant.gift ? `${result.count}人のボックスに送りました。` : grant.target === "self"
        ? `自分に${result.amount.toLocaleString("ja-JP")}コイン追加しました。`
        : `${result.count}人に各${result.amount.toLocaleString("ja-JP")}コイン配布しました。`);
      try { await refresh(); }
      catch { setMessage("配布済みです。残高を更新するには再読み込みしてください。"); }
    } catch {
      setMessage("配布結果を確認できません。配布IDを変えずに再試行できます。");
    } finally { setBusy(false); }
  }

  return (
    <details style={{ marginBlock: 16 }}>
      <summary style={{ cursor: "pointer", fontWeight: 700 }}>コイン配布</summary>
      <div style={{ display: "grid", gap: 12, paddingBlock: 12, minWidth: 0 }}>
        {grant ? <>
          {grant.emails ? <>
            {grant.gift&&<p>メッセージ　{grant.message||"なし"}</p>}
            <strong>{grant.emails.length}人 × {grant.amount.toLocaleString("ja-JP")}コイン</strong>
            <div style={{ maxHeight: 160, overflow: "auto", overflowWrap: "anywhere" }}>
              {grant.emails.map(email => <div key={email}>{players.find(p => p.email === email)?.displayName}（{email}）</div>)}
            </div>
            <p>合計 {(grant.emails.length * grant.amount).toLocaleString("ja-JP")} コインを{grant.gift?"プレゼントボックスに送ります。":"即時加算します。"}取り消しはできません。</p>
          </> : <>
            <strong>自分に追加 · {grant.amount.toLocaleString("ja-JP")}コイン</strong>
            <p>ログイン中の運営アカウントだけに即時加算します。取り消しはできません。</p>
          </>}
          <Button type="button" disabled={busy} onClick={send}>{busy ? "配布中…" : message ? "同じ配布IDで再試行" : grant.target === "self" ? "追加を確定" : "配布を確定"}</Button>
          <Button type="button" variant="outline" disabled={busy} onClick={() => { setGrant(null); setMessage(""); }}>戻る</Button>
        </> : <>
          <div role="group" aria-label="配布先" style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            {(["individual", "all", "self"] as const).map(key => (
              <Button key={key} type="button" aria-pressed={mode === key}
                variant={mode === key ? "default" : "outline"}
                disabled={busy} onClick={() => { setMode(key); setMessage(""); }}>
                {key === "self" ? "自分に追加" : key === "all" ? "全員に配布" : "個別に配布"}
              </Button>
            ))}
          </div>
          {self && <p>ログイン中の運営アカウントだけが対象です。</p>}
          {mode === "all" && <p>承認済みプレイヤー全員（{players.length}人）が対象です。</p>}
          {mode === "individual" && <>
            <Input aria-label="配布先を検索" placeholder="配布先を名前・メールで検索" value={query} onChange={e => setQuery(e.target.value)} />
            <div style={{ maxHeight: 200, overflow: "auto" }}>
              {players.filter(p => (p.displayName + " " + p.email).toLowerCase().includes(query.trim().toLowerCase())).map(p =>
                <label key={p.email} style={{ display: "block", paddingBlock: 8, overflowWrap: "anywhere" }}>
                  <input type="checkbox" checked={selected.includes(p.email)} onChange={e => setSelected(e.target.checked ? [...selected, p.email] : selected.filter(email => email !== p.email))} />
                  {" "}{p.displayName} <small>{p.email}</small>
                </label>)}
            </div>
          </>}
          {!self&&<>
            <label><input type="checkbox" checked={gift} onChange={e=>setGift(e.target.checked)}/> プレゼントボックスに送る</label>
            {gift&&<Input aria-label="運営メッセージ" placeholder="メッセージ（任意・120文字まで）" maxLength={120} value={note} onChange={e=>setNote(e.target.value)}/>}
          </>}
          <label>{self ? "追加するコイン数" : "1人あたりのコイン数"}（1〜100,000）
            <Input type="text" inputMode="numeric" value={value} onChange={e => { if (/^\d{0,6}$/.test(e.target.value)) setValue(e.target.value); }} />
          </label>
          <Button type="button" disabled={!valid || busy} onClick={() => {
            setMessage("");
            const id = crypto.randomUUID();
            setGrant(self ? { id, amount, target: "self" } : { id, amount, emails, gift, message:gift?note.trim():"" });
          }}>{self ? "追加内容を確認" : `${emails.length}人への配布内容を確認`}</Button>
        </>}
        <div role="status">{message}</div>
      </div>
    </details>
  );
}
