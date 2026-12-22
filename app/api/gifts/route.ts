import { requireApprovedMember } from "@/app/server-auth";
import { getRawDb } from "@/db";

export async function POST(request: Request) {
  const { member, response } = await requireApprovedMember();
  if (!member || response) return response;
  if (
    request.headers.get("content-type")?.split(";")[0].trim() !==
    "application/json"
  )
    return Response.json({ error: "JSONが必要です" }, { status: 415 });
  const { ids } = ((await request.json().catch(() => null)) ?? {}) as {
    ids?: unknown;
  };
  if (
    !Array.isArray(ids) ||
    !ids.length ||
    ids.some((id) => typeof id !== "string" || !/^[a-f0-9]{32}$/.test(id))
  )
    return Response.json(
      { error: "受け取り対象を確認してください" },
      { status: 400 },
    );
  const db = getRawDb();
  const pending = `SELECT n.id,json_extract(a.detail,'$.amount') AS amount
    FROM notifications n JOIN audit_logs a ON a.id=n.reference_id AND a.target_type='gift'
    JOIN users u ON u.email=n.user_email AND u.status='approved'
    WHERE n.user_email=? AND n.reference_type='coin-gift' AND n.read_at IS NULL
      AND n.id IN (SELECT value FROM json_each(?))`;
  // Re-evaluate the same unclaimed set inside one D1 transaction, including on retries.
  const args = [member.email, JSON.stringify(ids)];
  const [result] = await db.batch([
    db
      .prepare(`SELECT COALESCE(sum(amount),0) AS total FROM (${pending})`)
      .bind(...args),
    db
      .prepare(
        `UPDATE users SET points=points+(SELECT COALESCE(sum(amount),0) FROM (${pending})) WHERE email=?`,
      )
      .bind(...args, member.email),
    db
      .prepare(
        `UPDATE notifications SET read_at=? WHERE id IN (SELECT id FROM (${pending}))`,
      )
      .bind(Date.now(), ...args),
  ]);
  return Response.json({
    total: (result.results[0] as { total: number }).total,
  });
}
