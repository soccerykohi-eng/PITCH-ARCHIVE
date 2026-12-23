"use client";

import { usePathname } from "next/navigation";

export default function Loading() {
  const path = usePathname();
  const cards = path === "/collection";
  return (
    <div role="status" aria-label="読み込み中" className={cards ? "pa-card-loading" : "pa-loading"}>
      {Array.from({ length: cards ? 14 : 4 }, (_, index) => <i key={index} aria-hidden="true"/>)}
    </div>
  );
}
