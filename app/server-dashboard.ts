import { favoriteIds, favoriteList } from "./favorites";
import { getRawDb } from "@/db";
import type { Dashboard, DashboardUser } from "./dashboard-types";
import type { AppMember } from "./server-auth";
import { getCollection, getPacksForUser } from "./server-data";

type DashboardUserRow = Omit<DashboardUser, "avatarUrl"> & { avatarKey: string | null };

export async function getDashboardData(member: AppMember): Promise<Dashboard> {
  if (member.status !== "approved") return { session:member,packs:[],collection:[],users:[] };

  const db=getRawDb();
  const [packs,collection]=await Promise.all([
    getPacksForUser(member.email,member.role === "admin"),
    getCollection(member.email),
  ]);
  const counts = member.role === "admin" ? await db.prepare(
    "SELECT COUNT(*) AS players, COUNT(*) FILTER (WHERE status='pending') AS pending FROM users WHERE role='player'"
  ).all<{players:number;pending:number}>() : null;
  const [social,gifts,stars]=await db.batch<Record<string, unknown>>([
    db.prepare(`SELECT
      (SELECT COUNT(*) FROM friendships WHERE (user_a_email=? OR user_b_email=?) AND requested_by<>? AND status='pending') AS requests,
      (SELECT COUNT(*) FROM trades WHERE recipient_email=? AND status='pending') AS trades`)
      .bind(member.email,member.email,member.email,member.email),
    db.prepare(`SELECT n.id,n.message,n.read_at AS claimed,n.created_at AS created,
        json_extract(a.detail,'$.amount') AS amount FROM notifications n
        JOIN audit_logs a ON a.id=n.reference_id AND a.target_type='gift'
        WHERE n.reference_type='coin-gift' AND n.user_email=? ORDER BY n.created_at DESC`).bind(member.email),
    favoriteList(db,member.email),
  ]);
  return { session:member,packs,collection,users:[],adminCounts:counts?.results[0],favorites:favoriteIds(stars.results),gifts:gifts.results as Dashboard["gifts"],
    requests:Number((social.results[0] as Record<string,number>)?.requests??0),trades:Number((social.results[0] as Record<string,number>)?.trades??0) };
}

export async function getParticipants() {
    const db=getRawDb();
    const result=await db.prepare(`SELECT u.email,u.display_name AS displayName,u.avatar_key AS avatarKey,u.role,u.status,u.points,u.last_seen_at AS lastSeenAt,u.created_at AS createdAt,
      CASE WHEN gi.user_email IS NULL THEN 0 ELSE 1 END AS googleLinked,
      COALESCE((SELECT SUM(c.quantity) FROM collection c WHERE c.user_email=u.email),0) AS cardCount,
      ((SELECT COUNT(*) FROM pack_openings po WHERE po.user_email=u.email)+(SELECT COUNT(*) FROM pack_claims pc WHERE pc.user_email=u.email)) AS packOpeningCount,
      COALESCE(f.total,0) AS friendCount, COALESCE(t.total,0) AS tradeCount
      FROM users u LEFT JOIN google_identities gi ON gi.user_email=u.email
      LEFT JOIN (
        SELECT email,COUNT(*) AS total FROM (
          SELECT user_a_email AS email FROM friendships
          UNION ALL
          SELECT user_b_email FROM friendships WHERE user_b_email<>user_a_email
        ) GROUP BY email
      ) f ON f.email=u.email
      LEFT JOIN (
        SELECT email,COUNT(*) AS total FROM (
          SELECT proposer_email AS email FROM trades
          UNION ALL
          SELECT recipient_email FROM trades WHERE recipient_email<>proposer_email
        ) GROUP BY email
      ) t ON t.email=u.email ORDER BY u.created_at DESC`).all<DashboardUserRow>();
    return result.results.map(({ avatarKey,...user }:DashboardUserRow) => ({ ...user,avatarUrl:avatarKey ? `/api/avatar/${encodeURIComponent(avatarKey)}` : null }));
}
