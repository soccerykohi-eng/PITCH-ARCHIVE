"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { House, LibraryBig, Menu, PackageOpen, UsersRound } from "lucide-react";
import { useAppData } from "./app-data-provider";

const items = [
  { href: "/home", label: "ホーム", icon: House, active: (path: string) => path === "/home" },
  { href: "/packs", label: "パック", icon: PackageOpen, active: (path: string) => path.startsWith("/packs") },
  { href: "/collection", label: "コレクション", icon: LibraryBig, active: (path: string) => path.startsWith("/collection") },
  { href: "/friends", label: "フレンド", icon: UsersRound, active: (path: string) => path.startsWith("/friends") },
  { href: "/menu", label: "メニュー", icon: Menu, active: (path: string) => path.startsWith("/menu") },
] as const;
const rootPaths=new Set<string>([...items.map(item => item.href), "/friends/requests", "/friends/trades"]);

export default function BottomNavigation() {
  const pathname = usePathname();
  const { dashboard,activeRoot,selectRoot } = useAppData();
  if (!rootPaths.has(pathname)) return null;
  return <nav className="network-nav app-bottom-navigation" aria-label="メインナビゲーション">
    {items.map((item) => {
      const Icon = item.icon;
      const badge = item.href === "/friends" ? (dashboard.requests ?? 0) + (dashboard.trades ?? 0) : item.href === "/home" ? dashboard.gifts?.filter(g => !g.claimed).length : 0;
      const active=activeRoot===item.href;
      return <Link prefetch={false} key={item.href} href={item.href} scroll={false} onClick={()=>selectRoot(item.href)} className={active ? "is-active" : ""} aria-current={active ? "page" : undefined}>
        <Icon aria-hidden="true" />
        <small>{item.label}</small>
        {badge ? <span aria-label={badge+"件"}>{badge > 99 ? "99+" : badge}</span> : null}
      </Link>;
    })}
  </nav>;
}
