import { useState } from "react";
import AdminOperations from "../admin-operations";
import { CalendarClock, ChevronRight, UserRoundCheck } from "lucide-react";
import { packSchedule } from "../admin-overview";
import type { PackView } from "../types";

const time = new Intl.DateTimeFormat("ja-JP", {
  timeZone: "Asia/Tokyo", month: "numeric", day: "numeric",
  hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});

export default function AdminOverview({ packs, capacity, pending, players, showPacks, showPending }: {
  packs: PackView[];
  capacity: number;
  pending: number;
  players: number;
  showPacks: (status: PackView["status"], id?: string) => void;
  showPending: () => void;
}) {
  const [showLogs, setShowLogs] = useState(false);
  const events = packSchedule(packs);
  const count = (status: PackView["status"]) => packs.filter(pack => pack.status === status).length;
  const live = count("published");
  return (
    <div className="ops-overview">
      <section className="ops-capacity" aria-label="パックの公開状況">
        <button onClick={() => showPacks("published")}>
          <span>公開中のパック</span>
          <strong>{live} <small>/ {capacity} 枠</small></strong>
          <span>{live >= capacity ? "空き枠なし" : "残り " + (capacity - live) + " 枠"} <ChevronRight size={16}/></span>
        </button>
        <div className="ops-meter" aria-hidden="true">
          {Array.from({ length: capacity }, (_, i) => <i key={i} data-live={i < live}/>)}
        </div>
        <div className="ops-counts">
          {([["scheduled","公開予約"],["draft","下書き"],["archived","終了"]] as const).map(([status,label]) =>
            <button key={status} onClick={() => showPacks(status)}>
              {label}<strong>{count(status)}</strong>
            </button>
          )}
        </div>
      </section>
      <button className="ops-pending" onClick={showPending}>
        <UserRoundCheck aria-hidden="true"/>
        <span>参加申請<small>参加者 全{players}人</small></span>
        <b data-pending={pending > 0}>承認待ち {pending}人</b>
        <ChevronRight size={17}/>
      </button>
      <section className="ops-calendar">
        <h3><CalendarClock size={18}/>公開・終了予定<small>日本時間</small></h3>
        {!events.length && <p>公開・終了の予定はありません</p>}
        {events.map(event =>
          <button key={event.id + event.label} onClick={() => showPacks(event.status, event.id)}>
            <time dateTime={new Date(event.at).toISOString()}>{time.format(event.at)}</time>
            <b data-start={event.label === "公開"}>{event.label}</b>
            <span>{event.name}</span><ChevronRight size={15}/>
          </button>
        )}
      </section>
      <details className="ops-history" onToggle={event => setShowLogs(event.currentTarget.open)}>
        <summary>操作履歴</summary>
        {showLogs && <AdminOperations />}
      </details>
    </div>
  );
}
