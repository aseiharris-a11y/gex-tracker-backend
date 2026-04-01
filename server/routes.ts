import type { Express } from "express";
import { createServer, type Server } from "http";
import { storage } from "./storage";
import { computeGexFromChain } from "./compute-gex";
import webpush from "web-push";

const FLASHALPHA_BASE = "https://lab.flashalpha.com";

// ─── Option chain types ───────────────────────────────────────────────────────

interface ChainOption {
  symbol: string;
  expiration: string;
  type: "C" | "P";
  strike: number;
  bid: number;
  ask: number;
  mid: number;
  iv: number;
  volume: number;
  openInterest: number;
  delta: number;
  gamma: number;
  theta: number;
  vega: number;
  rho: number;
  change: number;
  percentChange: number;
  lastPrice: number;
}

interface ChainResponse {
  symbol: string;
  spot: number;
  iv30: number;
  expirations: string[];
  options: ChainOption[];
  lastUpdate: string;
}

// ─── CBOE proxy cache ─────────────────────────────────────────────────────────

const cboeCache = new Map<string, { data: ChainResponse; expiresAt: number }>();
const CBOE_TTL_MS = 60 * 1000; // 60 seconds

const CBOE_URLS: Record<string, string> = {
  SPY: "https://cdn.cboe.com/api/global/delayed_quotes/options/SPY.json",
  SPX: "https://cdn.cboe.com/api/global/delayed_quotes/options/_SPX.json",
};

// Parse an option symbol like SPY260401C00647000
// Regex: /^([A-Z]+)(\d{6})([CP])(\d{8})$/
const OPTION_SYMBOL_RE = /^([A-Z_]+)(\d{6})([CP])(\d{8})$/;

function parseOptionSymbol(sym: string): { expiration: string; type: "C" | "P"; strike: number } | null {
  const m = sym.match(OPTION_SYMBOL_RE);
  if (!m) return null;
  const [, , dateStr, cp, strikePadded] = m;
  const yy = dateStr.slice(0, 2);
  const mm = dateStr.slice(2, 4);
  const dd = dateStr.slice(4, 6);
  const expiration = `20${yy}-${mm}-${dd}`;
  const strike = parseInt(strikePadded, 10) / 1000;
  return { expiration, type: cp as "C" | "P", strike };
}

async function fetchChainFromCBOE(symbol: string): Promise<ChainResponse> {
  const cached = cboeCache.get(symbol);
  if (cached && Date.now() < cached.expiresAt) return cached.data;

  const url = CBOE_URLS[symbol];
  if (!url) throw new Error(`Unsupported symbol: ${symbol}`);

  const res = await fetch(url, {
    headers: { "Accept": "application/json", "User-Agent": "Mozilla/5.0" },
  });
  if (!res.ok) throw new Error(`CBOE ${res.status}: ${res.statusText}`);

  const raw = await res.json() as {
    timestamp: string;
    data: {
      current_price: number;
      iv30: number;
      options: Array<{
        option: string;
        bid: number; ask: number;
        iv: number;
        open_interest: number;
        volume: number;
        delta: number; gamma: number; theta: number; vega: number; rho: number;
        change: number;
        last_trade_price: number;
        last_trade_time: string;
        percent_change: number;
      }>;
    };
  };

  const spot = raw.data.current_price ?? 0;
  const iv30 = raw.data.iv30 ?? 0;

  const expirationSet = new Set<string>();
  const options: ChainOption[] = [];

  for (const o of (raw.data.options ?? [])) {
    const parsed = parseOptionSymbol(o.option);
    if (!parsed) continue;
    const { expiration, type, strike } = parsed;
    expirationSet.add(expiration);
    options.push({
      symbol: o.option,
      expiration,
      type,
      strike,
      bid: o.bid ?? 0,
      ask: o.ask ?? 0,
      mid: Math.round(((o.bid ?? 0) + (o.ask ?? 0)) * 500) / 1000,
      iv: o.iv ?? 0,
      volume: Math.round(o.volume ?? 0),
      openInterest: Math.round(o.open_interest ?? 0),
      delta: o.delta ?? 0,
      gamma: o.gamma ?? 0,
      theta: o.theta ?? 0,
      vega: o.vega ?? 0,
      rho: o.rho ?? 0,
      change: o.change ?? 0,
      percentChange: o.percent_change ?? 0,
      lastPrice: o.last_trade_price ?? 0,
    });
  }

  const expirations = Array.from(expirationSet).sort();
  const result: ChainResponse = {
    symbol,
    spot,
    iv30,
    expirations,
    options,
    lastUpdate: raw.timestamp ?? new Date().toISOString(),
  };

  cboeCache.set(symbol, { data: result, expiresAt: Date.now() + CBOE_TTL_MS });
  return result;
}

// ─── Helper: get live spot price from CBOE ───────────────────────────────────

async function getLiveSpot(symbol: string): Promise<{ spot: number; iv30: number }> {
  try {
    const chain = await fetchChainFromCBOE(symbol);
    return { spot: chain.spot, iv30: chain.iv30 };
  } catch {
    // Fallback if CBOE is unreachable — use reasonable defaults
    return symbol === "SPX"
      ? { spot: 5800.0, iv30: 19.5 }
      : { spot: 580.0, iv30: 19.5 };
  }
}

// ─── Compute GEX from live CBOE chain data ───────────────────────────────────
// This gives us accurate gamma flip, regime, call/put walls, and net GEX
// using the same methodology as Barchart (4 nearest expirations, OI × gamma × spot²)

interface ComputedGexCache {
  data: { gexData: any; levelsData: any };
  expiresAt: number;
}
const computedGexCache = new Map<string, ComputedGexCache>();
const GEX_CACHE_TTL = 60 * 1000; // 60 seconds

async function getComputedGex(symbol: string): Promise<{ gexData: any; levelsData: any }> {
  const cached = computedGexCache.get(symbol);
  if (cached && Date.now() < cached.expiresAt) return cached.data;

  const chain = await fetchChainFromCBOE(symbol);
  const result = computeGexFromChain(chain.options, chain.spot, symbol);

  computedGexCache.set(symbol, { data: result, expiresAt: Date.now() + GEX_CACHE_TTL });
  return result;
}

// ─── Barchart data fetcher ───────────────────────────────────────────────────
// Fetches gamma flip, call wall, put wall from Barchart's GEX page as a
// supplementary/reference data source. Results are cached for 5 minutes.

interface BarchartGexData {
  gamma_flip: number | null;
  call_wall: number | null;
  put_wall: number | null;
  iv: number | null;
  fetchedAt: string;
}

const barchartCache = new Map<string, { data: BarchartGexData; expiresAt: number }>();
const BARCHART_TTL_MS = 5 * 60 * 1000; // 5 minutes

const BARCHART_URLS: Record<string, string> = {
  SPY: "https://www.barchart.com/etfs-funds/quotes/SPY/gamma-exposure",
  SPX: "https://www.barchart.com/stocks/quotes/$SPX/gamma-exposure",
};

async function fetchBarchartGex(symbol: string): Promise<BarchartGexData> {
  const cached = barchartCache.get(symbol);
  if (cached && Date.now() < cached.expiresAt) return cached.data;

  const url = BARCHART_URLS[symbol];
  if (!url) return { gamma_flip: null, call_wall: null, put_wall: null, iv: null, fetchedAt: new Date().toISOString() };

  try {
    const res = await fetch(url, {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
        "Accept": "text/html,application/xhtml+xml",
      },
    });
    if (!res.ok) throw new Error(`Barchart ${res.status}`);
    const html = await res.text();

    // Extract gamma flip from HTML — look for patterns like "663.31" near "gamma flip"
    const flipMatch = html.match(/gamma\s*flip\s*(?:point)?\s*(?:is)?\s*([\d,]+\.?\d*)/i);
    const callWallMatch = html.match(/call\s*wall[^\d]*([\d,]+\.?\d*)/i);
    const putWallMatch = html.match(/put\s*wall[^\d]*([\d,]+\.?\d*)/i);
    const ivMatch = html.match(/implied\s*volatility[^\d]*([\d.]+)%/i);

    const parseNum = (m: RegExpMatchArray | null) => m ? parseFloat(m[1].replace(/,/g, "")) : null;

    const data: BarchartGexData = {
      gamma_flip: parseNum(flipMatch),
      call_wall: parseNum(callWallMatch),
      put_wall: parseNum(putWallMatch),
      iv: parseNum(ivMatch),
      fetchedAt: new Date().toISOString(),
    };

    barchartCache.set(symbol, { data, expiresAt: Date.now() + BARCHART_TTL_MS });
    return data;
  } catch (e) {
    // Barchart fetch failed — return nulls, don't block
    return { gamma_flip: null, call_wall: null, put_wall: null, iv: null, fetchedAt: new Date().toISOString() };
  }
}

// ─── Demo chain generator ─────────────────────────────────────────────────────

function generateDemoChain(symbol: string, spot: number, iv30: number): ChainResponse {
  // Seeded RNG
  let seed = symbol === "SPX" ? 77 : 42;
  const rand = () => { seed = (seed * 16807 + 0) % 2147483647; return (seed - 1) / 2147483646; };
  const randRange = (min: number, max: number) => min + rand() * (max - min);

  // 3 expirations: today+1, today+8, today+15
  const now = new Date();
  const addDays = (d: Date, n: number) => {
    const r = new Date(d);
    r.setDate(r.getDate() + n);
    return r;
  };
  const fmtDate = (d: Date) => d.toISOString().split("T")[0];

  const expirations = [fmtDate(addDays(now, 1)), fmtDate(addDays(now, 8)), fmtDate(addDays(now, 15))];

  // 20 strikes centered around spot, every 1% apart
  const strikeStep = symbol === "SPX" ? 25 : 2.5;
  const centerStrike = Math.round(spot / strikeStep) * strikeStep;
  const strikes: number[] = [];
  for (let i = -10; i <= 10; i++) {
    strikes.push(Math.round((centerStrike + i * strikeStep) * 100) / 100);
  }

  const options: ChainOption[] = [];

  for (const exp of expirations) {
    const dte = Math.max(1, Math.round((new Date(exp).getTime() - now.getTime()) / 86400000));

    for (const strike of strikes) {
      const moneyness = (strike - spot) / spot;
      const baseIv = iv30 / 100 + 0.02 * Math.abs(moneyness) * 10;

      // Calls
      const callDelta = Math.max(0.01, Math.min(0.99, 0.5 - moneyness * 5));
      const callIv = baseIv + randRange(-0.01, 0.01);
      const callGamma = randRange(0.001, 0.05) * (1 - Math.abs(callDelta - 0.5) * 1.5);
      const intrinsicCall = Math.max(0, spot - strike);
      const callMid = Math.max(0.01, intrinsicCall + randRange(0.1, 2.5) * (dte / 30));
      const callSpread = Math.max(0.01, callMid * randRange(0.02, 0.06));
      const callBid = Math.round((callMid - callSpread) * 100) / 100;
      const callAsk = Math.round((callMid + callSpread) * 100) / 100;
      const callChange = randRange(-1.5, 1.5);
      const callVol = Math.floor(randRange(100, 50000));
      const callOI = Math.floor(randRange(500, 80000));

      // Encode date for symbol
      const datePart = exp.replace(/-/g, "").slice(2);
      const strikePadded = String(Math.round(strike * 1000)).padStart(8, "0");
      const callSym = `${symbol}${datePart}C${strikePadded}`;

      options.push({
        symbol: callSym,
        expiration: exp,
        type: "C",
        strike,
        bid: callBid,
        ask: callAsk,
        mid: Math.round((callBid + callAsk) * 50) / 100,
        iv: callIv,
        volume: callVol,
        openInterest: callOI,
        delta: Math.round(callDelta * 10000) / 10000,
        gamma: Math.round(callGamma * 10000) / 10000,
        theta: -Math.round(randRange(0.01, 0.5) * 100) / 100,
        vega: Math.round(randRange(0.05, 0.4) * 100) / 100,
        rho: Math.round(randRange(0.001, 0.01) * 10000) / 10000,
        change: Math.round(callChange * 100) / 100,
        percentChange: Math.round((callChange / callMid) * 10000) / 100,
        lastPrice: Math.round(callMid * 100) / 100,
      });

      // Puts
      const putDelta = -(1 - callDelta);
      const putIv = baseIv + randRange(-0.01, 0.01);
      const putGamma = callGamma;
      const intrinsicPut = Math.max(0, strike - spot);
      const putMid = Math.max(0.01, intrinsicPut + randRange(0.1, 2.5) * (dte / 30));
      const putSpread = Math.max(0.01, putMid * randRange(0.02, 0.06));
      const putBid = Math.round((putMid - putSpread) * 100) / 100;
      const putAsk = Math.round((putMid + putSpread) * 100) / 100;
      const putChange = randRange(-1.5, 1.5);
      const putVol = Math.floor(randRange(100, 40000));
      const putOI = Math.floor(randRange(500, 60000));

      const putSym = `${symbol}${datePart}P${strikePadded}`;

      options.push({
        symbol: putSym,
        expiration: exp,
        type: "P",
        strike,
        bid: putBid,
        ask: putAsk,
        mid: Math.round((putBid + putAsk) * 50) / 100,
        iv: putIv,
        volume: putVol,
        openInterest: putOI,
        delta: Math.round(putDelta * 10000) / 10000,
        gamma: Math.round(putGamma * 10000) / 10000,
        theta: -Math.round(randRange(0.01, 0.5) * 100) / 100,
        vega: Math.round(randRange(0.05, 0.4) * 100) / 100,
        rho: -Math.round(randRange(0.001, 0.01) * 10000) / 10000,
        change: Math.round(putChange * 100) / 100,
        percentChange: Math.round((putChange / putMid) * 10000) / 100,
        lastPrice: Math.round(putMid * 100) / 100,
      });
    }
  }

  return {
    symbol,
    spot,
    iv30,
    expirations,
    options,
    lastUpdate: new Date().toISOString(),
  };
}

async function getApiKey(): Promise<string | null> {
  const setting = await storage.getSetting("flashalpha_api_key");
  const key = setting?.value && setting.value.length > 4 ? setting.value : null;
  return key || process.env.FLASHALPHA_API_KEY || null;
}

async function flashAlphaFetch(path: string, apiKey: string) {
  const res = await fetch(`${FLASHALPHA_BASE}${path}`, {
    headers: { "X-Api-Key": apiKey },
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`FlashAlpha ${res.status}: ${text}`);
  }
  return res.json();
}

// ─── VAPID key management ────────────────────────────────────────────────────

let vapidInitialized = false;

async function ensureVapidKeys(): Promise<{ publicKey: string; privateKey: string }> {
  // Try to load from DB
  const pubSetting = await storage.getSetting("vapid_public_key");
  const privSetting = await storage.getSetting("vapid_private_key");

  if (pubSetting?.value && privSetting?.value) {
    if (!vapidInitialized) {
      webpush.setVapidDetails(
        "mailto:admin@gextracker.app",
        pubSetting.value,
        privSetting.value
      );
      vapidInitialized = true;
    }
    return { publicKey: pubSetting.value, privateKey: privSetting.value };
  }

  // Generate new keys
  const keys = webpush.generateVAPIDKeys();
  await storage.upsertSetting("vapid_public_key", keys.publicKey);
  await storage.upsertSetting("vapid_private_key", keys.privateKey);

  webpush.setVapidDetails(
    "mailto:admin@gextracker.app",
    keys.publicKey,
    keys.privateKey
  );
  vapidInitialized = true;

  console.log("[push] Generated new VAPID keys");
  return keys;
}

export async function registerRoutes(
  httpServer: Server,
  app: Express
): Promise<Server> {

  // Initialize VAPID keys on startup (non-blocking)
  ensureVapidKeys().catch((e) => console.error("[push] VAPID init error:", e));

  // Health check
  app.get("/api/health", (_req, res) => {
    res.json({ status: "ok", timestamp: new Date().toISOString() });
  });

  // Settings
  app.get("/api/settings/:key", async (req, res) => {
    try {
      const setting = await storage.getSetting(req.params.key);
      if (!setting) return res.json({ key: req.params.key, value: null });
      // Mask API key for security
      if (req.params.key === "flashalpha_api_key") {
        if (setting.value && setting.value.length > 4) {
          const masked = setting.value.slice(0, 4) + "..." + setting.value.slice(-4);
          return res.json({ key: setting.key, value: masked, isSet: true });
        }
        return res.json({ key: setting.key, value: null, isSet: false });
      }
      res.json(setting);
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  app.put("/api/settings/:key", async (req, res) => {
    try {
      const { value } = req.body;
      if (!value) return res.status(400).json({ error: "Value required" });
      const setting = await storage.upsertSetting(req.params.key, value);
      res.json({ key: setting.key, success: true });
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // Test API key
  app.post("/api/test-key", async (req, res) => {
    try {
      const { apiKey } = req.body;
      if (!apiKey) return res.status(400).json({ error: "API key required" });
      const data = await flashAlphaFetch("/v1/exposure/levels/SPY", apiKey);
      res.json({ success: true, data });
    } catch (e: any) {
      res.status(400).json({ success: false, error: e.message });
    }
  });

  // Demo data — computed from live CBOE chain data (free, no auth needed)
  // Uses the same GEX methodology as Barchart: gamma × OI × 100 × spot² × 0.01
  // with 4 nearest expirations, giving accurate gamma flip, regime, and levels.
  app.get("/api/demo/gex/:symbol", async (req, res) => {
    try {
      const sym = req.params.symbol.toUpperCase();
      const { gexData } = await getComputedGex(sym);
      res.json(gexData);
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  app.get("/api/demo/levels/:symbol", async (req, res) => {
    try {
      const sym = req.params.symbol.toUpperCase();
      const { levelsData } = await getComputedGex(sym);
      res.json(levelsData);
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // Barchart reference data — supplementary GEX levels from Barchart
  app.get("/api/barchart/:symbol", async (req, res) => {
    try {
      const sym = req.params.symbol.toUpperCase();
      const data = await fetchBarchartGex(sym);
      res.json(data);
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // GEX data
  app.get("/api/gex/:symbol", async (req, res) => {
    try {
      const apiKey = await getApiKey();
      if (!apiKey) return res.status(401).json({ error: "API key not configured" });
      
      const symbol = req.params.symbol.toUpperCase();
      const data = await flashAlphaFetch(`/v1/exposure/gex/${symbol}`, apiKey);
      
      // Cache snapshot
      const today = new Date().toISOString().split("T")[0];
      await storage.saveSnapshot({
        symbol,
        snapshotDate: today,
        netGex: String(data.net_gex || ""),
        gammaFlip: String(data.gamma_flip || ""),
        underlyingPrice: String(data.underlying_price || ""),
        data: JSON.stringify(data),
        createdAt: new Date().toISOString(),
      });

      res.json(data);
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // Levels data
  app.get("/api/levels/:symbol", async (req, res) => {
    try {
      const apiKey = await getApiKey();
      if (!apiKey) return res.status(401).json({ error: "API key not configured" });
      
      const symbol = req.params.symbol.toUpperCase();
      const data = await flashAlphaFetch(`/v1/exposure/levels/${symbol}`, apiKey);
      res.json(data);
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // History
  app.get("/api/history/:symbol", async (req, res) => {
    try {
      const symbol = req.params.symbol.toUpperCase();
      const snapshots = await storage.getSnapshots(symbol, 30);
      res.json(snapshots);
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // ─── GEX by expiration routes ──────────────────────────────────────────────

  // Summary for all expirations — returns callOI, putOI, netGex, gammaFlip per expiry
  app.get("/api/gex-by-expiration/:symbol", async (req, res) => {
    try {
      const symbol = req.params.symbol.toUpperCase();
      if (!CBOE_URLS[symbol]) {
        return res.status(400).json({ error: `Unsupported symbol: ${symbol}. Use SPY or SPX.` });
      }

      const chain = await fetchChainFromCBOE(symbol);
      const today = new Date();

      const expirationSummaries = chain.expirations.map((expDate) => {
        const dte = Math.round((new Date(expDate).getTime() - today.getTime()) / 86400000);
        const expOptions = chain.options.filter((o) => o.expiration === expDate);

        let totalCallOI = 0;
        let totalPutOI = 0;
        let totalVolume = 0;

        for (const o of expOptions) {
          if (o.type === "C") {
            totalCallOI += o.openInterest;
            totalVolume += o.volume;
          } else {
            totalPutOI += o.openInterest;
            totalVolume += o.volume;
          }
        }

        const pcRatio = totalCallOI > 0 ? totalPutOI / totalCallOI : 0;

        // Compute GEX for this single expiration
        const { gexData } = computeGexFromChain(expOptions, chain.spot, symbol, [expDate]);

        return {
          date: expDate,
          dte,
          callOI: totalCallOI,
          putOI: totalPutOI,
          totalVolume,
          pcRatio: Math.round(pcRatio * 100) / 100,
          netGex: gexData.net_gex,
          gammaFlip: gexData.gamma_flip,
        };
      });

      res.json({ symbol, spot: chain.spot, expirations: expirationSummaries });
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // Detail for a single expiration — full GEX data + summary stats
  app.get("/api/gex-by-expiration/:symbol/:expiration", async (req, res) => {
    try {
      const symbol = req.params.symbol.toUpperCase();
      const expiration = req.params.expiration; // YYYY-MM-DD

      if (!CBOE_URLS[symbol]) {
        return res.status(400).json({ error: `Unsupported symbol: ${symbol}. Use SPY or SPX.` });
      }

      const chain = await fetchChainFromCBOE(symbol);

      if (!chain.expirations.includes(expiration)) {
        return res.status(404).json({ error: `Expiration ${expiration} not found for ${symbol}` });
      }

      const expOptions = chain.options.filter((o) => o.expiration === expiration);
      const { gexData, levelsData } = computeGexFromChain(expOptions, chain.spot, symbol, [expiration]);

      // Summary stats
      let totalCallOI = 0;
      let totalPutOI = 0;
      let totalVolume = 0;
      for (const o of expOptions) {
        if (o.type === "C") {
          totalCallOI += o.openInterest;
          totalVolume += o.volume;
        } else {
          totalPutOI += o.openInterest;
          totalVolume += o.volume;
        }
      }
      const pcRatio = totalCallOI > 0 ? Math.round((totalPutOI / totalCallOI) * 100) / 100 : 0;
      const today = new Date();
      const dte = Math.round((new Date(expiration).getTime() - today.getTime()) / 86400000);
      const numStrikes = gexData.strikes.length;

      const summary = {
        totalCallOI,
        totalPutOI,
        pcRatio,
        totalVolume,
        dte,
        numStrikes,
      };

      // Save snapshot to DB for historical tracking
      // Use a composite symbol key: "SYMBOL:EXPIRATION" so we can query per-expiration history
      try {
        const snapshotDate = new Date().toISOString().split("T")[0];
        await storage.saveSnapshot({
          symbol: `${symbol}:${expiration}`,
          snapshotDate,
          netGex: String(gexData.net_gex),
          gammaFlip: String(gexData.gamma_flip),
          underlyingPrice: String(chain.spot),
          data: JSON.stringify({ gexData, levelsData, summary, expiration, symbol }),
          createdAt: new Date().toISOString(),
        });
      } catch (_) {
        // Non-fatal — snapshot save failures shouldn't block the response
      }

      res.json({ gexData, levelsData, summary, spot: chain.spot });
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // Historical snapshots filtered by expiration
  // Uses composite key "SYMBOL:EXPIRATION" for storage lookup
  app.get("/api/history/expiration/:symbol/:expiration", async (req, res) => {
    try {
      const symbol = req.params.symbol.toUpperCase();
      const expiration = req.params.expiration;
      const compositeKey = `${symbol}:${expiration}`;
      const snapshots = await storage.getSnapshots(compositeKey, 30);
      res.json(snapshots);
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // ─── Option chain routes ──────────────────────────────────────────────

  // Live chain from CBOE (15-min delayed, no auth needed)
  app.get("/api/chain/:symbol", async (req, res) => {
    try {
      const symbol = req.params.symbol.toUpperCase();
      if (!CBOE_URLS[symbol]) {
        return res.status(400).json({ error: `Unsupported symbol: ${symbol}. Use SPY or SPX.` });
      }
      const data = await fetchChainFromCBOE(symbol);
      res.json(data);
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // Demo chain — uses live CBOE spot price with synthetic options
  app.get("/api/demo/chain/:symbol", async (req, res) => {
    try {
      const sym = req.params.symbol.toUpperCase();
      const { spot, iv30 } = await getLiveSpot(sym);
      const data = generateDemoChain(sym, spot, iv30);
      res.json(data);
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // ─── Squeeze Scanner route ──────────────────────────────────────────────────

  app.get("/api/squeeze-scanner/:symbol", async (req, res) => {
    try {
      const symbol = req.params.symbol.toUpperCase();
      if (!CBOE_URLS[symbol]) {
        return res.status(400).json({ error: `Unsupported symbol: ${symbol}. Use SPY or SPX.` });
      }

      const chain = await fetchChainFromCBOE(symbol);
      const spot = chain.spot;
      const now = new Date();
      const scanTime = now.toISOString();

      // ── Per-expiration analysis ──────────────────────────────────────────────
      interface SqueezeSetup {
        expiration: string;
        dte: number;
        negGammaCeiling: { strike: number; gex: number; label: string } | null;
        callWall: { strike: number; gex: number } | null;
        gammaFlip: number;
        spotBelow: boolean;
        distanceToTrigger: number;
        squeezeScore: number;
        condition: "loaded_spring" | "at_trigger" | "post_break" | "no_setup";
        dealerAction: "selling_rallies" | "chasing_higher";
        pcRatio: number;
        gexAboveCeiling: number;
        allStrikes: Array<{ strike: number; net_gex: number; call_gex: number; put_gex: number }>;
      }

      // Compute overall regime from all 4-nearest expirations
      const { gexData: overallGex, levelsData: overallLevels } = computeGexFromChain(chain.options, spot, symbol);
      const overallFlip = overallLevels.gamma_flip;
      const overallRegime: "negative" | "positive" = spot < overallFlip ? "negative" : "positive";

      // ── Helper: format compact GEX ──────────────────────────────────────────
      function fmtGex(v: number): string {
        const abs = Math.abs(v);
        const sign = v < 0 ? "-" : "+";
        if (abs >= 1e9) return `${sign}$${(abs / 1e9).toFixed(2)}B`;
        if (abs >= 1e6) return `${sign}$${(abs / 1e6).toFixed(1)}M`;
        if (abs >= 1e3) return `${sign}$${(abs / 1e3).toFixed(0)}K`;
        return `${sign}$${abs.toFixed(0)}`;
      }

      // ── Quarterly OpEx computation ──────────────────────────────────────────
      // Quarterly OpEx = 3rd Friday of March, June, September, December
      function getThirdFriday(year: number, month: number): Date {
        // month is 0-indexed
        const first = new Date(year, month, 1);
        // Day of week of 1st: 0=Sun, 5=Fri
        const firstDow = first.getDay();
        const daysToFriday = (5 - firstDow + 7) % 7;
        const firstFriday = 1 + daysToFriday;
        const thirdFriday = firstFriday + 14;
        return new Date(year, month, thirdFriday);
      }

      const quarterMonths = [2, 5, 8, 11]; // Mar, Jun, Sep, Dec (0-indexed)
      const currentYear = now.getFullYear();
      let nextOpEx: Date | null = null;
      let opExLabel = "";
      const monthNames = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
      const quarterLabels: Record<number, string> = { 2: "Q1 OpEx", 5: "Q2 OpEx", 8: "Q3 OpEx", 11: "Q4 OpEx" };

      // Check this year and next year for next quarterly OpEx
      outerLoop: for (let y = currentYear; y <= currentYear + 1; y++) {
        for (const m of quarterMonths) {
          const opex = getThirdFriday(y, m);
          // Set time to end-of-day to count today as valid if it's OpEx day
          opex.setHours(23, 59, 59, 999);
          if (opex >= now) {
            nextOpEx = opex;
            opExLabel = `${quarterLabels[m]} (${monthNames[m]} ${opex.getFullYear()})`;
            break outerLoop;
          }
        }
      }

      const opExDaysAway = nextOpEx
        ? Math.round((nextOpEx.getTime() - now.getTime()) / 86400000)
        : 999;
      const isOpExToday = opExDaysAway === 0;

      // ── JPM Collar estimate: largest put OI at round-number strike across monthlies ──
      const roundDiv = symbol === "SPX" ? 25 : 5;
      let jpmPutStrike: number | null = null;
      let jpmCallStrike: number | null = null;
      let jpmPutOI = 0;
      let jpmCallOI = 0;

      // Filter to monthly / quarterly expirations (not weeklies)
      // Monthly = 3rd Friday of any month; approximate by checking if it's a Friday
      // and the date is between 15 and 21 of the month
      const monthlyOptions = chain.options.filter((o) => {
        const d = new Date(o.expiration + "T00:00:00");
        const day = d.getDate();
        const dow = d.getDay();
        return dow === 5 && day >= 15 && day <= 21;
      });

      for (const o of monthlyOptions) {
        const isRound = o.strike % roundDiv === 0;
        if (!isRound) continue;
        if (o.type === "P" && o.openInterest > jpmPutOI) {
          jpmPutOI = o.openInterest;
          jpmPutStrike = o.strike;
        }
        if (o.type === "C" && o.openInterest > jpmCallOI) {
          jpmCallOI = o.openInterest;
          jpmCallStrike = o.strike;
        }
      }

      // ── Per-expiration squeeze setup analysis ──────────────────────────────
      const setups: SqueezeSetup[] = [];

      for (const expDate of chain.expirations) {
        const expOptions = chain.options.filter((o) => o.expiration === expDate);
        if (expOptions.length === 0) continue;

        const dte = Math.round((new Date(expDate + "T00:00:00").getTime() - now.setHours(0, 0, 0, 0)) / 86400000);

        // Compute per-expiration GEX
        const { gexData, levelsData } = computeGexFromChain(expOptions, spot, symbol, [expDate]);
        const strikes = gexData.strikes;
        if (strikes.length === 0) continue;

        // Find the strike with the largest *negative* net GEX
        let negCeilingStrike = 0;
        let negCeilingGex = 0; // will be negative
        for (const s of strikes) {
          if (s.net_gex < negCeilingGex) {
            negCeilingGex = s.net_gex;
            negCeilingStrike = s.strike;
          }
        }

        // Find the strike with the largest positive net GEX (call wall)
        let callWallStrike = 0;
        let callWallGex = 0;
        for (const s of strikes) {
          if (s.net_gex > callWallGex) {
            callWallGex = s.net_gex;
            callWallStrike = s.strike;
          }
        }

        const gammaFlip = gexData.gamma_flip;
        const spotBelowCeiling = negCeilingStrike > 0 && spot < negCeilingStrike;
        const distanceToTrigger = negCeilingStrike > 0
          ? (negCeilingStrike - spot) / spot
          : 0;

        // P/C ratio for this expiration
        let totalCallOI = 0, totalPutOI = 0;
        for (const o of expOptions) {
          if (o.type === "C") totalCallOI += o.openInterest;
          else totalPutOI += o.openInterest;
        }
        const pcRatio = totalCallOI > 0 ? Math.round((totalPutOI / totalCallOI) * 100) / 100 : 0;

        // Sum net GEX above ceiling
        const gexAboveCeiling = strikes
          .filter((s) => negCeilingStrike > 0 && s.strike > negCeilingStrike)
          .reduce((sum, s) => sum + s.net_gex, 0);

        // Average absolute net GEX for this expiry
        const avgAbsNetGex = strikes.length > 0
          ? strikes.reduce((s, x) => s + Math.abs(x.net_gex), 0) / strikes.length
          : 0;

        const negCeilingMagnitude = Math.abs(negCeilingGex);
        const relativeSize = avgAbsNetGex > 0 ? negCeilingMagnitude / avgAbsNetGex : 0;

        // ── Squeeze Score (0-100) ──────────────────────────────────────────────
        // Distance to ceiling: within 0-3% → 0-30 pts (linear)
        const distPct = distanceToTrigger; // positive = below ceiling
        const distScore = negCeilingStrike > 0 && distPct >= 0 && distPct <= 0.03
          ? Math.round((1 - distPct / 0.03) * 30)
          : distPct < 0 && distPct > -0.01 // just above ceiling (post_break)
            ? 20
            : 0;

        // Size of negative GEX vs average (relativeSize >= 3 = max)
        const sizeScore = Math.min(30, Math.round((relativeSize / 3) * 30));

        // DTE score: 0 DTE = 20, 7 DTE = 0
        const dteScore = dte <= 7 ? Math.round((1 - dte / 7) * 20) : 0;

        // Regime score
        const regimeScore = overallRegime === "negative" ? 10 : 0;

        // Quarterly OpEx proximity score
        const opExScore = opExDaysAway <= 7 ? 10 : 0;

        const squeezeScore = Math.min(100, distScore + sizeScore + dteScore + regimeScore + opExScore);

        // ── Condition ──────────────────────────────────────────────────────────
        let condition: SqueezeSetup["condition"] = "no_setup";
        const AT_TRIGGER_THRESHOLD = 0.002; // within 0.2% of ceiling

        if (negCeilingStrike > 0 && negCeilingMagnitude > 0) {
          if (spot > negCeilingStrike) {
            condition = "post_break";
          } else if (distanceToTrigger <= AT_TRIGGER_THRESHOLD) {
            condition = "at_trigger";
          } else if (distanceToTrigger <= 0.03 && relativeSize >= 1.5) {
            condition = "loaded_spring";
          }
        }

        const dealerAction: SqueezeSetup["dealerAction"] =
          spot >= negCeilingStrike && negCeilingStrike > 0
            ? "chasing_higher"
            : "selling_rallies";

        setups.push({
          expiration: expDate,
          dte,
          negGammaCeiling: negCeilingStrike > 0
            ? { strike: negCeilingStrike, gex: negCeilingGex, label: fmtGex(negCeilingGex) }
            : null,
          callWall: callWallStrike > 0
            ? { strike: callWallStrike, gex: callWallGex }
            : null,
          gammaFlip,
          spotBelow: spotBelowCeiling,
          distanceToTrigger: Math.round(distanceToTrigger * 10000) / 10000,
          squeezeScore,
          condition,
          dealerAction,
          pcRatio,
          gexAboveCeiling: Math.round(gexAboveCeiling),
          allStrikes: strikes.map((s) => ({
            strike: s.strike,
            net_gex: s.net_gex,
            call_gex: s.call_gex,
            put_gex: s.put_gex,
          })),
        });
      }

      // Sort setups by squeezeScore descending
      setups.sort((a, b) => b.squeezeScore - a.squeezeScore);

      // ── Active setups filter: meaningful squeeze conditions ─────────────────
      const activeSetups = setups.filter(
        (s) =>
          s.condition !== "no_setup" ||
          (s.squeezeScore >= 30 && s.negGammaCeiling !== null)
      );

      res.json({
        symbol,
        spot,
        scanTime,
        regime: overallRegime,
        gammaFlip: overallFlip,
        setups: activeSetups.length > 0 ? activeSetups : setups.slice(0, 5),
        allSetups: setups,
        quarterlyOpex: {
          nextDate: nextOpEx ? nextOpEx.toISOString().split("T")[0] : null,
          label: opExLabel,
          daysAway: opExDaysAway,
          isToday: isOpExToday,
        },
        jpmCollarEstimate: {
          putStrike: jpmPutStrike,
          callStrike: jpmCallStrike,
          estimatedFromOI: true,
        },
      });
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // ─── Push notification routes ──────────────────────────────────────────────────

  // GET /api/push/vapid-public-key — returns the VAPID public key for client subscription
  app.get("/api/push/vapid-public-key", async (_req, res) => {
    try {
      const { publicKey } = await ensureVapidKeys();
      res.json({ publicKey });
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // POST /api/push/subscribe — store a push subscription
  app.post("/api/push/subscribe", async (req, res) => {
    try {
      const { endpoint, keys } = req.body;
      if (!endpoint || !keys || !keys.p256dh || !keys.auth) {
        return res.status(400).json({ error: "endpoint and keys (p256dh, auth) are required" });
      }
      const sub = await storage.savePushSubscription({
        endpoint,
        keys: JSON.stringify(keys),
        createdAt: new Date().toISOString(),
      });
      res.json({ success: true, id: sub.id });
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // POST /api/push/unsubscribe — remove a push subscription
  app.post("/api/push/unsubscribe", async (req, res) => {
    try {
      const { endpoint } = req.body;
      if (!endpoint) return res.status(400).json({ error: "endpoint is required" });
      await storage.deletePushSubscription(endpoint);
      res.json({ success: true });
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // POST /api/push/send-test — sends a test push notification to the given endpoint
  app.post("/api/push/send-test", async (req, res) => {
    try {
      await ensureVapidKeys();
      const { endpoint } = req.body;

      // If endpoint provided, send only to that subscription; else send to all
      const subs = endpoint
        ? [await storage.getPushSubscription(endpoint)].filter(Boolean)
        : await storage.getAllPushSubscriptions();

      if (subs.length === 0) {
        return res.status(404).json({ error: "No subscriptions found" });
      }

      const payload = JSON.stringify({
        title: "GEX Tracker Alert",
        body: "Test notification — push notifications are working!",
        icon: "./icon-192.png",
      });

      const results = await Promise.allSettled(
        subs.map((s) => {
          if (!s) return Promise.reject(new Error("null subscription"));
          const keys = JSON.parse(s.keys);
          return webpush.sendNotification(
            { endpoint: s.endpoint, keys },
            payload
          );
        })
      );

      const sent = results.filter((r) => r.status === "fulfilled").length;
      const failed = results.filter((r) => r.status === "rejected").length;
      res.json({ success: true, sent, failed });
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  return httpServer;
}
