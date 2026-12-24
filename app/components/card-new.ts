import { useEffect, useState } from "react";
import type { SharedCard } from "../types";

const day = 24 * 60 * 60 * 1000;
const changed = "pitch:card-viewed";
const memory = new Map<string, Map<string, number>>();
const storageKey = (account: string) => "pitch:viewed-cards:" + account;

function readViewed(key: string, now: number) {
  const viewed = new Map(memory.get(key));
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? "[]");
    if (Array.isArray(saved)) {
      for (const pair of saved) {
        if (Array.isArray(pair) && typeof pair[0] === "string" && Number.isFinite(pair[1])) {
          viewed.set(pair[0], Math.max(viewed.get(pair[0]) ?? 0, pair[1]));
        }
      }
    }
  } catch { /* The in-memory list still works when storage is unavailable. */ }
  for (const [id, time] of viewed) if (time + day <= now) viewed.delete(id);
  return viewed;
}

export function markCardViewed(account: string, id: string, acquiredAt?: number) {
  const now = Date.now();
  if (!acquiredAt || acquiredAt + day <= now) return;
  const key = storageKey(account);
  const viewed = readViewed(key, now);
  if ((viewed.get(id) ?? 0) >= acquiredAt) return;
  viewed.set(id, acquiredAt);
  memory.set(key, viewed);
  try { localStorage.setItem(key, JSON.stringify([...viewed])); } catch { /* Memory only. */ }
  window.dispatchEvent(new Event(changed));
}

export function newCards(cards: SharedCard[], viewed: Map<string, number>, now: number) {
  const ids = new Set<string>();
  let expires = Infinity;
  for (const {id, acquiredAt} of cards) {
    if (!acquiredAt || acquiredAt + day <= now || (viewed.get(id) ?? 0) >= acquiredAt) continue;
    ids.add(id);
    expires = Math.min(expires, acquiredAt + day);
  }
  return { ids, expires };
}

export function useNewCards(account: string, cards: SharedCard[]) {
  const [ids, setIds] = useState<Set<string>>(() => new Set());
  useEffect(() => {
    const key = storageKey(account);
    let timer: number | undefined;
    function refresh() {
      window.clearTimeout(timer);
      const now = Date.now();
      const result = newCards(cards, readViewed(key, now), now);
      setIds(result.ids);
      if (Number.isFinite(result.expires)) {
        timer = window.setTimeout(refresh, Math.min(day, result.expires - now));
      }
    }
    function onStorage(event: StorageEvent) {
      if (event.key === key) refresh();
    }
    timer = window.setTimeout(refresh, 0);
    window.addEventListener(changed, refresh);
    window.addEventListener("storage", onStorage);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener(changed, refresh);
      window.removeEventListener("storage", onStorage);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [account, cards]);
  return ids;
}
