import type { Express } from "express";
import { createServer, type Server } from "http";
import { storage } from "./storage";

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

// ─── Demo chain generator ─────────────────────────────────────────────────────

function generateDemoChain(symbol: string): ChainResponse {
  const spot = symbol === "SPX" ? 5750.0 : 575.0;
  const iv30 = 19.5;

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

export async function registerRoutes(
  httpServer: Server,
  app: Express
): Promise<Server> {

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

  // Demo data for testing without API key — deterministic seed
  app.get("/api/demo/gex/:symbol", async (_req, res) => {
    const spot = 570.25;
    const flip = 565.0;
    // Simple seeded RNG for consistent visuals
    let seed = 42;
    const rand = () => { seed = (seed * 16807 + 0) % 2147483647; return (seed - 1) / 2147483646; };
    const strikes = [];
    for (let s = 540; s <= 600; s += 1) {
      const distFromFlip = s - flip;
      let netGex: number;
      if (distFromFlip < -5) {
        netGex = distFromFlip * 25000000 - rand() * 15000000;
      } else if (distFromFlip < 0) {
        netGex = distFromFlip * 18000000 - rand() * 8000000;
      } else if (distFromFlip < 3) {
        netGex = distFromFlip * 20000000 + rand() * 10000000;
      } else {
        netGex = distFromFlip * 22000000 + rand() * 20000000;
      }
      strikes.push({
        strike: s,
        call_gex: Math.max(0, (600 - s) * 10000000 + rand() * 30000000),
        put_gex: -Math.max(0, (s - 540) * 8000000 + rand() * 25000000),
        net_gex: Math.round(netGex),
        call_oi: Math.floor(rand() * 50000) + 5000,
        put_oi: Math.floor(rand() * 40000) + 3000,
      });
    }
    res.json({
      symbol: "SPY", underlying_price: spot, gamma_flip: flip,
      net_gex: 2150000000, net_gex_label: "$2.15B",
      as_of: new Date().toISOString(), strikes,
    });
  });

  app.get("/api/demo/levels/:symbol", async (_req, res) => {
    res.json({
      underlying_price: 570.25, gamma_flip: 565.0,
      call_wall: 580.0, put_wall: 555.0,
      max_positive_gamma: 575.0, max_negative_gamma: 550.0,
      highest_oi_strike: 570.0, zero_dte_magnet: 572.0,
    });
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

  // Demo chain — deterministic fake data, no external calls
  app.get("/api/demo/chain/:symbol", async (req, res) => {
    const symbol = req.params.symbol.toUpperCase();
    const data = generateDemoChain(symbol);
    res.json(data);
  });

  return httpServer;
}
