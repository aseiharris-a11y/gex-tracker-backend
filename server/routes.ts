import type { Express } from "express";
import { createServer, type Server } from "http";
import { storage } from "./storage";

const FLASHALPHA_BASE = "https://lab.flashalpha.com";

async function getApiKey(): Promise<string | null> {
  // Check env var first
  if (process.env.FLASHALPHA_API_KEY) {
    return process.env.FLASHALPHA_API_KEY;
  }
  // Fall back to DB
  const setting = await storage.getSetting("flashalpha_api_key");
  return setting?.value ?? null;
}

export async function registerRoutes(
  httpServer: Server,
  app: Express
): Promise<Server> {
  // GET setting by key
  app.get("/api/settings/:key", async (req, res) => {
    try {
      const setting = await storage.getSetting(req.params.key);
      if (!setting) {
        return res.json({ key: req.params.key, value: null });
      }
      // Mask API key for security
      if (req.params.key === "flashalpha_api_key" && setting.value) {
        const masked =
          setting.value.length > 8
            ? setting.value.slice(0, 4) + "****" + setting.value.slice(-4)
            : "****";
        return res.json({ key: setting.key, value: masked, hasKey: true });
      }
      res.json({ key: setting.key, value: setting.value });
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // PUT setting by key
  app.put("/api/settings/:key", async (req, res) => {
    try {
      const { value } = req.body;
      if (typeof value !== "string") {
        return res.status(400).json({ error: "value must be a string" });
      }
      const setting = await storage.upsertSetting(req.params.key, value);
      res.json({ key: setting.key, saved: true });
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // Proxy GEX data
  app.get("/api/gex/:symbol", async (req, res) => {
    try {
      const apiKey = await getApiKey();
      if (!apiKey) {
        return res.status(400).json({ error: "API key not configured" });
      }

      const symbol = req.params.symbol.toUpperCase();
      const today = new Date().toISOString().split("T")[0];

      // Check cache first
      const cached = await storage.getGexSnapshotByDate(symbol, today);
      if (cached) {
        return res.json(JSON.parse(cached.data));
      }

      const response = await fetch(
        `${FLASHALPHA_BASE}/v1/exposure/gex/${symbol}`,
        {
          headers: { "X-Api-Key": apiKey },
        }
      );

      if (!response.ok) {
        const text = await response.text();
        return res
          .status(response.status)
          .json({ error: `FlashAlpha API error: ${text}` });
      }

      const data = await response.json();

      // Cache the snapshot
      await storage.createGexSnapshot({
        symbol,
        snapshotDate: today,
        data: JSON.stringify(data),
        createdAt: new Date().toISOString(),
      });

      res.json(data);
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // Proxy Levels data
  app.get("/api/levels/:symbol", async (req, res) => {
    try {
      const apiKey = await getApiKey();
      if (!apiKey) {
        return res.status(400).json({ error: "API key not configured" });
      }

      const symbol = req.params.symbol.toUpperCase();
      const response = await fetch(
        `${FLASHALPHA_BASE}/v1/exposure/levels/${symbol}`,
        {
          headers: { "X-Api-Key": apiKey },
        }
      );

      if (!response.ok) {
        const text = await response.text();
        return res
          .status(response.status)
          .json({ error: `FlashAlpha API error: ${text}` });
      }

      const data = await response.json();
      res.json(data);
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // Historical snapshots
  app.get("/api/history/:symbol", async (req, res) => {
    try {
      const symbol = req.params.symbol.toUpperCase();
      const snapshots = await storage.getGexSnapshots(symbol);
      const parsed = snapshots.map((s) => {
        const data = JSON.parse(s.data);
        return {
          id: s.id,
          symbol: s.symbol,
          snapshotDate: s.snapshotDate,
          netGex: data.net_gex ?? null,
          gammaFlip: data.gamma_flip ?? null,
          underlyingPrice: data.underlying_price ?? null,
          createdAt: s.createdAt,
        };
      });
      res.json(parsed);
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // Test API connection
  app.post("/api/test-connection", async (req, res) => {
    try {
      const { apiKey } = req.body;
      if (!apiKey) {
        return res.status(400).json({ error: "API key required" });
      }

      const response = await fetch(
        `${FLASHALPHA_BASE}/v1/exposure/levels/SPY`,
        {
          headers: { "X-Api-Key": apiKey },
        }
      );

      if (response.ok) {
        res.json({ success: true, message: "Connection successful" });
      } else {
        const text = await response.text();
        res
          .status(response.status)
          .json({ success: false, error: `API returned ${response.status}: ${text}` });
      }
    } catch (e: any) {
      res.status(500).json({ success: false, error: e.message });
    }
  });

  return httpServer;
}
