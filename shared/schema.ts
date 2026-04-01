import { sqliteTable, text, integer } from "drizzle-orm/sqlite-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";

export const settings = sqliteTable("settings", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  key: text("key").notNull().unique(),
  value: text("value").notNull(),
});

export const gexSnapshots = sqliteTable("gex_snapshots", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  symbol: text("symbol").notNull(),
  snapshotDate: text("snapshot_date").notNull(),
  netGex: text("net_gex"),
  gammaFlip: text("gamma_flip"),
  underlyingPrice: text("underlying_price"),
  data: text("data").notNull(),
  createdAt: text("created_at").notNull(),
});

export const pushSubscriptions = sqliteTable("push_subscriptions", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  endpoint: text("endpoint").notNull().unique(),
  keys: text("keys").notNull(), // JSON string of {p256dh, auth}
  createdAt: text("created_at").notNull(),
});

export const insertSettingSchema = createInsertSchema(settings).omit({ id: true });
export const insertSnapshotSchema = createInsertSchema(gexSnapshots).omit({ id: true });
export const insertPushSubscriptionSchema = createInsertSchema(pushSubscriptions).omit({ id: true });

export type Setting = typeof settings.$inferSelect;
export type InsertSetting = z.infer<typeof insertSettingSchema>;
export type GexSnapshot = typeof gexSnapshots.$inferSelect;
export type InsertGexSnapshot = z.infer<typeof insertSnapshotSchema>;
export type PushSubscription = typeof pushSubscriptions.$inferSelect;
export type InsertPushSubscription = z.infer<typeof insertPushSubscriptionSchema>;
