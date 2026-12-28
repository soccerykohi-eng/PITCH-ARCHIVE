"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";

type Favorites = {
  ids: string[];
  saving: boolean;
  saveError: string;
  saveHome: (homeIds: string[]) => Promise<boolean>;
  toggle: (id: string) => void;
};
const Context = createContext<Favorites | null>(null);

export function useFavorites() {
  const value = useContext(Context);
  if (!value) throw new Error("FavoritesProvider is missing");
  return value;
}

async function sync(account: string, change?: { homeIds: string[] } | { importIds: string[] } | { id: string; favorite: boolean }) {
  const response = await fetch("/api/favorites", {
    cache: "no-store",
    ...(change && {
      method: "PUT", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ account, ...change }),
    }),
  });
  const data = await response.json();
  if (!response.ok || data.account !== account || !Array.isArray(data.ids)) {
    throw new Error(data.error || "お気に入りを同期できませんでした");
  }
  return data.ids as string[];
}

function readLegacy(key: string): string[] {
  try {
    const ids = JSON.parse(localStorage.getItem(key) ?? "[]");
    return Array.isArray(ids) ? [...new Set<string>(ids.filter(id => typeof id === "string" && id.length > 0 && id.length <= 512))] : [];
  } catch {
    return [];
  }
}

export function FavoritesProvider({ account, initialIds, enabled, children }: {
  account: string; initialIds: string[]; enabled: boolean; children: ReactNode;
}) {
  const [ids, setIds] = useState(initialIds);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const writing = useRef(false);
  const generation = useRef(0);
  const reading = useRef(false);
  const lastRead = useRef(0);
  const legacyKey = "pitch:favorites:" + account;

  const refresh = useCallback(async (first = false) => {
    if (!enabled || writing.current || reading.current || document.hidden || !navigator.onLine) return;
    const legacy = readLegacy(legacyKey);
    if (!legacy.length && first) return;
    if (!legacy.length && Date.now() - lastRead.current < 5_000) return;
    const request = ++generation.current;
    if (legacy.length) {
      writing.current = true;
      setSaving(true);
      try {
        for (let i = 0; i < legacy.length; i += 500) {
          setIds(await sync(account, { importIds: legacy.slice(i, i + 500) }));
        }
        localStorage.removeItem(legacyKey);
        setSaveError("");
      } catch {
        // Keep the original list for retry on this device.
        setSaveError("お気に入りの移行を再試行します");
      } finally {
        writing.current = false;
        setSaving(false);
      }
      return;
    }
    reading.current = true;
    try {
      const next = await sync(account);
      if (generation.current === request) {
        lastRead.current = Date.now();
        setIds(old => old.length === next.length && old.every((id, i) => next[i] === id) ? old : next);
      }
    } catch { /* Keep the last confirmed list while offline. */ }
    finally { reading.current = false; }
  }, [account, enabled, legacyKey]);

  useEffect(() => {
    if (!enabled) return;
    const startup = window.setTimeout(() => void refresh(true), 0);
    const check = () => void refresh();
    window.addEventListener("focus", check);
    window.addEventListener("online", check);
    document.addEventListener("visibilitychange", check);
    const interval = window.setInterval(check, 120_000);
    return () => {
      window.removeEventListener("focus", check);
      window.removeEventListener("online", check);
      document.removeEventListener("visibilitychange", check);
      window.clearTimeout(startup);
      window.clearInterval(interval);
    };
  }, [enabled, refresh]);

  async function save(change: { homeIds: string[] } | { id: string; favorite: boolean }) {
    if (!enabled || writing.current) return false;
    writing.current = true;
    ++generation.current;
    setSaving(true);
    setSaveError("");
    if ("id" in change && !change.favorite) setIds(ids.filter(item => item !== change.id));
    try {
      setIds(await sync(account, change));
      return true;
    } catch (error) {
      setIds(ids);
      setSaveError(error instanceof Error && error.message.startsWith("お気に入りが変更")
        ? error.message : "保存できませんでした。再試行してください");
      return false;
    } finally {
      writing.current = false;
      setSaving(false);
    }
  }

  return <Context.Provider value={{ ids: enabled ? ids : [], saving, saveError,
    toggle: id => void save({ id, favorite: !ids.includes(id) }),
    saveHome: homeIds => save({ homeIds }),
  }}>
    {children}
  </Context.Provider>;
}
