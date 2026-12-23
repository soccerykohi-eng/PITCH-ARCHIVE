import { env } from "cloudflare:workers";
import { cookies } from "next/headers";
import { getRawDb } from "@/db";
import {
  ADMIN_SESSION_COOKIE,
  GUEST_SESSION_COOKIE,
  guestDisplayName,
  guestPrincipal,
  verifyAdminSessionToken,
  verifyGuestSessionToken,
} from "./session";

export type AppMember = {
  email:string;
  displayName:string;
  avatarUrl:string | null;
  role:"admin" | "player";
  status:"pending" | "approved" | "suspended";
  points:number;
};

type RuntimeEnv = { SESSION_SECRET?:string;ADMIN_ACCESS_KEY?:string;GOOGLE_CLIENT_ID?:string;GOOGLE_CLIENT_SECRET?:string };

type SessionIdentity =
  | { kind:"guest";email:string;displayName:string }
  | { kind:"admin";email:string;displayName:string };

export function getSessionSecret() {
  return String((env as unknown as RuntimeEnv).SESSION_SECRET ?? "");
}

export function getAdminAccessKey() {
  return String((env as unknown as RuntimeEnv).ADMIN_ACCESS_KEY ?? "");
}

export function getGoogleClient() {
  const runtime=env as unknown as RuntimeEnv;
  return { clientId:String(runtime.GOOGLE_CLIENT_ID ?? ""),clientSecret:String(runtime.GOOGLE_CLIENT_SECRET ?? "") };
}

export async function getSessionIdentity():Promise<SessionIdentity | null> {
  const secret=getSessionSecret();
  if (!secret) return null;
  const cookieStore=await cookies();
  if (await verifyAdminSessionToken(cookieStore.get(ADMIN_SESSION_COOKIE)?.value,secret)) {
    return { kind:"admin",email:"admin@pitcharchive.local",displayName:"PITCH ARCHIVE ADMIN" };
  }
  const guestId=await verifyGuestSessionToken(cookieStore.get(GUEST_SESSION_COOKIE)?.value,secret);
  return guestId ? { kind:"guest",email:guestPrincipal(guestId),displayName:guestDisplayName(guestId) } : null;
}

export async function getMember(): Promise<AppMember | null> {
  const identity = await getSessionIdentity();
  if (!identity) return null;
  const isAdmin = identity.kind === "admin";
  const db = getRawDb();
  const now = Date.now();
  const [, result] = await db.batch([
    // A session is proof of identity, not permission to create or revive a user.
    db.prepare("UPDATE users SET last_seen_at=? WHERE email=? AND role=? AND (last_seen_at IS NULL OR last_seen_at < ?)")
      .bind(now, identity.email, isAdmin ? "admin" : "player", now - 60000),
    db.prepare("SELECT email, display_name AS displayName, avatar_key AS avatarKey, role, status, points FROM users WHERE email=? AND role=?")
      .bind(identity.email, isAdmin ? "admin" : "player"),
  ]);
  const member = result.results[0] as (Omit<AppMember,"avatarUrl"> & { avatarKey:string | null }) | undefined;
  return member ? { email:member.email,displayName:member.displayName,avatarUrl:member.avatarKey ? `/api/avatar/${encodeURIComponent(member.avatarKey)}` : null,role:member.role,status:member.status,points:member.points } : null;
}

export async function requireMember() {
  const member = await getMember();
  if (!member) return { member:null,response:Response.json({ error:"有効なセッションが必要です" },{ status:401 }) };
  return { member,response:null };
}

export async function requireApprovedMember() {
  const result = await requireMember();
  if (!result.member || result.response) return result;
  if (result.member.status !== "approved") return { member:result.member,response:Response.json({ error:"このセッションは利用できません" },{ status:403 }) };
  return result;
}

export async function requireAdmin() {
  const identity=await getSessionIdentity();
  if (identity?.kind !== "admin") return { member:null,response:Response.json({ error:"運営専用です" },{ status:403 }) };
  const result = await requireApprovedMember();
  if (!result.member || result.response) return result;
  if (result.member.role !== "admin") return { member:result.member,response:Response.json({ error:"運営専用です" },{ status:403 }) };
  return result;
}
