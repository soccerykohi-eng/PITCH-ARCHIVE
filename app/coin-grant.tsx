"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { DashboardUser } from "./dashboard-types";

type Grant = { id: string; emails: string[]; amount: number };

export default function CoinGrant({ users, refresh }: {
  users: DashboardUser[];
  refresh: () => Promise<unknown>;
}) {
  const players = users.filter(user => user.role === "player" && user.status === "approved");
  const [all, setAll] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [query, setQuery] = useState("");
  const [value, setValue] = useState("");
  const [grant, setGrant] = useState<Grant | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const emails = players.filter(p => all || selected.includes(p.email)).map(p => p.email);
  const amount = Number(value);
  const valid = emails.length > 0 && Number.isInteger(amount) && amount >= 1 && amount <= 100000;

  async function send() {
    if (!grant || busy) return;
    setBusy(true);
    setMessage("");
    try {
      const res = await fetch("/api/admin/coins", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(grant),
      });
      const result = await res.json();
      if (!res.ok) {
        setMessage(result.error ?? "配布結果を確認できません。同じ内容で再試行してください。");
        return;
      }
      setGrant(null);
      setSelected([]);
      setAll(false);
      setValue("");
      setQuery("");
      setMessage(`${result.count}人に各${result.amount.toLocaleString("ja-JP")}コイン配布しました。`);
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
          <strong>{grant.emails.length}人 × {grant.amount.toLocaleString("ja-JP")}コイン</strong>
          <div style={{ maxHeight: 160, overflow: "auto", overflowWrap: "anywhere" }}>
            {grant.emails.map(email => <div key={email}>{players.find(p => p.email === email)?.displayName}（{email}）</div>)}
          </div>
          <p>合計 {(grant.emails.length * grant.amount).toLocaleString("ja-JP")} コインを即時加算します。取り消しはできません。</p>
          <Button type="button" disabled={busy} onClick={send}>{busy ? "配布中…" : message ? "同じ配布IDで再試行" : "配布を確定"}</Button>
          <Button type="button" variant="outline" disabled={busy} onClick={() => { setGrant(null); setMessage(""); }}>戻る</Button>
        </> : <>
          <label><input type="checkbox" checked={all} onChange={e => setAll(e.target.checked)} /> 承認済みの全員（{players.length}人）</label>
          {!all && <>
            <Input aria-label="配布先を検索" placeholder="配布先を名前・メールで検索" value={query} onChange={e => setQuery(e.target.value)} />
            <div style={{ maxHeight: 200, overflow: "auto" }}>
              {players.filter(p => (p.displayName + " " + p.email).toLowerCase().includes(query.trim().toLowerCase())).map(p =>
                <label key={p.email} style={{ display: "block", paddingBlock: 8, overflowWrap: "anywhere" }}>
                  <input type="checkbox" checked={selected.includes(p.email)} onChange={e => setSelected(e.target.checked ? [...selected, p.email] : selected.filter(email => email !== p.email))} />
                  {" "}{p.displayName} <small>{p.email}</small>
                </label>)}
            </div>
          </>}
          <label>1人あたりのコイン数（1〜100,000）
            <Input type="text" inputMode="numeric" value={value} onChange={e => { if (/^\d{0,6}$/.test(e.target.value)) setValue(e.target.value); }} />
          </label>
          <Button type="button" disabled={!valid || busy} onClick={() => {
            setMessage("");
            setGrant({ id: crypto.randomUUID(), emails, amount });
          }}>{emails.length}人への配布内容を確認</Button>
        </>}
        <div role="status">{message}</div>
      </div>
    </details>
  );
}
