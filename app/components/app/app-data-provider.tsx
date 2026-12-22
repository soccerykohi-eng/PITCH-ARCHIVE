"use client";

import { createContext, useCallback, useContext, useMemo, useState, useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import type { Dashboard } from "../../dashboard-types";

export type RootPath="/home"|"/packs"|"/collection"|"/friends"|"/menu";

function rootPath(pathname:string):RootPath|null {
  if(pathname==="/home")return "/home";
  if(pathname.startsWith("/packs"))return "/packs";
  if(pathname.startsWith("/collection"))return "/collection";
  if(pathname.startsWith("/friends"))return "/friends";
  if(pathname.startsWith("/menu"))return "/menu";
  return null;
}

// Desktop uses the document. On phones the tab bar has its own row.
function scrollSurface() {
  const pane = document.querySelector<HTMLElement>(".player-app-shell > .player-scroll");
  return pane && getComputedStyle(pane).display !== "contents" ? pane : window;
}

type AppData = {
  dashboard: Dashboard;
  initializing: boolean;
  refreshing: boolean;
  error: string;
  activeRoot: RootPath|null;
  selectRoot: (path:RootPath) => void;
  refreshDashboard: () => Promise<Dashboard | null>;
};

const AppDataContext = createContext<AppData | null>(null);

export function AppDataProvider({ children,initialDashboard }: { children: React.ReactNode;initialDashboard:Dashboard }) {
  const pathname=usePathname();
  const [dashboard, setDashboard] = useState(initialDashboard);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [optimisticRoot,setOptimisticRoot]=useState<{ from:string;to:RootPath }|null>(null);
  const currentRoot=rootPath(pathname);
  const activeRoot=optimisticRoot?.from===pathname ? optimisticRoot.to : currentRoot;
  const positions=useRef(new Map<string,number>());
  useEffect(()=>{
    setOptimisticRoot(null);
    const frame=requestAnimationFrame(()=>scrollSurface().scrollTo(0,positions.current.get(pathname) ?? 0));
    return ()=>cancelAnimationFrame(frame);
  },[pathname]);
  const selectRoot=useCallback((path:RootPath) => {
    if(path===pathname){
      positions.current.set(path,0);
      scrollSurface().scrollTo({top:0,behavior:matchMedia("(prefers-reduced-motion: reduce)").matches?"instant":"smooth"});
      return;
    }
    const surface = scrollSurface();
    positions.current.set(pathname,"scrollTop" in surface ? surface.scrollTop : surface.scrollY);
    setOptimisticRoot({ from:pathname,to:path });
  },[pathname]);

  const refreshDashboard = useCallback(async () => {
    setRefreshing(true);
    try {
      const response = await fetch("/api/dashboard", { cache: "no-store" });
      const result = await response.json();
      if (!response.ok) {
        setError(result.error ?? "データを読み込めませんでした");
        return null;
      }
      setDashboard(result as Dashboard);
      setError("");
      return result as Dashboard;
    } catch {
      setError("データを読み込めませんでした");
      return null;
    } finally {
      setRefreshing(false);
    }
  }, []);

  const value = useMemo(() => ({ dashboard, initializing:false, refreshing, error, activeRoot, selectRoot, refreshDashboard }), [dashboard, refreshing, error, activeRoot, selectRoot, refreshDashboard]);
  return <AppDataContext.Provider value={value}>{children}</AppDataContext.Provider>;
}

export function useAppData() {
  const value = useContext(AppDataContext);
  if (!value) throw new Error("useAppData must be used inside AppDataProvider");
  return value;
}
