import { requireApprovedMember } from "@/app/server-auth";

import { getCollections, publicCard } from "@/app/server-data";
import { getRawDb } from "@/db";
import type { SharedCard } from "@/app/types";

export const dynamic = "force-dynamic";

type UserRow = { email:string;displayName:string;avatarKey:string|null;lastActiveAt:number|null };
type FriendshipRow = { userAEmail:string;userBEmail:string;requestedBy:string;status:"pending"|"accepted" };
type TradeRow = { id:string;proposerEmail:string;recipientEmail:string;offeredCardId:string;requestedCardId:string;status:"pending"|"accepted"|"declined"|"cancelled";createdAt:number };
type CardRow = Omit<SharedCard,"imageUrl"> & { imageKey:string };

const FRIEND_ID_CHARS="23456789ABCDEFGHJKLMNPQRSTUVWXYZ";

function createFriendId() {
  const bytes=crypto.getRandomValues(new Uint8Array(8));
  return `PA-${Array.from(bytes,(byte) => FRIEND_ID_CHARS[byte%FRIEND_ID_CHARS.length]).join("")}`;
}

async function ensureFriendId(db:D1Database,email:string) {
  const current=await db.prepare("SELECT friend_id AS friendId FROM users WHERE email=?").bind(email).first<{ friendId:string|null }>();
  if (current?.friendId) return current.friendId;
  for (let attempt=0;attempt<5;attempt+=1) {
    const friendId=createFriendId();
    try {
      await db.prepare("UPDATE users SET friend_id=? WHERE email=? AND friend_id IS NULL").bind(friendId,email).run();
      const assigned=await db.prepare("SELECT friend_id AS friendId FROM users WHERE email=?").bind(email).first<{ friendId:string|null }>();
      if (assigned?.friendId) return assigned.friendId;
    } catch { /* A rare ID collision is retried. */ }
  }
  throw new Error("friend_id_assignment_failed");
}

function pair(first:string,second:string) {
  return first < second ? [first,second] as const : [second,first] as const;
}

async function getTradeCards(ids: string[]) {
  const cards = new Map<string, SharedCard>();
  if (!ids.length) return cards;
  const rows = await getRawDb().prepare(`SELECT id,name,position,country,team,rarity,series,image_key AS imageKey
    FROM cards WHERE id IN (SELECT value FROM json_each(?))`).bind(JSON.stringify([...new Set(ids)])).all<CardRow>();
  for (const card of rows.results) cards.set(card.id, publicCard(card));
  return cards;
}

// Evaluated within the same write transaction as creation or acceptance.
const eligible = `
  t.proposer_email<>t.recipient_email AND t.offered_card_id<>t.requested_card_id
  AND (SELECT COUNT(*) FROM users WHERE email IN (t.proposer_email,t.recipient_email) AND status='approved')=2
  AND EXISTS (SELECT 1 FROM friendships WHERE user_a_email=min(t.proposer_email,t.recipient_email)
    AND user_b_email=max(t.proposer_email,t.recipient_email) AND status='accepted')
  AND EXISTS (SELECT 1 FROM collection WHERE user_email=t.proposer_email AND card_id=t.offered_card_id AND quantity>0)
  AND EXISTS (SELECT 1 FROM collection WHERE user_email=t.recipient_email AND card_id=t.requested_card_id AND quantity>0)
  AND NOT EXISTS (SELECT 1 FROM collection WHERE user_email=t.proposer_email AND card_id=t.requested_card_id)
  AND NOT EXISTS (SELECT 1 FROM collection WHERE user_email=t.recipient_email AND card_id=t.offered_card_id)`;

export async function GET(request:Request) {
  const { member,response }=await requireApprovedMember();
  if (!member || response) return response;
  const db=getRawDb();
  if (new URL(request.url).searchParams.get("view") === "id") {
    return Response.json({ownFriendId:await ensureFriendId(db,member.email)}, {headers:{"Cache-Control":"private, no-store"}});
  }
  const [ownFriendId,friendshipsResult,tradesResult]: [string, {results:FriendshipRow[]}, {results:TradeRow[]}] = await Promise.all([
    ensureFriendId(db,member.email),
    db.prepare(`SELECT user_a_email AS userAEmail,user_b_email AS userBEmail,requested_by AS requestedBy,status FROM friendships WHERE user_a_email=? OR user_b_email=? ORDER BY updated_at DESC`).bind(member.email,member.email).all<FriendshipRow>(),
    db.prepare(`SELECT id,proposer_email AS proposerEmail,recipient_email AS recipientEmail,offered_card_id AS offeredCardId,requested_card_id AS requestedCardId,status,created_at AS createdAt FROM trades WHERE (proposer_email=?1 OR recipient_email=?2)
      AND (status='pending' OR id IN (SELECT id FROM trades WHERE (proposer_email=?1 OR recipient_email=?2)
        AND status<>'pending' ORDER BY updated_at DESC,id DESC LIMIT 10))
      ORDER BY updated_at DESC,id DESC`).bind(member.email,member.email).all<TradeRow>(),
  ]);
  const relatedEmails=Array.from(new Set([
    ...friendshipsResult.results.map((friendship) => friendship.userAEmail === member.email ? friendship.userBEmail : friendship.userAEmail),
    ...tradesResult.results.map((trade) => trade.proposerEmail === member.email ? trade.recipientEmail : trade.proposerEmail),
  ]));
  const usersResult: {results:UserRow[]} = relatedEmails.length
    ? await db.prepare(`SELECT email,display_name AS displayName,avatar_key AS avatarKey,last_seen_at AS lastActiveAt FROM users WHERE status='approved' AND email IN (SELECT value FROM json_each(?))`).bind(JSON.stringify(relatedEmails)).all<UserRow>()
    : { results:[] as UserRow[] };
  // Only a hint for brief, in-memory reuse of the card lists. Always check
  // access, relationships, account and trade state before skipping card reads.
  const snapshot = JSON.stringify([member.email, ownFriendId, friendshipsResult.results,
    tradesResult.results, usersResult.results.map(u => [u.email,u.displayName,u.avatarKey])]);
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(snapshot));
  const version = btoa(String.fromCharCode(...new Uint8Array(hash)));
  const headers = {"Cache-Control":"private, no-store", "X-Social-Version":version};
  if (request.headers.get("X-Social-Version") === version) {
    return new Response(null, {status:204, headers});
  }
  const names=new Map(usersResult.results.map((user) => [user.email,user.displayName]));
  const avatars=new Map(usersResult.results.map((user) => [user.email,user.avatarKey ? `/api/avatar/${encodeURIComponent(user.avatarKey)}` : null]));
  const relationships=new Map<string,{ status:"pending"|"accepted";direction:"incoming"|"outgoing"|"friend" }>();
  for (const friendship of friendshipsResult.results) {
    const other=friendship.userAEmail === member.email ? friendship.userBEmail : friendship.userAEmail;
    relationships.set(other,{ status:friendship.status,direction:friendship.status === "accepted" ? "friend" : friendship.requestedBy === member.email ? "outgoing" : "incoming" });
  }
  const people=usersResult.results.flatMap(({ avatarKey,...user }) => {
    const relationship=relationships.get(user.email)?.direction;
    return relationship ? [{ ...user,avatarUrl:avatarKey ? `/api/avatar/${encodeURIComponent(avatarKey)}` : null,relationship }] : [];
  });
  const friendPeople=people.filter((person) => person.relationship === "friend");
  const [collections, tradeCards, showcase] = await Promise.all([
    getCollections(friendPeople.map(person => person.email)),
    getTradeCards(tradesResult.results.flatMap(trade => [trade.offeredCardId, trade.requestedCardId])),
    db.prepare(`SELECT owner,id FROM (
      SELECT s.user_email AS owner,s.card_id AS id,
        ROW_NUMBER() OVER (PARTITION BY s.user_email ORDER BY s.sort_order,s.card_id) AS slot
      FROM card_showcase s JOIN collection c ON c.user_email=s.user_email AND c.card_id=s.card_id
      WHERE c.quantity>0 AND s.user_email IN (SELECT value FROM json_each(?))
    ) WHERE slot<=3 ORDER BY slot`).bind(JSON.stringify(friendPeople.map(p=>p.email))).all<{owner:string;id:string}>(),
  ]);
  const featured = new Map<string, string[]>();
  for (const {owner,id} of showcase.results) {
    if (!featured.has(owner)) featured.set(owner, []);
    featured.get(owner)!.push(id);
  }
  const friends=friendPeople.map(person => ({
    ...person,
    showcase: featured.get(person.email) ?? [],
    cards: collections.get(person.email) ?? [],
  }))
    .sort((first,second) => (second.lastActiveAt ?? 0)-(first.lastActiveAt ?? 0));
  const trades=tradesResult.results.map(trade => {
    const incoming=trade.recipientEmail === member.email;
    const otherEmail=incoming ? trade.proposerEmail : trade.recipientEmail;
    const offeredCard=tradeCards.get(trade.offeredCardId) ?? null;
    const requestedCard=tradeCards.get(trade.requestedCardId) ?? null;
    return { ...trade,direction:incoming ? "incoming" : "outgoing",otherEmail,otherName:names.get(otherEmail) ?? "参加者",otherAvatarUrl:avatars.get(otherEmail) ?? null,offeredCard,requestedCard };
  });
  return Response.json({ ownFriendId,people,friends,trades }, {headers});
}

export async function POST(request:Request) {
  const { member,response }=await requireApprovedMember();
  if (!member || response) return response;
  const body=await request.json().catch(() => null) as { action?:string;friendId?:string;targetEmail?:string;tradeId?:string;offeredCardId?:string;requestedCardId?:string } | null;
  const action=String(body?.action ?? "");
  let targetEmail=String(body?.targetEmail ?? "").trim().toLowerCase();
  const db=getRawDb();
  const now=Date.now();

  if (action.startsWith("friend.")) {
    if (action === "friend.request") {
      const friendId=String(body?.friendId ?? "").trim().toUpperCase();
      if (!/^PA-[2-9A-HJ-NP-Z]{8}$/.test(friendId)) return Response.json({ error:"フレンドIDを確認してください" },{ status:400 });
      const targetById=await db.prepare("SELECT email FROM users WHERE friend_id=? AND status='approved'").bind(friendId).first<{ email:string }>();
      if (!targetById) return Response.json({ error:"フレンドIDが見つかりません" },{ status:404 });
      targetEmail=targetById.email;
    }
    if (!targetEmail || targetEmail === member.email) return Response.json({ error:"参加者を確認してください" },{ status:400 });
    const target=await db.prepare("SELECT email FROM users WHERE email=? AND status='approved'").bind(targetEmail).first();
    if (!target) return Response.json({ error:"参加者が見つかりません" },{ status:404 });
    const [userA,userB]=pair(member.email,targetEmail);
    if (action === "friend.request") {
      const existing=await db.prepare("SELECT status FROM friendships WHERE user_a_email=? AND user_b_email=?").bind(userA,userB).first();
      if (existing) return Response.json({ error:"すでに申請またはフレンド登録されています" },{ status:409 });
      await db.prepare("INSERT INTO friendships (user_a_email,user_b_email,requested_by,status,created_at,updated_at) VALUES (?,?,?,'pending',?,?)").bind(userA,userB,member.email,now,now).run();
      return Response.json({ ok:true });
    }
    if (action === "friend.accept") {
      const pending=await db.prepare("SELECT requested_by FROM friendships WHERE user_a_email=? AND user_b_email=? AND status='pending'").bind(userA,userB).first<{ requested_by:string }>();
      if (!pending || pending.requested_by !== targetEmail) return Response.json({ error:"承認できる申請がありません" },{ status:409 });
      await db.prepare("UPDATE friendships SET status='accepted',updated_at=? WHERE user_a_email=? AND user_b_email=?").bind(now,userA,userB).run();
      return Response.json({ ok:true });
    }
    if (action === "friend.decline" || action === "friend.remove") {
      const statements=[
        db.prepare("DELETE FROM friendships WHERE user_a_email=? AND user_b_email=?").bind(userA,userB),
        db.prepare("UPDATE trades SET status='cancelled',updated_at=? WHERE status='pending' AND ((proposer_email=? AND recipient_email=?) OR (proposer_email=? AND recipient_email=?))").bind(now,member.email,targetEmail,targetEmail,member.email),
      ];
      await db.batch(statements);
      return Response.json({ ok:true });
    }
  }

  if (action === "trade.create") {
    const offeredCardId=String(body?.offeredCardId ?? "");
    const requestedCardId=String(body?.requestedCardId ?? "");
    if (!targetEmail || !offeredCardId || !requestedCardId || offeredCardId === requestedCardId) return Response.json({ error:"交換するカードを確認してください" },{ status:400 });
    const result=await db.prepare(`INSERT INTO trades
      (id,proposer_email,recipient_email,offered_card_id,requested_card_id,status,created_at,updated_at)
      SELECT ?,t.proposer_email,t.recipient_email,t.offered_card_id,t.requested_card_id,'pending',?,?
      FROM (SELECT ? AS proposer_email,? AS recipient_email,? AS offered_card_id,? AS requested_card_id) t
      WHERE ${eligible} AND NOT EXISTS (SELECT 1 FROM trades old WHERE old.status='pending' AND (
        (old.proposer_email=t.proposer_email AND old.recipient_email=t.recipient_email
          AND old.offered_card_id=t.offered_card_id AND old.requested_card_id=t.requested_card_id)
        OR (old.proposer_email=t.recipient_email AND old.recipient_email=t.proposer_email
          AND old.offered_card_id=t.requested_card_id AND old.requested_card_id=t.offered_card_id)))`)
      .bind(crypto.randomUUID(),now,now,member.email,targetEmail,offeredCardId,requestedCardId).run();
    if (!result.meta.changes) return Response.json({error:"申請済みか、フレンドまたはカードの状況が変わっています"},{status:409});
    return Response.json({ok:true});
  }

  const tradeId=String(body?.tradeId ?? "");
  if (action === "trade.accept") {
    const trade=await db.prepare(`SELECT proposer_email AS proposerEmail,recipient_email AS recipientEmail,
      offered_card_id AS offeredCardId,requested_card_id AS requestedCardId FROM trades
      WHERE id=? AND recipient_email=? AND status='pending'`).bind(tradeId,member.email).first<TradeRow>();
    if (!trade) return Response.json({error:"承認できる交換申請がありません"},{status:409});
    const {proposerEmail:a,recipientEmail:b,offeredCardId:x,requestedCardId:y}=trade;
    // The receipt exists only if this batch won the pending trade. Every transfer
    // is gated by this unique receipt. Any failure rolls back the entire D1 batch.
    const receipt=crypto.randomUUID();
    const won="EXISTS (SELECT 1 FROM audit_logs WHERE id=?)";
    const give=(owner:string,card:string)=>[
      db.prepare(`DELETE FROM card_showcase WHERE user_email=? AND card_id=? AND ${won}
        AND EXISTS (SELECT 1 FROM collection WHERE user_email=? AND card_id=? AND quantity=1)`)
        .bind(owner,card,receipt,owner,card),
      db.prepare(`DELETE FROM collection WHERE user_email=? AND card_id=? AND quantity=1 AND ${won}`).bind(owner,card,receipt),
      db.prepare(`UPDATE collection SET quantity=quantity-1 WHERE user_email=? AND card_id=? AND quantity>1 AND ${won}`).bind(owner,card,receipt),
    ];
    const receive=(owner:string,card:string)=>db.prepare(`INSERT INTO collection
      (user_email,card_id,quantity,source_pack_id,acquired_at) SELECT ?,?,1,NULL,? WHERE ${won}`).bind(owner,card,now,receipt);
    const [claim]=await db.batch([
      db.prepare(`INSERT INTO audit_logs (id,actor_email,action,target_type,target_id,detail,created_at)
        SELECT ?,?,'trade.accept','trade',t.id,?,? FROM trades t WHERE t.id=? AND t.status='pending'
        AND t.proposer_email=? AND t.recipient_email=? AND t.offered_card_id=? AND t.requested_card_id=? AND ${eligible}`)
        .bind(receipt,b,`${x} ⇄ ${y}`,now,tradeId,a,b,x,y),
      db.prepare(`UPDATE trades SET status=CASE WHEN ${won} THEN 'accepted' ELSE 'cancelled' END,updated_at=?
        WHERE id=? AND recipient_email=? AND status='pending'`).bind(receipt,now,tradeId,b),
      ...give(a,x), ...give(b,y), receive(a,y), receive(b,x),
      db.prepare(`UPDATE trades AS t SET status='cancelled',updated_at=? WHERE status='pending' AND ${won}
        AND (t.proposer_email IN (?,?) OR t.recipient_email IN (?,?))
        AND (t.offered_card_id IN (?,?) OR t.requested_card_id IN (?,?))
        AND NOT (${eligible})`).bind(now,receipt,a,b,a,b,x,y,x,y),
    ]);
    if (!claim.meta.changes) return Response.json({error:"交換条件が変わったため成立しませんでした"},{status:409});
    return Response.json({ok:true});
  }
  if (action === "trade.decline" || action === "trade.cancel") {
    const ownerColumn=action === "trade.decline" ? "recipient_email" : "proposer_email";
    const nextStatus=action === "trade.decline" ? "declined" : "cancelled";
    const result=await db.prepare(`UPDATE trades SET status=?,updated_at=? WHERE id=? AND ${ownerColumn}=? AND status='pending'`)
      .bind(nextStatus,now,tradeId,member.email).run();
    if (!result.meta.changes) return Response.json({error:"操作できる交換申請がありません"},{status:409});
    return Response.json({ok:true});
  }
  return Response.json({error:"操作を確認してください"},{status:400});
}
