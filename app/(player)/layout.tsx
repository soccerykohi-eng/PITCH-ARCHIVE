import { Suspense } from "react";
import Startup from "../loading";
import { headers } from "next/headers";
import AccountGateway, { ServiceUnavailable } from "../account-gateway";
import { isLineBrowser } from "../line-browser";
import BottomNavigation from "../components/app/bottom-navigation";
import { AppDataProvider } from "../components/app/app-data-provider";
import { getMember } from "../server-auth";
import { getDashboardData } from "../server-dashboard";

export const dynamic = "force-dynamic";

export default function PlayerLayout({ children }: { children: React.ReactNode }) {
  return <Suspense fallback={<Startup/>}><PlayerSession>{children}</PlayerSession></Suspense>;
}

async function PlayerSession({ children }: { children: React.ReactNode }) {
  try {
    return await playerPage(children);
  } catch (error) {
    const limited = error instanceof Error && /exceeded.*limit|quota|daily limit/i.test(error.message);
    console.error(limited ? "D1 usage limit during startup" : "Startup data unavailable");
    return <ServiceUnavailable limited={limited} />;
  }
}

async function playerPage(children:React.ReactNode) {
  const member = await getMember();
  // A redirect inside the streamed Suspense boundary can leave a blank page.
  if (!member) {
    const inLine = isLineBrowser((await headers()).get("user-agent"));
    return <AccountGateway google="" inLine={inLine} />;
  }
  const dashboard=await getDashboardData(member);
  return <AppDataProvider initialDashboard={dashboard}>
    <div className="player-app-shell">
      <BottomNavigation />
      <div className="player-scroll">{children}</div>
    </div>
  </AppDataProvider>;
}
