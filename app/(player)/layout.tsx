import { Suspense } from "react";
import Startup from "../loading";
import { redirect } from "next/navigation";
import BottomNavigation from "../components/app/bottom-navigation";
import { AppDataProvider } from "../components/app/app-data-provider";
import { getMember } from "../server-auth";
import { getDashboardData } from "../server-dashboard";

export const dynamic = "force-dynamic";

export default function PlayerLayout({ children }: { children: React.ReactNode }) {
  return <Suspense fallback={<Startup/>}><PlayerSession>{children}</PlayerSession></Suspense>;
}

async function PlayerSession({ children }: { children: React.ReactNode }) {
  const member = await getMember();
  if (!member) redirect("/");
  const dashboard=await getDashboardData(member);
  return <AppDataProvider initialDashboard={dashboard}>
    <div className="player-app-shell">
      <BottomNavigation />
      <div className="player-scroll">{children}</div>
    </div>
  </AppDataProvider>;
}
