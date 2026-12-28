import type { PackView, SessionView, SharedCard } from "./types";

export type DashboardUser = SessionView & {
  createdAt: number;
  points: number;
  lastSeenAt: number | null;
  googleLinked: number;
  cardCount: number;
  packOpeningCount: number;
  friendCount: number;
  tradeCount: number;
};

export type Dashboard = {
  requests?:number; trades?:number;
  gifts?:{id:string;amount:number;message:string;claimed:number|null;created:number}[];
  session: SessionView;
  packs: PackView[];
  collection: SharedCard[];
  favorites?: string[];
  users: DashboardUser[];
  adminCounts?: {players:number; pending:number};
};
