export { useFavorites } from "./favorites-provider";
import type { Dashboard } from "../dashboard-types";

export function catalog({ packs, collection }: Dashboard) {
  const cards = packs
    .filter((p) => p.status === "published" || p.status === "archived")
    .flatMap((p) => p.cards);
  return [...new Map([...cards, ...collection].map((c) => [c.id, c])).values()];
}
