import type { SharedCard } from "../types";

export function albumStats(cards: SharedCard[], owned: ReadonlyMap<string, number>) {
  const series = new Map<string, { total: number; collected: number }>();
  const rarity = { CORE: 0, RARE: 0, ELITE: 0, ICON: 0 };
  for (const card of cards) {
    const group = series.get(card.series) ?? { total: 0, collected: 0 };
    group.total++;
    if (owned.has(card.id)) {
      group.collected++;
      rarity[card.rarity]++;
    }
    series.set(card.series, group);
  }
  const complete = [...series.values()].filter(group => group.total === group.collected).length;
  return { series, rarity, complete };
}
