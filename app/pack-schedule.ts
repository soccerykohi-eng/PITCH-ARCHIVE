import { getRawDb } from "@/db";

// Only legacy recovery is throttled per warm Worker. Never cache the
// current schedule, ownership or the result of an unsuccessful batch.
let recoveredAt: number | undefined;

export async function syncPackSchedule() {
  const db=getRawDb();
  const now=Date.now();
  // Before archived packs existed, ending a release returned it to draft.
  // Recover only packs with durable evidence that they were opened or published,
  // so unfinished drafts remain private.
  const recover = recoveredAt === undefined || now < recoveredAt || now - recoveredAt >= 300_000;
  await db.batch([
    ...(recover ? [db.prepare(`UPDATE packs SET status='archived'
    WHERE status='draft' AND (
      id IN (SELECT pack_id FROM pack_claims)
      OR id IN (SELECT pack_id FROM pack_openings)
      OR id IN (SELECT source_pack_id FROM collection WHERE source_pack_id IS NOT NULL)
      OR id IN (SELECT target_id FROM audit_logs WHERE target_type='pack' AND action='pack.publish')
    )`)] : []),
    db.prepare("UPDATE packs SET status='archived' WHERE status IN ('scheduled','published') AND end_at IS NOT NULL AND end_at<=?").bind(now),
    db.prepare(`UPDATE packs SET status='published' WHERE id IN (
      SELECT id FROM packs WHERE status='scheduled' AND publish_at<=?
      ORDER BY publish_at, id
      LIMIT (SELECT max(0,3-count(*)) FROM packs WHERE status='published')
    )`).bind(now),
  ]);
  if (recover) recoveredAt = now;
}
