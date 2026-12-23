import AccountGateway from "./account-gateway";
import { getSessionIdentity } from "./server-auth";
import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

export default async function Home({ searchParams }:{ searchParams:Promise<{ google?:string }> }) {
  const identity=await getSessionIdentity();
  if (!identity) return <AccountGateway google={(await searchParams).google ?? ""} />;
  redirect("/home");
}
