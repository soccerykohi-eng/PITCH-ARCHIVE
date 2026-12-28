import { env } from "cloudflare:workers";
import { requireAdmin } from "@/app/server-auth";
import { getRawDb } from "@/db";
import migration from "../../../../drizzle/0023_dashboard_indexes.sql?raw";

const headers = {"cache-control":"private, no-store"};
const indexes = migration.split("--> statement-breakpoint").map(sql=>sql.trim());
const names = indexes.map(sql=>sql.match(/EXISTS `([a-z_]+)`/)![1]);
type Usage = {day:string; read:number; written:number; checked:number};
let cached:Usage | undefined;

async function dailyUsage() {
  const {CF_ANALYTICS_ACCOUNT_ID:accountTag,CF_ANALYTICS_TOKEN:token} =
    env as unknown as {CF_ANALYTICS_ACCOUNT_ID?:string;CF_ANALYTICS_TOKEN?:string};
  if (!accountTag || !token) return "unconfigured";
  const day = new Date().toISOString().slice(0,10);
  if (cached?.day === day && Date.now()-cached.checked < 300_000) return cached;
  const res = await fetch("https://api.cloudflare.com/client/v4/graphql",{
    method:"POST",signal:AbortSignal.timeout(6000),
    headers:{"Content-Type":"application/json",Authorization:"Bearer "+token},
    body:JSON.stringify({
      query:`query Daily($accountTag: string!, $day: Date!) {
        viewer { accounts(filter:{accountTag:$accountTag}) {
          d1AnalyticsAdaptiveGroups(limit:1,filter:{date:$day}) {
            sum { rowsRead rowsWritten }
          }
        } }
      }`,
      variables:{accountTag,day},
    }),
  });
  if (!res.ok) return "error";
  const result = await res.json() as {errors?:unknown[];data?:{viewer:{accounts:{d1AnalyticsAdaptiveGroups:{sum:{rowsRead:number;rowsWritten:number}}[]}[]}}};
  const sum = result.data?.viewer.accounts[0]?.d1AnalyticsAdaptiveGroups[0]?.sum;
  if (result.errors?.length || !sum || !Number.isFinite(sum.rowsRead) || !Number.isFinite(sum.rowsWritten)) return "error";
  cached={day,read:sum.rowsRead,written:sum.rowsWritten,checked:Date.now()};
  if (sum.rowsRead>=4_000_000 || sum.rowsWritten>=80_000)
    console.warn("D1 daily usage above 80% of free allowance",cached);
  return cached;
}

export async function GET() {
  const {member,response}=await requireAdmin();
  if (!member || response) return response;
  const db=getRawDb();
  const [usage, count]=await Promise.all([
    dailyUsage().catch(()=>"error"),
    db.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE type='index' AND name IN (SELECT value FROM json_each(?))")
      .bind(JSON.stringify(names)).first<{n:number}>(),
  ]);
  return Response.json({usage,ready:count?.n===names.length},{headers});
}

export async function POST(request:Request) {
  if (request.headers.get("X-Install-Indexes")!=="0023") return new Response(null,{status:400});
  const {member,response}=await requireAdmin();
  if (!member || response) return response;
  const db=getRawDb();
  await db.batch(indexes.map(sql=>db.prepare(sql)));
  return Response.json({ok:true},{headers});
}
