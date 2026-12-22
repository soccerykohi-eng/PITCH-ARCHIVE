import { requireAdmin } from "@/app/server-auth";
import { getRawDb } from "@/db";

export async function POST(request: Request) {
  const { member, response } = await requireAdmin();
  if (!member || response) return response;
  if (request.headers.get("content-type")?.split(";")[0].trim() !== "application/json")
    return Response.json({ error: "JSONで送信してください" }, { status: 415 });

  const { id, amount, emails } = (await request.json().catch(() => null)) ?? {};
  if (typeof id !== "string" || !/^[a-f0-9-]{36}$/i.test(id) ||
      !Number.isInteger(amount) || amount < 1 || amount > 100000 ||
      !Array.isArray(emails) || !emails.length ||
      emails.some(email => typeof email !== "string" || !email || email.length > 320) ||
      new Set(emails).size !== emails.length)
    return Response.json({ error: "対象とコイン数を確認してください" }, { status: 400 });

  const db = getRawDb();
  const key = "coins:" + id;
  const recipients = JSON.stringify(emails.sort());
  const detail = JSON.stringify({ amount, emails });
  const eligible = "role='player' AND status='approved' AND email IN (SELECT value FROM json_each(?))";
  // D1 executes the batch in one transaction. Only a new request with a
  // fully eligible recipient list may credit balances and record a receipt.
  const [, , receipt] = await db.batch([
    db.prepare(`UPDATE users SET points=points+? WHERE ${eligible}
      AND (SELECT count(*) FROM users WHERE ${eligible})=?
      AND NOT EXISTS (SELECT 1 FROM audit_logs WHERE id=?)`)
      .bind(amount, recipients, recipients, emails.length, key),
    db.prepare(`INSERT INTO audit_logs (id,actor_email,action,target_type,target_id,detail,created_at)
      SELECT ?,?,'coins.grant','players',?,?,?
      WHERE (SELECT count(*) FROM users WHERE ${eligible})=?
      ON CONFLICT(id) DO NOTHING`)
      .bind(key, member.email, id, detail, Date.now(), recipients, emails.length),
    db.prepare("SELECT actor_email,detail FROM audit_logs WHERE id=?").bind(key),
  ]);
  const row = receipt.results[0];
  if (!row || row.actor_email !== member.email || row.detail !== detail)
    return Response.json({ error: "配布対象が変わったか、配布IDが使用済みです。再読み込みしてください" }, { status: 409 });
  return Response.json({ count: emails.length, amount });
}
