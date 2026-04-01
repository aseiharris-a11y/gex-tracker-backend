import {
  type Setting, type InsertSetting, settings,
  type GexSnapshot, type InsertGexSnapshot, gexSnapshots,
  type PushSubscription, type InsertPushSubscription, pushSubscriptions,
} from "@shared/schema";
import { drizzle } from "drizzle-orm/better-sqlite3";
import Database from "better-sqlite3";
import { eq, desc, and } from "drizzle-orm";

const sqlite = new Database("data.db");
sqlite.pragma("journal_mode = WAL");

export const db = drizzle(sqlite);

// Ensure push_subscriptions table exists (manual migration for new table)
sqlite.exec(`
  CREATE TABLE IF NOT EXISTS push_subscriptions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    endpoint TEXT NOT NULL UNIQUE,
    keys TEXT NOT NULL,
    created_at TEXT NOT NULL
  )
`);

export interface IStorage {
  getSetting(key: string): Promise<Setting | undefined>;
  upsertSetting(key: string, value: string): Promise<Setting>;
  saveSnapshot(snapshot: InsertGexSnapshot): Promise<GexSnapshot>;
  getSnapshots(symbol: string, limit?: number): Promise<GexSnapshot[]>;
  getSnapshotByDate(symbol: string, date: string): Promise<GexSnapshot | undefined>;
  // Push subscriptions
  savePushSubscription(sub: InsertPushSubscription): Promise<PushSubscription>;
  getPushSubscription(endpoint: string): Promise<PushSubscription | undefined>;
  getAllPushSubscriptions(): Promise<PushSubscription[]>;
  deletePushSubscription(endpoint: string): Promise<void>;
}

export class DatabaseStorage implements IStorage {
  async getSetting(key: string): Promise<Setting | undefined> {
    return db.select().from(settings).where(eq(settings.key, key)).get();
  }

  async upsertSetting(key: string, value: string): Promise<Setting> {
    const existing = db.select().from(settings).where(eq(settings.key, key)).get();
    if (existing) {
      db.update(settings).set({ value }).where(eq(settings.key, key)).run();
      return db.select().from(settings).where(eq(settings.key, key)).get()!;
    }
    return db.insert(settings).values({ key, value }).returning().get();
  }

  async saveSnapshot(snapshot: InsertGexSnapshot): Promise<GexSnapshot> {
    // Check if we already have a snapshot for this symbol+date
    const existing = db.select().from(gexSnapshots)
      .where(and(
        eq(gexSnapshots.symbol, snapshot.symbol),
        eq(gexSnapshots.snapshotDate, snapshot.snapshotDate)
      )).get();
    
    if (existing) {
      db.update(gexSnapshots).set({
        netGex: snapshot.netGex,
        gammaFlip: snapshot.gammaFlip,
        underlyingPrice: snapshot.underlyingPrice,
        data: snapshot.data,
        createdAt: snapshot.createdAt,
      }).where(eq(gexSnapshots.id, existing.id)).run();
      return db.select().from(gexSnapshots).where(eq(gexSnapshots.id, existing.id)).get()!;
    }
    return db.insert(gexSnapshots).values(snapshot).returning().get();
  }

  async getSnapshots(symbol: string, limit = 30): Promise<GexSnapshot[]> {
    return db.select().from(gexSnapshots)
      .where(eq(gexSnapshots.symbol, symbol))
      .orderBy(desc(gexSnapshots.snapshotDate))
      .limit(limit)
      .all();
  }

  async getSnapshotByDate(symbol: string, date: string): Promise<GexSnapshot | undefined> {
    return db.select().from(gexSnapshots)
      .where(and(
        eq(gexSnapshots.symbol, symbol),
        eq(gexSnapshots.snapshotDate, date)
      )).get();
  }

  // ─── Push subscription CRUD ─────────────────────────────────────────────────

  async savePushSubscription(sub: InsertPushSubscription): Promise<PushSubscription> {
    const existing = db.select().from(pushSubscriptions)
      .where(eq(pushSubscriptions.endpoint, sub.endpoint)).get();
    if (existing) {
      db.update(pushSubscriptions).set({ keys: sub.keys, createdAt: sub.createdAt })
        .where(eq(pushSubscriptions.endpoint, sub.endpoint)).run();
      return db.select().from(pushSubscriptions)
        .where(eq(pushSubscriptions.endpoint, sub.endpoint)).get()!;
    }
    return db.insert(pushSubscriptions).values(sub).returning().get();
  }

  async getPushSubscription(endpoint: string): Promise<PushSubscription | undefined> {
    return db.select().from(pushSubscriptions)
      .where(eq(pushSubscriptions.endpoint, endpoint)).get();
  }

  async getAllPushSubscriptions(): Promise<PushSubscription[]> {
    return db.select().from(pushSubscriptions).all();
  }

  async deletePushSubscription(endpoint: string): Promise<void> {
    db.delete(pushSubscriptions).where(eq(pushSubscriptions.endpoint, endpoint)).run();
  }
}

export const storage = new DatabaseStorage();
