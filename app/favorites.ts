import type { getRawDb } from "@/db";

type DB = ReturnType<typeof getRawDb>;

export function favoriteList(db: DB, email: string) {
  return db.prepare(`SELECT s.card_id AS id FROM card_showcase s
    JOIN collection c ON c.user_email=s.user_email AND c.card_id=s.card_id
    WHERE s.user_email=? AND c.quantity>0 ORDER BY s.sort_order,s.card_id`).bind(email);
}

export function favoriteIds(rows: Record<string, unknown>[]) {
  return rows.map(row => String(row.id));
}

// A mutation only touches the selected card. Older devices must never replace
// the whole list. Import preserves local order after any existing favorites.
export function changeFavorites(db: DB, email: string, change: { importIds: string[] } | { id: string; favorite: boolean }) {
  if ("importIds" in change) {
    return db.prepare(`INSERT INTO card_showcase (user_email,card_id,sort_order)
      SELECT c.user_email,c.card_id,base.last_order+1+j.key
      FROM json_each(?) j JOIN collection c ON c.card_id=j.value
      CROSS JOIN (SELECT COALESCE(MAX(sort_order),-1) AS last_order FROM card_showcase WHERE user_email=?) base
      WHERE c.user_email=? AND c.quantity>0
      ON CONFLICT(user_email,card_id) DO NOTHING`).bind(JSON.stringify(change.importIds),email,email);
  }
  if (!change.favorite) {
    return db.prepare("DELETE FROM card_showcase WHERE user_email=? AND card_id=?").bind(email,change.id);
  }
  return db.prepare(`INSERT INTO card_showcase (user_email,card_id,sort_order)
    SELECT user_email,card_id,(SELECT COALESCE(MIN(sort_order),0)-1 FROM card_showcase WHERE user_email=?)
    FROM collection WHERE user_email=? AND card_id=? AND quantity>0
    ON CONFLICT(user_email,card_id) DO NOTHING`).bind(email,email,change.id);
}
