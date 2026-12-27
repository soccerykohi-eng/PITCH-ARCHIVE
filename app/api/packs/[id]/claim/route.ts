import { requireApprovedMember } from "@/app/server-auth";
import { getRawDb } from "@/db";
import { syncPackSchedule } from "@/app/pack-schedule";

const REOPEN_COST=100;

export async function POST(request:Request,{ params }:{ params:Promise<{ id:string }> }) {
  const { member,response }=await requireApprovedMember();
  if (!member || response) return response;
  const { id:packId }=await params;
  void request;
  const db=getRawDb();
  await syncPackSchedule();
  // Match the catalog: duplicates count once, regardless of where the card came from.
  const missing = `EXISTS (
    SELECT 1 FROM pack_cards pc
    WHERE pc.pack_id=? AND NOT EXISTS (
      SELECT 1 FROM collection c
      WHERE c.user_email=? AND c.card_id=pc.card_id AND c.quantity>0
    )
  )`;
  const unavailable = () => Response.json({ error:"このパックは現在開封できません" },{ status:400 });
  const complete = () => Response.json({ error:"このパックはコンプリート済みです" },{ status:409 });
  const capped = () => Response.json({ error:"このパックの開封上限に達しました" },{ status:409 });
  const pack=await db.prepare(`SELECT status, open_limit AS storedLimit, ${missing} AS incomplete
    FROM packs WHERE id=? AND EXISTS (SELECT 1 FROM pack_cards WHERE pack_id=packs.id)`)
    .bind(packId,member.email,packId).first<{ status:string; storedLimit:number; incomplete:number }>();
  if (!pack || pack.status!=="published") return unavailable();
  if (!pack.incomplete) return complete();
  const total = `(SELECT COUNT(*) FROM pack_openings WHERE user_email=? AND pack_id=?)
    + CASE WHEN EXISTS(SELECT 1 FROM pack_claims WHERE user_email=? AND pack_id=?) THEN 1 ELSE 0 END`;
  const countArgs=[member.email,packId,member.email,packId];
  const count=await db.prepare(`SELECT ${total} AS total`).bind(...countArgs).first<{ total:number }>();
  if (pack.storedLimit<0 && (count?.total ?? 0)>=-pack.storedLimit) return capped();
  const paid=(count?.total ?? 0)>0;
  // Count current copies from every source, including trades and other packs.
  const belowCopyLimit = `NOT EXISTS (
    SELECT 1 FROM collection owned
    WHERE owned.user_email=? AND owned.card_id=pc.card_id AND owned.quantity>=2
  )`;
  const drawn=await db.prepare(`SELECT c.id FROM cards c
    JOIN pack_cards pc ON pc.card_id=c.id
    JOIN packs p ON p.id=pc.pack_id
    WHERE p.id=? AND p.status='published'
      AND ${belowCopyLimit}
    ORDER BY RANDOM() LIMIT 1`).bind(packId,member.email).first<{ id:string }>();
  if (!drawn) return unavailable();
  const now=Date.now();
  const openingId=crypto.randomUUID();
  // Recheck ownership inside the transaction in case another request just completed the pack.
  const eligible = `${missing} AND EXISTS (
    SELECT 1 FROM pack_cards pc JOIN packs p ON p.id=pc.pack_id
    WHERE p.id=? AND p.status='published' AND pc.card_id=? AND ${belowCopyLimit}
  )`;
  const args=[packId, member.email, packId, drawn.id, member.email];
  // First claims already have a unique (user, pack) key. Recheck the cap in
  // the repeat INSERT itself so two devices cannot use the same final slot.
  const withinLimit = `EXISTS (SELECT 1 FROM packs WHERE id=? AND
    (open_limit>=0 OR (${total}) < -open_limit))`;
  const history = paid
    ? db.prepare(`INSERT INTO pack_openings (id,user_email,pack_id,card_id,opened_at)
        SELECT ?,?,?,?,? WHERE ${eligible} AND ${withinLimit} AND EXISTS (SELECT 1 FROM users WHERE email=? AND points>=?)`)
        .bind(openingId,member.email,packId,drawn.id,now,...args,packId,...countArgs,member.email,REOPEN_COST)
    : db.prepare(`INSERT INTO pack_claims (user_email,pack_id,card_id,claimed_at)
        SELECT ?,?,?,? WHERE ${eligible}`).bind(member.email,packId,drawn.id,now,...args);
  const recorded = "EXISTS (SELECT 1 FROM pack_openings WHERE id=?)";
  try {
    const [entry] = await db.batch([
      history,
      ...(paid ? [db.prepare(`UPDATE users SET points=points-? WHERE email=? AND ${recorded}`)
        .bind(REOPEN_COST,member.email,openingId)] : []),
      db.prepare(`INSERT INTO collection (user_email,card_id,quantity,source_pack_id,acquired_at)
        SELECT ?,?,1,?,? WHERE ${paid ? recorded : eligible}
        ON CONFLICT(user_email,card_id) DO UPDATE SET quantity=collection.quantity+1,
        source_pack_id=excluded.source_pack_id,acquired_at=excluded.acquired_at`)
        .bind(member.email,drawn.id,packId,now,...(paid ? [openingId] : args)),
    ]);
    if (!entry.meta.changes) {
      const state=await db.prepare(`SELECT ${missing} AS incomplete,points FROM users WHERE email=?`)
        .bind(packId,member.email,member.email).first<{ incomplete:number; points:number }>();
      if (state && !state.incomplete) return complete();
      if (paid && !await db.prepare(`SELECT 1 WHERE ${withinLimit}`).bind(packId,...countArgs).first()) return capped();
      if (paid && state && state.points < REOPEN_COST)
        return Response.json({ error:"コインが不足しています（必要: 100 COINS）" },{ status:409 });
      return unavailable();
    }
  } catch {
    return Response.json({ error:"パックを開封できませんでした" },{ status:409 });
  }
  return Response.json({ ok:true,cardId:drawn.id,cost:paid ? REOPEN_COST : 0 });
}
