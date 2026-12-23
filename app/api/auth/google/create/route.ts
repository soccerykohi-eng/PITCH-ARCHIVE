import { cookies } from "next/headers";
import { getSessionSecret } from "@/app/server-auth";
import { guestIdFromEmail } from "@/app/google-auth";
import { ADMIN_SESSION_COOKIE, createGuestSessionToken, GOOGLE_PENDING_COOKIE, GUEST_SESSION_COOKIE, GUEST_SESSION_MAX_AGE, guestDisplayName, guestPrincipal, isSecureRequest, sessionCookie, verifySignedFlowToken } from "@/app/session";
import { getRawDb } from "@/db";

export async function POST(request:Request) {
  const secure=isSecureRequest(request);
  const headers=new Headers({ "cache-control":"no-store" });
  const secret=getSessionSecret();
  const clearPending=() => headers.append("set-cookie",sessionCookie(GOOGLE_PENDING_COOKIE,"",0,secure));
  const pending=await verifySignedFlowToken((await cookies()).get(GOOGLE_PENDING_COOKIE)?.value,secret);
  if (!pending || pending.purpose !== "google-pending" || !pending.googleSub) {
    clearPending();
    return Response.json({ error:"Google認証の有効時間が切れました。同じGoogleアカウントで再度ログインしてください" },{ status:400,headers });
  }

  const db=getRawDb();
  const guestId=crypto.randomUUID();
  const email=guestPrincipal(guestId);
  const now=Date.now();
  // D1 batches are atomic. Only the first registration for a Google subject
  // inserts a player. Concurrent/retried requests read the same canonical identity.
  const [,,result]=await db.batch([
    db.prepare(`INSERT INTO users (email,display_name,role,status,created_at)
      SELECT ?,?,'player','approved',?
      WHERE NOT EXISTS (SELECT 1 FROM google_identities WHERE google_sub=?)
        AND NOT EXISTS (SELECT 1 FROM admin_google_identities WHERE google_sub=?)`)
      .bind(email,guestDisplayName(guestId),now,pending.googleSub,pending.googleSub),
    db.prepare(`INSERT INTO google_identities (google_sub,user_email,google_email,google_name,created_at,last_login_at)
      SELECT ?,?,?,?,?,?
      WHERE EXISTS (SELECT 1 FROM users WHERE email=? AND role='player')
        AND NOT EXISTS (SELECT 1 FROM google_identities WHERE google_sub=?)
        AND NOT EXISTS (SELECT 1 FROM admin_google_identities WHERE google_sub=?)`)
      .bind(pending.googleSub,email,pending.googleEmail ?? "",pending.googleName ?? "",now,now,email,pending.googleSub,pending.googleSub),
    db.prepare(`SELECT g.user_email AS userEmail FROM google_identities g
      JOIN users u ON u.email=g.user_email AND u.role='player'
      WHERE g.google_sub=? AND NOT EXISTS (SELECT 1 FROM admin_google_identities WHERE google_sub=?)`)
      .bind(pending.googleSub,pending.googleSub),
  ]);
  const registered=result.results[0] as { userEmail:string } | undefined;
  const registeredId=registered && guestIdFromEmail(registered.userEmail);
  if (!registeredId) {
    clearPending();
    return Response.json({ error:"Googleで続けるから再度ログインしてください" },{ status:409,headers });
  }
  const session=await createGuestSessionToken(registeredId,secret);
  clearPending();
  headers.append("set-cookie",sessionCookie(ADMIN_SESSION_COOKIE,"",0,secure));
  headers.append("set-cookie",sessionCookie(GUEST_SESSION_COOKIE,session,GUEST_SESSION_MAX_AGE,secure));
  const created=registeredId === guestId;
  return Response.json({ created },{ status:created ? 201 : 200,headers });
}
