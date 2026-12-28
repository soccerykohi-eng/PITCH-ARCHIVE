import { requireAdmin } from "@/app/server-auth";
import { getParticipants } from "@/app/server-dashboard";

export async function GET() {
  const {member,response} = await requireAdmin();
  if (!member || response) return response;
  return Response.json({users:await getParticipants()}, {headers:{"cache-control":"private, no-store"}});
}
