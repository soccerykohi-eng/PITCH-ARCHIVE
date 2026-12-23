import { getImageStore } from "@/app/server-data";
import { getSessionIdentity } from "@/app/server-auth";
import { getRawDb } from "@/db";

export async function GET(request:Request,{ params }:{ params:Promise<{ id:string }> }) {
  const identity = await getSessionIdentity();
  if (!identity) return new Response(null, { status: 401 });
  const { id }=await params;
  const card=await getRawDb().prepare("SELECT image_key AS imageKey FROM cards WHERE id = ? AND EXISTS (SELECT 1 FROM users WHERE email=? AND status='approved')").bind(id,identity.email).first<{ imageKey:string }>();
  if (!card || card.imageKey.startsWith("/")) return new Response("Not found",{ status:404 });
  const url = new URL(request.url);
  const small = url.searchParams.get("size") === "small" && card.imageKey.endsWith(".preview.webp");
  const store = getImageStore();
  let object = await store.getWithMetadata<{ contentType?:string }>(card.imageKey + (small ? ".small" : ""), "arrayBuffer");
  if (small && !object.value)
    object = await store.getWithMetadata<{ contentType?:string }>(card.imageKey, "arrayBuffer");
  if (!object.value) return new Response("Not found",{ status:404 });
  const headers=new Headers({ "content-type":object.metadata?.contentType ?? "image/webp" });
  const version=url.searchParams.get("v");
  headers.set("cache-control",version === card.imageKey ? "private, max-age=31536000, immutable" : "private, max-age=3600");
  return new Response(object.value,{ headers });
}
