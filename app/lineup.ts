export const formations = {
  "4-3-3": [["LW","CF","RW"],["CM","DM","CM"],["LB","CB","CB","RB"],["GK"]],
  "4-4-2": [["CF","CF"],["LM","CM","CM","RM"],["LB","CB","CB","RB"],["GK"]],
  "3-5-2": [["CF","CF"],["LM","CM","DM","CM","RM"],["CB","CB","CB"],["GK"]],
} as const;

export type Formation = keyof typeof formations;
export type Lineup = { formation: Formation; slots: (string | null)[]; revision: string };

export function validLineup(value: unknown): value is Lineup {
  if (!value || typeof value !== "object") return false;
  const {formation, slots, revision} = value as Lineup;
  if (typeof formation !== "string" || !Object.hasOwn(formations, formation) ||
      typeof revision !== "string" || revision.length > 36 ||
      !Array.isArray(slots) || slots.length !== 11) return false;
  const ids = slots.filter(id => id !== null);
  return ids.every(id => typeof id === "string" && id.length > 0 && id.length <= 256)
    && new Set(ids).size === ids.length;
}

export function place(slots: Lineup["slots"], index: number, id: string | null) {
  const next = [...slots];
  const from = id === null ? -1 : slots.indexOf(id);
  if (from >= 0) next[from] = slots[index];
  next[index] = id;
  return next;
}

// Keep like-for-like roles first, then distribute the remaining players.
export function reshape(team: Lineup, formation: Formation): Lineup {
  const old = formations[team.formation].flat();
  const available = [...team.slots];
  const slots = formations[formation].flat().map(role => {
    const i = old.findIndex((r, index) => r === role && available[index] !== null);
    if (i < 0) return null;
    const id = available[i];
    available[i] = null;
    return id;
  });
  const rest = available.filter(Boolean);
  return {...team, formation, slots: slots.map(id => id ?? rest.shift() ?? null)};
}
