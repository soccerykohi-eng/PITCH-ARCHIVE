import type { SharedCard } from "./types";

export type Trade = {
  id: string;
  direction: "incoming" | "outgoing";
  otherEmail: string;
  otherName: string;
  otherAvatarUrl: string | null;
  status: "pending" | "accepted" | "declined" | "cancelled";
  createdAt: number;
  offeredCard: SharedCard | null;
  requestedCard: SharedCard | null;
};
export type TradeTab = "incoming" | "outgoing" | "history";

export function tradeCardSides(trade: Trade) {
  return trade.direction === "incoming"
    ? { give: trade.requestedCard, receive: trade.offeredCard }
    : { give: trade.offeredCard, receive: trade.requestedCard };
}

export function tradeSections(trades: Trade[]): Record<TradeTab, Trade[]> {
  return {
    incoming: trades.filter(t => t.status === "pending" && t.direction === "incoming"),
    outgoing: trades.filter(t => t.status === "pending" && t.direction === "outgoing"),
    history: trades.filter(t => t.status !== "pending").slice(0, 10),
  };
}
