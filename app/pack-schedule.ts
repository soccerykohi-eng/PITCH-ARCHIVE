import { getRawDb } from "@/db";

export async function syncPackSchedule() {
  const db=getRawDb();
  const now=Date.now();
  // Before archived packs existed, ending a release returned it to draft.
  // Recover only packs with durable evidence that they were opened or published,
  // so unfinished drafts remain private.
  await db.batch([
    db.prepare(`UPDATE packs SET status='archived'
    WHERE status='draft' AND (
      EXISTS (SELECT 1 FROM pack_claims pc WHERE pc.pack_id=packs.id)
      OR EXISTS (SELECT 1 FROM pack_openings po WHERE po.pack_id=packs.id)
      OR EXISTS (SELECT 1 FROM collection c WHERE c.source_pack_id=packs.id)
      OR EXISTS (SELECT 1 FROM audit_logs a WHERE a.target_type='pack' AND a.target_id=packs.id AND a.action='pack.publish')
    )`),
    db.prepare("UPDATE packs SET status='archived' WHERE status IN ('scheduled','published') AND end_at IS NOT NULL AND end_at<=?").bind(now),
    db.prepare(`UPDATE packs SET status='published' WHERE id IN (
      SELECT id FROM packs WHERE status='scheduled' AND publish_at<=?
      ORDER BY publish_at, id
      LIMIT (SELECT max(0,3-count(*)) FROM packs WHERE status='published')
    )`).bind(now),
  ]);
}
