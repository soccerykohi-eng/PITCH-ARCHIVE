"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type Log = { id:string;actorEmail:string;action:string;targetType:string;targetId:string;detail:string;createdAt:number };

export default function AdminOperations() {
  const [logs,setLogs]=useState<Log[]>([]);
  const [logSearch,setLogSearch]=useState("");
  const current = useRef<AbortController | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const load = useCallback(async (query = "") => {
    current.current?.abort();
    const controller = new AbortController();
    current.current = controller;
    setState("loading");
    try {
      const response = await fetch(`/api/admin/logs?q=${encodeURIComponent(query.trim())}`, {
        cache: "no-store", signal: controller.signal,
      });
      if (!response.ok) throw new Error();
      const result = await response.json();
      if (!Array.isArray(result.logs)) throw new Error();
      if (controller.signal.aborted) return;
      setLogs(result.logs);
      setState("ready");
    } catch {
      if (!controller.signal.aborted) setState("error");
    }
  }, []);
  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => { window.clearTimeout(timer); current.current?.abort(); };
  }, [load]);

  return <section className="admin-operations">
    <p className="sr-only">操作履歴を確認します。</p>
    <div className="operations-page">
      <form className="log-search" onSubmit={event => { event.preventDefault(); void load(logSearch); }}>
        <Input aria-label="操作履歴を検索" value={logSearch} onChange={event => setLogSearch(event.target.value)} placeholder="操作・対象・メールで検索" />
        <Button type="submit" variant="outline">検索</Button>
      </form>
      <div className="audit-list" aria-live="polite">
        {state === "loading" ? <p className="ops-empty">履歴を読み込み中…</p>
          : state === "error" ? <div className="ops-empty">履歴を取得できませんでした。<Button onClick={() => void load(logSearch)}>再試行</Button></div>
          : logs.length ? logs.map(log => (
            <article key={log.id}>
              <time>{new Date(log.createdAt).toLocaleString("ja-JP")}</time>
              <strong>{log.action}</strong>
              <span>{log.detail || `${log.targetType}: ${log.targetId}`}</span>
              <small>{log.actorEmail}</small>
            </article>
          )) : <p className="ops-empty">該当する操作履歴はありません</p>}
      </div>
    </div>
  </section>;
}
