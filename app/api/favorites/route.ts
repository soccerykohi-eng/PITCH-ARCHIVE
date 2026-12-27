import { requireApprovedMember } from "@/app/server-auth";
import { changeFavorites, favoriteIds, favoriteList, setHomeFavorites } from "@/app/favorites";
import { getRawDb } from "@/db";

const headers = { "cache-control": "private, no-store" };
export const dynamic = "force-dynamic";

export async function GET() {
  const { member, response } = await requireApprovedMember();
  if (!member || response) return response;
  const rows = await favoriteList(getRawDb(), member.email).all();
  return Response.json({ account: member.email, ids: favoriteIds(rows.results) }, { headers });
}

function validId(id: unknown): id is string {
  return typeof id === "string" && id.length > 0 && id.length <= 512;
}

export async function PUT(request: Request) {
  const { member, response } = await requireApprovedMember();
  if (!member || response) return response;
  const body = await request.json().catch(() => null) as {
    account?: unknown; id?: unknown; favorite?: unknown; importIds?: unknown; homeIds?: unknown;
  } | null;
  // A stale tab may still display the previous account after another tab logs in.
  if (body?.account !== member.email) {
    return Response.json({ error: "ログイン中のアカウントを確認してください" }, { status: 409, headers });
  }
  const db = getRawDb();
  if ("homeIds" in body) {
    const ids = body.homeIds;
    if (!Array.isArray(ids) || !ids.length || ids.length > 3 || !ids.every(validId) || new Set(ids).size !== ids.length) {
      return Response.json({ error: "表示するカードを確認してください" }, { status: 400, headers });
    }
    const [, rows] = await db.batch<Record<string, unknown>>([setHomeFavorites(db, member.email, ids), favoriteList(db, member.email)]);
    const saved = favoriteIds(rows.results);
    if (ids.some((id, index) => saved[index] !== id)) {
      return Response.json({ error: "お気に入りが変更されました。選び直してください" }, { status: 409, headers });
    }
    return Response.json({ account: member.email, ids: saved }, { headers });
  }
  const change = Array.isArray(body.importIds) && body.importIds.length <= 500 && body.importIds.every(validId)
    ? { importIds: [...new Set<string>(body.importIds)] }
    : validId(body.id) && typeof body.favorite === "boolean" ? { id: body.id, favorite: body.favorite } : null;
  if (!change) return Response.json({ error: "カードを確認してください" }, { status: 400, headers });
  const [, rows] = await db.batch<Record<string, unknown>>([changeFavorites(db, member.email, change), favoriteList(db, member.email)]);
  const ids = favoriteIds(rows.results);
  if ("id" in change && change.favorite && !ids.includes(change.id)) {
    return Response.json({ error: "所持しているカードのみ登録できます" }, { status: 409, headers });
  }
  return Response.json({ account: member.email, ids }, { headers });
}
