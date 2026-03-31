import {
  type Setting, type InsertSetting, settings,
  type GexSnapshot, type InsertGexSnapshot, gexSnapshots,
} from "@shared/schema";
import { drizzle } from "drizzle-orm/better-sqlite3";
import Database from "better-sqlite3";
import { eq, desc, and } from "drizzle-orm";

const sqlite = new Database("data.db");
sqlite.pragma("journal_mode = WAL");

export const db = drizzle(sqlite);

export interface IStorage {
  getSetting(key: string): Promise<Setting | undefined>;
  upsertSetting(key: string, value: string): Promise<Setting>;
  saveSnapshot(snapshot: InsertGexSnapshot): Promise<GexSnapshot>;
  getSnapshots(symbol: string, limit?: number): Promise<GexSnapshot[]>;
  getSnapshotByDate(symbol: string, date: string): Promise<GexSnapshot | undefined>;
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
}

export const storage = new DatabaseStorage();
