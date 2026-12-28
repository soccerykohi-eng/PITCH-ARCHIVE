"use client";

import {useEffect, useState} from "react";

type Usage = {read:number;written:number;checked:number};
type Info = {ready:boolean;usage:Usage|"unconfigured"|"error"};

export default function D1Panel() {
  const [info,setInfo]=useState<Info>();
  const [busy,setBusy]=useState(true);
  const [failed,setFailed]=useState(false);
  const [attempt,retry]=useState(0);
  useEffect(()=>{
    const controller=new AbortController();
    async function load(){
      try {
        const res=await fetch("/api/admin/d1",{cache:"no-store",signal:controller.signal});
        if (!res.ok) throw Error();
        const data=await res.json();
        if (!controller.signal.aborted) {setInfo(data);setFailed(false);}
      } catch { if (!controller.signal.aborted) setFailed(true); }
      finally { if (!controller.signal.aborted) setBusy(false); }
    }
    void load();
    return ()=>controller.abort();
  },[attempt]);
  async function install(){
    if (!confirm("D1に検索用インデックス4件を作成します。作成時に書き込み枠を使用します。続けますか？")) return;
    setBusy(true);
    try {
      const res=await fetch("/api/admin/d1",{method:"POST",headers:{"X-Install-Indexes":"0023"}});
      if (!res.ok) throw Error();
      retry(n=>n+1);
    } catch {setFailed(true);setBusy(false);}
  }
  const usage=info?.usage;
  return <section className="admin-compact-panel d1-panel">
    <h3>D1 使用状況 <button disabled={busy} onClick={()=>{setBusy(true);retry(n=>n+1);}}>{busy?"確認中…":"更新"}</button></h3>
    {failed && <p role="alert">処理に失敗しました。更新して再確認してください。</p>}
    {usage==="unconfigured" && <p>日次集計は未設定です。Cloudflareの分析API連携が必要です。</p>}
    {usage==="error" && <p role="alert">集計を取得できません。分析APIの設定をご確認ください。</p>}
    {typeof usage==="object" && <>
      <p>アカウント全体 · 無料枠の目安 · 日本時間9時リセット</p>
      {([["読み取り",usage.read,5000000],["書き込み",usage.written,100000]] as const).map(([label,value,max])=>
        <div key={label} data-warn={value>=max*.8}>
          {label}　{value.toLocaleString("ja-JP")} 行（{(100*value/max).toFixed(1)}%）
          <progress aria-label={label} value={value} max={max}/>
        </div>)}
      {(usage.read>=4000000 || usage.written>=80000) && <p role="alert">無料枠の80%以上を使用しています。</p>}
      <p>取得 {new Date(usage.checked).toLocaleString("ja-JP")} · 最大5分間再利用</p>
    </>}
    {info && (info.ready ? <p>検索インデックス適用済み</p> :
      <button disabled={busy} onClick={install}>検索インデックスを適用</button>)}
  </section>;
}
