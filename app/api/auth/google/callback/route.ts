import { cookies } from "next/headers";
import { auditStatement } from "@/app/audit";
import { fetchGoogleIdentity, guestIdFromEmail } from "@/app/google-auth";
import { getSessionIdentity, getSessionSecret } from "@/app/server-auth";
import { ADMIN_SESSION_COOKIE, ADMIN_SESSION_MAX_AGE, createAdminSessionToken, createGuestSessionToken, createSignedFlowToken, GOOGLE_FLOW_MAX_AGE, GOOGLE_OAUTH_COOKIE, GOOGLE_PENDING_COOKIE, GUEST_SESSION_COOKIE, GUEST_SESSION_MAX_AGE, isSecureRequest, sessionCookie, verifySignedFlowToken } from "@/app/session";
import { getRawDb } from "@/db";

const ADMIN_EMAIL="admin@pitcharchive.local";
function redirect(request:Request,path:string,cookiesToSet:string[] = []) { const headers=new Headers({ location:new URL(path,request.url).toString(),"cache-control":"no-store" });for (const cookie of cookiesToSet) headers.append("set-cookie",cookie);return new Response(null,{ status:303,headers }); }

export async function GET(request:Request) {
  const progress = {stage:"L01"};
  try {
    return await completeLogin(request, progress);
  } catch (error) {
    const reason = loginFailure(progress.stage, error);
    console.error("Google callback failed", reason);
    // Never include OAuth codes, cookies or provider responses in errors.
    const secure = isSecureRequest(request);
    return redirect(request,`/?google=unavailable&reason=${reason}`,[
      sessionCookie(GOOGLE_OAUTH_COOKIE,"",0,secure),
      sessionCookie(GOOGLE_PENDING_COOKIE,"",0,secure),
    ]);
  }
}

function loginFailure(stage:string, error:unknown) {
  const message = error instanceof Error ? error.message : "";
  if (stage === "L04" || stage === "L05") {
    if (/exceeded.*limit|quota|daily limit/i.test(message)) return "L07";
    if (/no such (table|column)|has no column/i.test(message)) return "L08";
    if (/binding .*unavailable/i.test(message)) return "L09";
  }
  return stage;
}

async function completeLogin(request: Request, progress: {stage:string}) {
  const url=new URL(request.url);const secure=isSecureRequest(request);
  const clear=sessionCookie(GOOGLE_OAUTH_COOKIE,"",0,secure);
  if (url.searchParams.get("error")) return redirect(request,"/?google=cancelled",[clear]);
  const flow=await verifySignedFlowToken((await cookies()).get(GOOGLE_OAUTH_COOKIE)?.value,getSessionSecret());
  const clearPending=sessionCookie(GOOGLE_PENDING_COOKIE,"",0,secure);
  const state=url.searchParams.get("state") ?? "";const code=url.searchParams.get("code") ?? "";
  if (!flow || flow.purpose !== "google-oauth" || !flow.state || flow.state !== state || !flow.codeVerifier || !["login","link"].includes(flow.mode ?? "") || !code) return redirect(request,"/?google=invalid",[clear]);
  progress.stage = "L02";
  const google=await fetchGoogleIdentity(request,code,flow.codeVerifier,false,() => {
    progress.stage = "L03";
  });
  if (!google) return redirect(request,"/?google=failed",[clear]);
  progress.stage = "L04";
  const db=getRawDb();const now=Date.now();
  if (flow.mode === "link") {
    const identity=await getSessionIdentity();
    if (identity?.kind !== "guest" || identity.email !== flow.userEmail) return redirect(request,"/?google=invalid",[clear]);
    const adminIdentity=await db.prepare("SELECT 1 FROM admin_google_identities WHERE google_sub=?").bind(google.sub).first();
    if (adminIdentity) return redirect(request,"/?google=link-conflict",[clear]);
    const bySub=await db.prepare("SELECT user_email AS userEmail FROM google_identities WHERE google_sub=?").bind(google.sub).first<{ userEmail:string }>();
    const byUser=await db.prepare("SELECT google_sub AS googleSub FROM google_identities WHERE user_email=?").bind(identity.email).first<{ googleSub:string }>();
    if ((bySub && bySub.userEmail !== identity.email) || (byUser && byUser.googleSub !== google.sub)) return redirect(request,"/?google=link-conflict",[clear]);
    progress.stage = "L05";
    if (!bySub && !byUser) await db.batch([
      db.prepare("INSERT INTO google_identities (google_sub,user_email,google_email,google_name,created_at,last_login_at) VALUES (?,?,?,?,?,?)").bind(google.sub,identity.email,google.email,google.name,now,now),
      auditStatement(db,identity.email,"user.google_link","user",identity.email,"Googleアカウントを連携"),
    ]);
    return redirect(request,"/home",[clear]);
  }
  const adminIdentity=await db.prepare("SELECT admin_email AS adminEmail FROM admin_google_identities WHERE google_sub=?").bind(google.sub).first<{ adminEmail:string }>();
  if (adminIdentity?.adminEmail === ADMIN_EMAIL) {
    progress.stage = "L05";
    await db.batch([
      db.prepare("UPDATE admin_google_identities SET google_email=?,google_name=?,last_verified_at=? WHERE google_sub=?").bind(google.email,google.name,now,google.sub),
      auditStatement(db,ADMIN_EMAIL,"admin.login","admin",ADMIN_EMAIL,"共通Googleログインから運営ログイン"),
    ]);
    progress.stage = "L06";
    const session=await createAdminSessionToken(getSessionSecret());
    return redirect(request,"/home",[
      clear,
      sessionCookie(GUEST_SESSION_COOKIE,"",0,secure),
      sessionCookie(GOOGLE_PENDING_COOKIE,"",0,secure),
      sessionCookie(ADMIN_SESSION_COOKIE,session,ADMIN_SESSION_MAX_AGE,secure),
    ]);
  }
  const linked=await db.prepare("SELECT user_email AS userEmail FROM google_identities WHERE google_sub=?").bind(google.sub).first<{ userEmail:string }>();
  if (linked) {
    const guestId=guestIdFromEmail(linked.userEmail);
    if (!guestId) return redirect(request,"/?google=failed",[clear]);
    progress.stage = "L05";
    await db.prepare("UPDATE google_identities SET google_email=?,google_name=?,last_login_at=? WHERE google_sub=?").bind(google.email,google.name,now,google.sub).run();
    progress.stage = "L06";
    const session=await createGuestSessionToken(guestId,getSessionSecret());
    return redirect(request,"/home",[clear,clearPending,sessionCookie(ADMIN_SESSION_COOKIE,"",0,secure),sessionCookie(GUEST_SESSION_COOKIE,session,GUEST_SESSION_MAX_AGE,secure)]);
  }
  progress.stage = "L06";
  const pending=await createSignedFlowToken({ purpose:"google-pending",googleSub:google.sub,googleEmail:google.email,googleName:google.name },getSessionSecret());
  return redirect(request,"/?google=new",[clear,sessionCookie(GOOGLE_PENDING_COOKIE,pending,GOOGLE_FLOW_MAX_AGE,secure)]);
}
