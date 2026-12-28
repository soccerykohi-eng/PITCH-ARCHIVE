"use client";
import Link from "next/link";

import { useEffect, useRef, useState } from "react";
import { LINE_SHARE_URL } from "./line-browser";

const messages:Record<string,string>={
  cancelled:"Googleログインをキャンセルしました",
  invalid:"認証情報を確認できませんでした",
  failed:"Googleログインに失敗しました。「Googleで続ける」からやり直してください。",
  unavailable:"ログイン処理を完了できませんでした。少し待ってから「Googleで続ける」を押してください。",
  "link-conflict":"このGoogleアカウントは別のPITCH ARCHIVEアカウントに連携されています",
  expired:"認証の有効時間が切れました。Googleで続けるからやり直してください。",
  registered:"登録済みのGoogleアカウントでログインしてください。",
};

export default function AccountGateway({ google,inLine=false,diagnostic }:{ google:string;inLine?:boolean;diagnostic?:string }) {
  const [dismissed,setDismissed]=useState(false);
  const showCreate=google === "new" && !dismissed;
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState(diagnostic === "L07"
    ? "データベースの利用上限に達しています。日次上限の場合は日本時間の午前9時以降にお試しください。"
    : messages[google] ?? "");
  const submitting=useRef(false);

  async function createAccount() {
    if (submitting.current || inLine || !showCreate) return;
    submitting.current=true;
    setBusy(true);setMessage("");
    try {
      const response=await fetch("/api/auth/google/create",{ method:"POST",cache:"no-store" });
      const result=await response.json();
      if (!response.ok) {
        if (response.status === 400 || response.status === 409) setDismissed(true);
        throw new Error(result.error ?? "アカウントを作成できませんでした");
      }
      // If the browser lost the session cookie, show login recovery instead of
      // another create button. The same Google identity keeps its existing data.
      setDismissed(true);
      window.location.replace("/home");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "アカウントを作成できませんでした");
      submitting.current=false;
      setBusy(false);
    }
  }

  return <main className="account-gateway"><section>
    <p className="section-kicker">PITCH ARCHIVE</p>
    <h1>カードコレクションへ<br />ようこそ</h1>
    {inLine ? <>
      <p className="gateway-new-copy">LINEから開いています。GoogleログインはSafariやChromeで行ってください。</p>
      <a className="google-login-button" href={LINE_SHARE_URL}>外部ブラウザで開く</a>
      <small>開けない場合は、LINEのメニューから<br />「ブラウザで開く」を選択してください。</small>
      <small>以前と同じGoogleアカウントでデータを引き継げます。</small>
    </> : showCreate ? <>
      <p className="gateway-new-copy">このGoogleアカウントにはPITCH ARCHIVEアカウントがありません。</p>
      <button type="button" disabled={busy} onClick={() => void createAccount()}>{busy ? "作成中…" : "このGoogleアカウントで新しく始める"}</button>
      <Link className="gateway-back" href="/" prefetch={false}>戻る</Link>
    </> : <>
      <a className="google-login-button" href="/api/auth/google/start?mode=login"><b aria-hidden="true">G</b>Googleで続ける</a>
      <small>Googleアカウントで<br />ログイン・アカウント復元できます</small>
    </>}
    {message && !inLine ? <p role="status">{message}{diagnostic && <>（エラー {diagnostic}）</>}</p> : null}
  </section></main>;
}

// Keep a usable link even if client-side navigation fails to start.
export function OpenHome() {
  useEffect(() => { window.location.replace("/home"); }, []);
  return <main className="account-gateway"><section>
    <p role="status">ホームを開いています…</p>
    <Link className="google-login-button" href="/home" prefetch={false}>ホームを開く</Link>
  </section></main>;
}

export function ServiceUnavailable({limited}:{limited:boolean}) {
  return <main className="account-gateway">
    <section>
      <p className="section-kicker">PITCH ARCHIVE</p>
      <h1>ただいま接続できません</h1>
      <p role="alert">{limited
        ? "データベースの利用上限に達しました。日次上限の場合は日本時間の午前9時以降にお試しください。"
        : "データの読み込みに失敗しました。少し待ってから再試行してください。"}</p>
      <button type="button" onClick={()=>window.location.reload()}>再試行</button>
    </section>
  </main>;
}
