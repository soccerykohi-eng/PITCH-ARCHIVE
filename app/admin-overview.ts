import type { PackView } from "./types";

export function packSchedule(packs: PackView[]) {
  return packs.flatMap(({ id, name, status, publishAt, endAt }) => {
    if (status !== "published" && status !== "scheduled") return [];
    const events = [];
    if (status === "scheduled" && publishAt != null)
      events.push({ id, name, status, at: publishAt, label: "公開" });
    if (endAt != null)
      events.push({ id, name, status, at: endAt, label: "終了" });
    return events;
  }).sort((a, b) => a.at - b.at);
}
