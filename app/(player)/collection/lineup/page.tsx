"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowLeftRight, Check, Plus, X } from "lucide-react";
import { useRouter } from "next/navigation";
import NativeBackButton from "../../../components/native-back-button";
import ArchiveImage from "../../../components/archive-image";
import { useAppData } from "../../../components/app/app-data-provider";
import { formations, place, reshape, validLineup, type Formation, type Lineup } from "../../../lineup";
import "./lineup.css";

export default function LineupPage() {
  const {dashboard, recentDashboard, refreshDashboard} = useAppData();
  const router = useRouter();
  const [team, setTeam] = useState<Lineup>();
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [retry, setRetry] = useState(0);
  const [conflict, setConflict] = useState(false);
  const [index, select] = useState(0);
  const [query, search] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const res = await fetch("/api/lineup", {cache:"no-store", signal:controller.signal});
        const data = await res.json();
        if (!res.ok || !validLineup(data) || controller.signal.aborted) throw Error();
        const cached = retry ? null : recentDashboard();
        const ownsAll = (cards:{id:string}[]) => {
          const owned = new Set(cards.map(card => card.id));
          return data.slots.every(id => !id || owned.has(id));
        };
        if (!cached || !ownsAll(cached.collection)) {
          const latest = await refreshDashboard();
          if (!latest || !ownsAll(latest.collection)) throw Error();
        }
        if (!controller.signal.aborted) setTeam(data);
      } catch {
        if (!controller.signal.aborted) setMessage("編成を読み込めませんでした");
      }
    }
    void load();
    return () => controller.abort();
  }, [retry, recentDashboard, refreshDashboard]);

  function back() {
    if (!dirty || window.confirm("保存していない変更を破棄しますか？")) router.push("/collection");
  }
  const header = <header><NativeBackButton onClick={back} disabled={saving}/><h1>ベストイレブン</h1></header>;
  if (!team) return <main className="xi">{header}<p role="status">{message || "読み込み中…"}</p>
    {message && <button onClick={() => {setMessage(""); setRetry(retry+1);}}>再試行</button>}</main>;

  const cards = dashboard.collection.filter(c => (c.quantity ?? 1)>0);
  const byId = new Map(cards.map(c => [c.id,c]));
  const slots = team.slots.map(id => id && byId.has(id) ? id : null);
  const rows = formations[team.formation];
  const roles = rows.flat();
  const candidates = cards.filter(c => [c.name,c.team,c.position,c.series].some(s =>
    (s ?? "").toLowerCase().includes(query.trim().toLowerCase())));
  const current = slots[index];
  function edit(next: Lineup) {
    setTeam(next);
    setDirty(true);
    if (!conflict) setMessage("");
  }
  async function save() {
    if (saving || !team) return;
    setSaving(true);
    setMessage("");
    try {
      const res = await fetch("/api/lineup", {
        method:"PUT", headers:{"Content-Type":"application/json"},
        body:JSON.stringify({...team, slots}),
      });
      const result = await res.json();
      if (res.status === 409) {
        setConflict(true);
        setMessage(result.error);
        return;
      }
      if (!res.ok || !result.revision) throw Error();
      setTeam({...team, slots, revision:result.revision});
      setDirty(false);
      setMessage("編成を保存しました");
    } catch {
      setMessage("保存を確認できませんでした。再試行してください");
    } finally { setSaving(false); }
  }
  function choose(id:string|null) {
    if (!team) return;
    edit({...team, slots:place(slots,index,id)});
    dialog.current?.close();
  }
  return <main className="xi">
    {header}
    <div className="xi-bar">
      <div aria-label="フォーメーション" role="group">
        {(Object.keys(formations) as Formation[]).map(f =>
          <button key={f} disabled={saving} aria-pressed={team.formation===f}
            onClick={() => edit(reshape({...team, slots},f))}>{f}</button>)}
      </div>
      <strong>{slots.filter(Boolean).length} <small>/ 11</small></strong>
    </div>
    <section className="xi-field" aria-label="先発メンバー">
      <div className="xi-lines" aria-hidden="true"><i/><i/></div>
      {rows.map((row,r) => <div className="xi-row" key={r}>
        {row.map((role,col) => {
          const i = rows.slice(0,r).flat().length+col;
          const card = byId.get(slots[i] ?? "");
          return <button key={i} disabled={saving} aria-label={role+" "+(card?.name ?? "選手を追加")}
            onClick={() => {select(i);search("");
              dialog.current?.showModal();
              dialog.current?.querySelector(".xi-options")?.scrollTo(0,0);}}>
            {card ? <ArchiveImage src={card.previewUrl || card.imageUrl} alt=""/> : <span><Plus/></span>}
            <b>{role}</b>
          </button>;
        })}
      </div>)}
    </section>
    <button className="xi-save" disabled={saving || !dirty || conflict} onClick={save}>
      <Check size={18}/>{saving ? "保存中…" : "編成を保存"}
    </button>
    <p role="status">{message || (dirty ? "未保存の変更があります" : "枠をタップして選手を選択")}</p>
    {conflict && <button onClick={() => {
      if (!window.confirm("編集中の変更を破棄して最新の編成を読み込みますか？")) return;
      setTeam(undefined); setMessage(""); setDirty(false); setConflict(false);
      setRetry(retry+1);
    }}>最新の編成を読み込む</button>}
    <dialog ref={dialog} className="xi-picker" aria-label="選手を選択">
      <header><h2>{roles[index]} · 選手を選択</h2>
        <button aria-label="閉じる" onClick={() => dialog.current?.close()}><X/></button>
      </header>
      <input type="search" placeholder="選手名・クラブ・ポジションで検索" aria-label="所持カードを検索"
        value={query} onChange={e => search(e.target.value)}/>
      {current && <button className="xi-remove" onClick={() => choose(null)}>この枠から外す</button>}
      <div className="xi-options">
        {candidates.map(card => {
          const from = slots.indexOf(card.id);
          return <button key={card.id} aria-pressed={current===card.id} onClick={() => choose(card.id)}>
            <ArchiveImage src={card.previewUrl || card.imageUrl} alt="" loading="lazy"/>
            <b>{card.name}</b>
            <small>{from===index ? "選択中" : from>=0 ?
              <><ArrowLeftRight size={12}/>{roles[from]}{current ? "と交換" : "から移動"}</> : card.position}</small>
          </button>;
        })}
      </div>
      {!candidates.length && <p>{cards.length ? "該当する選手がいません" : "所持カードがありません"}</p>}
    </dialog>
  </main>;
}
