import {
  type Setting,
  type InsertSetting,
  type GexSnapshot,
  type InsertGexSnapshot,
  settings,
  gexSnapshots,
} from "@shared/schema";
import { drizzle } from "drizzle-orm/better-sqlite3";
import Database from "better-sqlite3";
import { eq, and, desc } from "drizzle-orm";

const sqlite = new Database("data.db");
sqlite.pragma("journal_mode = WAL");

export const db = drizzle(sqlite);

export interface IStorage {
  getSetting(key: string): Promise<Setting | undefined>;
  upsertSetting(key: string, value: string): Promise<Setting>;
  getGexSnapshots(symbol: string): Promise<GexSnapshot[]>;
  getGexSnapshotByDate(symbol: string, date: string): Promise<GexSnapshot | undefined>;
  createGexSnapshot(snapshot: InsertGexSnapshot): Promise<GexSnapshot>;
}

export class DatabaseStorage implements IStorage {
  async getSetting(key: string): Promise<Setting | undefined> {
    return db.select().from(settings).where(eq(settings.key, key)).get();
  }

  async upsertSetting(key: string, value: string): Promise<Setting> {
    const existing = await this.getSetting(key);
    if (existing) {
      return db
        .update(settings)
        .set({ value })
        .where(eq(settings.key, key))
        .returning()
        .get();
    }
    return db.insert(settings).values({ key, value }).returning().get();
  }

  async getGexSnapshots(symbol: string): Promise<GexSnapshot[]> {
    return db
      .select()
      .from(gexSnapshots)
      .where(eq(gexSnapshots.symbol, symbol))
      .orderBy(desc(gexSnapshots.snapshotDate))
      .limit(30)
      .all();
  }

  async getGexSnapshotByDate(
    symbol: string,
    date: string
  ): Promise<GexSnapshot | undefined> {
    return db
      .select()
      .from(gexSnapshots)
      .where(
        and(
          eq(gexSnapshots.symbol, symbol),
          eq(gexSnapshots.snapshotDate, date)
        )
      )
      .get();
  }

  async createGexSnapshot(snapshot: InsertGexSnapshot): Promise<GexSnapshot> {
    return db.insert(gexSnapshots).values(snapshot).returning().get();
  }
}

export const storage = new DatabaseStorage();
