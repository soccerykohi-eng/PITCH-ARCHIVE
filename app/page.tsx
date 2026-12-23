import AccountGateway from "./account-gateway";
import { getMember, getSessionSecret } from "./server-auth";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { isLineBrowser } from "./line-browser";
import { getRawDb } from "@/db";
import { GOOGLE_PENDING_COOKIE, verifySignedFlowToken } from "./session";

export const dynamic = "force-dynamic";

export default async function Home({ searchParams }:{ searchParams:Promise<{ google?:string }> }) {
  const google=(await searchParams).google ?? "";
  const inLine=isLineBrowser((await headers()).get("user-agent"));
  if (inLine && google === "browser") return <AccountGateway google="" inLine />;
  const member=await getMember();
  if (member) redirect("/home");
  // A shared URL such as /?google=new must never stand in for a verified registration.
  if (google === "new" && !inLine) {
    const pending=await verifySignedFlowToken((await cookies()).get(GOOGLE_PENDING_COOKIE)?.value,getSessionSecret());
    if (pending?.purpose !== "google-pending" || !pending.googleSub) return <AccountGateway google="expired" />;
    const registered=await getRawDb().prepare(`SELECT 1 FROM google_identities WHERE google_sub=?
      UNION ALL SELECT 1 FROM admin_google_identities WHERE google_sub=? LIMIT 1`)
      .bind(pending.googleSub,pending.googleSub).first();
    return <AccountGateway google={registered ? "registered" : "new"} />;
  }
  return <AccountGateway google={google} inLine={inLine} />;
}
