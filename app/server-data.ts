import { env } from "cloudflare:workers";
import { getRawDb } from "@/db";
import type { PackView, SharedCard } from "./types";
import { syncPackSchedule } from "./pack-schedule";

type CardRow = Omit<SharedCard,"imageUrl"> & { imageKey:string };
type PackRow = Omit<PackView,"cards">;
type RuntimeEnv = { CARD_IMAGES:KVNamespace };

export function imageUrl(card:{ id:string;imageKey:string }) {
  const version=encodeURIComponent(card.imageKey);
  return card.imageKey.startsWith("/") ? `${card.imageKey}?v=${version}` : `/api/card-image/${encodeURIComponent(card.id)}?v=${version}`;
}

export function publicCard(row: CardRow): SharedCard {
  const { imageKey, ...card } = row;
  const url = imageUrl({ id: card.id, imageKey });
  return imageKey.endsWith(".preview.webp")
    ? { ...card, imageUrl: url, previewUrl: url + "&size=small" }
    : { ...card, imageUrl: url };
}

export async function getPacksForUser(email:string,includeDrafts=false):Promise<PackView[]> {
  const db=getRawDb();
  await syncPackSchedule();
  const visibility = includeDrafts ? "" : "WHERE p.status IN ('published','archived')";
  const [packs, cards] = await db.batch([
    db.prepare(`SELECT p.id,p.name,p.description,p.status,CASE WHEN p.open_limit<0 THEN -p.open_limit ELSE 0 END AS openLimit,p.publish_at AS publishAt,p.end_at AS endAt,
      COALESCE((SELECT po.card_id FROM pack_openings po WHERE po.pack_id=p.id AND po.user_email=? ORDER BY po.opened_at DESC LIMIT 1),(SELECT pc.card_id FROM pack_claims pc WHERE pc.pack_id=p.id AND pc.user_email=?)) AS claimedCardId,
      (SELECT COUNT(*) FROM pack_openings po WHERE po.pack_id=p.id AND po.user_email=?)+CASE WHEN EXISTS(SELECT 1 FROM pack_claims pc WHERE pc.pack_id=p.id AND pc.user_email=?) THEN 1 ELSE 0 END AS openCount
      FROM packs p ${visibility} ORDER BY COALESCE(p.publish_at,p.created_at) DESC`).bind(email,email,email,email),
    db.prepare(`SELECT pc.pack_id AS packId,c.id,c.name,c.position,c.country,c.team,c.rarity,c.series,c.image_key AS imageKey
      FROM pack_cards pc JOIN packs p ON p.id=pc.pack_id JOIN cards c ON c.id=pc.card_id
      ${visibility} ORDER BY pc.pack_id,pc.sort_order,c.created_at`),
  ]);
  const output: PackView[] = (packs.results as PackRow[]).map(pack => ({ ...pack, cards: [] }));
  const byId = new Map(output.map(pack => [pack.id, pack]));
  for (const { packId, ...card } of cards.results as (CardRow & { packId: string })[]) {
    byId.get(packId)?.cards.push(publicCard(card));
  }
  return output;
}

export async function getCollections(emails: string[]) {
  const collections = new Map<string, SharedCard[]>();
  if (!emails.length) return collections;
  const rows = await getRawDb().prepare(`SELECT col.user_email AS owner,c.id,c.name,c.position,c.country,c.team,
    c.rarity,c.series,c.image_key AS imageKey,col.quantity,col.acquired_at AS acquiredAt
    FROM cards c JOIN collection col ON col.card_id=c.id
    WHERE col.user_email IN (SELECT value FROM json_each(?))
    ORDER BY col.user_email,col.acquired_at DESC`).bind(JSON.stringify(emails)).all<CardRow & { owner: string }>();
  for (const { owner, ...card } of rows.results) {
    if (!collections.has(owner)) collections.set(owner, []);
    collections.get(owner)!.push(publicCard(card));
  }
  return collections;
}

export async function getCollection(email:string):Promise<SharedCard[]> {
  return (await getCollections([email])).get(email) ?? [];
}

export function getImageStore() {
  const store=(env as unknown as RuntimeEnv).CARD_IMAGES;
  if (!store) throw new Error("KV binding `CARD_IMAGES` is unavailable.");
  return store;
}

export async function deleteCardImage(key: string) {
  const store = getImageStore();
  await store.delete(key);
  if (key.endsWith(".preview.webp")) await store.delete(key + ".small");
}
