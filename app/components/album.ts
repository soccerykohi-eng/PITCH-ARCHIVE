import { useEffect, useState } from "react";
import type { Dashboard } from "../dashboard-types";

export function catalog({ packs, collection }: Dashboard) {
  const cards = packs
    .filter((p) => p.status === "published" || p.status === "archived")
    .flatMap((p) => p.cards);
  return [...new Map([...cards, ...collection].map((c) => [c.id, c])).values()];
}

export function useFavorites(email: string) {
  const key = "pitch:favorites:" + email;
  const [ids, set] = useState<string[]>([]);
  useEffect(() => {
    function read() {
      try {
        const list = JSON.parse(localStorage.getItem(key) || "[]");
        if (Array.isArray(list))
          set(list.filter((id) => typeof id === "string"));
      } catch {
        /* Storage may be disabled. */
      }
    }
    read();
    window.addEventListener("pitch-stars", read);
    return () => window.removeEventListener("pitch-stars", read);
  }, [key]);
  function toggle(id: string) {
    const next = ids.includes(id) ? ids.filter((v) => v !== id) : [id, ...ids];
    set(next);
    try {
      localStorage.setItem(key, JSON.stringify(next));
      window.dispatchEvent(new Event("pitch-stars"));
    } catch {}
  }
  return { ids, toggle };
}
