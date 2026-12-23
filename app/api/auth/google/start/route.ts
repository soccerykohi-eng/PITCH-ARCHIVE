import { beginGoogleOAuth } from "@/app/google-auth";
import { getMember, getSessionIdentity } from "@/app/server-auth";
import { isLineBrowser } from "@/app/line-browser";
import { GOOGLE_PENDING_COOKIE, isSecureRequest, sessionCookie } from "@/app/session";

export async function GET(request:Request) {
  const mode=new URL(request.url).searchParams.get("mode") === "link" ? "link" : "login";
  if (isLineBrowser(request.headers.get("user-agent")))
    return new Response(null,{ status:303,headers:{ location:new URL("/?google=browser",request.url).toString(),"cache-control":"no-store" } });
  const identity=await getSessionIdentity();
  if (mode === "link" && (identity?.kind !== "guest" || !(await getMember()))) return Response.json({ error:"プレイヤーセッションが必要です" },{ status:401 });
  const flow=await beginGoogleOAuth(request,{ mode,userEmail:mode === "link" ? identity?.email : undefined });
  if (!flow) return Response.json({ error:"Googleログイン設定が利用できません" },{ status:503 });
  const headers=new Headers({ location:flow.url,"cache-control":"no-store" });
  headers.append("set-cookie",flow.cookie);
  headers.append("set-cookie",sessionCookie(GOOGLE_PENDING_COOKIE,"",0,isSecureRequest(request)));
  return new Response(null,{ status:302,headers });
}
