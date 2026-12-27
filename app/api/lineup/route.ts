import { requireApprovedMember } from "@/app/server-auth";
import { getRawDb } from "@/db";
import { validLineup, type Formation } from "@/app/lineup";

import migration from "../../../drizzle/0022_best_eleven.sql?raw";

async function hasLineupTables(db: D1Database) {
  const {results} = await db.prepare(
    "SELECT name FROM sqlite_master WHERE type='table' AND name IN ('lineups','lineup_slots')"
  ).all();
  return results.length === 2;
}

export async function GET() {
  const {member, response} = await requireApprovedMember();
  if (!member || response) return response;
  const db = getRawDb();
  const {results} = await hasLineupTables(db) ? await db.prepare(`
    SELECT l.formation, l.revision, s.slot, s.card_id
    FROM lineups l LEFT JOIN lineup_slots s ON s.user_email=l.user_email
    WHERE l.user_email=?`).bind(member.email)
    .all<{formation: Formation; revision: string; slot: number|null; card_id: string|null}>() : {results: []};
  const slots = Array<string|null>(11).fill(null);
  for (const row of results) if (row.slot !== null) slots[row.slot] = row.card_id;
  return Response.json({
    slots, formation: results[0]?.formation ?? "4-3-3", revision: results[0]?.revision ?? "",
  }, {headers: {"Cache-Control": "private, no-store"}});
}

export async function PUT(request: Request) {
  const {member, response} = await requireApprovedMember();
  if (!member || response) return response;
  const body = await request.json().catch(() => null);
  if (!validLineup(body)) return Response.json({error:"編成内容を確認してください"},{status:400});
  const db = getRawDb();
  // Deployments without a migration runner can bootstrap only this additive
  // migration. IF NOT EXISTS also handles concurrent first saves.
  if (!body.revision && !await hasLineupTables(db)) {
    const statements = migration.split("--> statement-breakpoint");
    await db.batch(statements.map(sql => db.prepare(sql.trim())));
  }
  const email = member.email;
  const revision = crypto.randomUUID();
  const slots = JSON.stringify(body.slots);
  // Only the batch that wins the version and ownership check can replace slots.
  const won = "EXISTS (SELECT 1 FROM lineups WHERE user_email=? AND revision=?)";
  const [saved] = await db.batch([
    db.prepare(`INSERT INTO lineups(user_email,formation,revision)
      SELECT ?,?,? WHERE COALESCE((SELECT revision FROM lineups WHERE user_email=?),'')=?
      AND NOT EXISTS (
        SELECT 1 FROM json_each(?) j WHERE j.value IS NOT NULL AND NOT EXISTS (
          SELECT 1 FROM collection WHERE user_email=? AND card_id=j.value AND quantity>0
        )
      ) ON CONFLICT(user_email) DO UPDATE SET formation=excluded.formation,revision=excluded.revision`)
      .bind(email,body.formation,revision,email,body.revision,slots,email),
    db.prepare(`DELETE FROM lineup_slots WHERE user_email=? AND ${won}`).bind(email,email,revision),
    db.prepare(`INSERT INTO lineup_slots(user_email,slot,card_id)
      SELECT ?,key,value FROM json_each(?) WHERE value IS NOT NULL AND ${won}`)
      .bind(email,slots,email,revision),
  ]);
  if (!saved.meta.changes) return Response.json({error:"編成または所持カードが変更されました"},{status:409});
  return Response.json({revision});
}
