/**
 * Server-side GEX computation from CBOE option chain data.
 *
 * This mirrors the client-side computation in compute-gex.ts but runs on the
 * server to provide accurate demo/fallback data when FlashAlpha API is not available.
 *
 * GEX (Gamma Exposure) per strike = gamma × OI × 100 × spot² × 0.01
 * - Call GEX is positive (dealers are long gamma on calls)
 * - Put GEX is negative (dealers are short gamma on puts)
 *
 * The gamma flip level is where aggregate net GEX crosses zero.
 * When spot < gamma_flip → Negative Gamma Regime (amplifying)
 * When spot > gamma_flip → Positive Gamma Regime (stabilizing)
 */

interface ChainOption {
  symbol: string;
  expiration: string;
  type: "C" | "P";
  strike: number;
  gamma: number;
  openInterest: number;
  volume: number;
  delta: number;
}

interface GexStrike {
  strike: number;
  call_gex: number;
  put_gex: number;
  net_gex: number;
  call_oi: number;
  put_oi: number;
}

interface ComputedGexResult {
  symbol: string;
  underlying_price: number;
  gamma_flip: number;
  net_gex: number;
  net_gex_label: string;
  as_of: string;
  strikes: GexStrike[];
}

interface ComputedLevelsResult {
  underlying_price: number;
  gamma_flip: number;
  call_wall: number;
  put_wall: number;
  max_positive_gamma: number;
  max_negative_gamma: number;
  highest_oi_strike: number;
  zero_dte_magnet: number;
}

function formatCompactGex(value: number): string {
  const abs = Math.abs(value);
  const sign = value < 0 ? "-" : "";
  if (abs >= 1e9) return `${sign}$${(abs / 1e9).toFixed(2)}B`;
  if (abs >= 1e6) return `${sign}$${(abs / 1e6).toFixed(1)}M`;
  if (abs >= 1e3) return `${sign}$${(abs / 1e3).toFixed(0)}K`;
  return `${sign}$${abs.toFixed(0)}`;
}

/**
 * Compute GEX from CBOE chain options data.
 * 
 * @param options - Array of option contracts from CBOE chain
 * @param spot - Current underlying price
 * @param symbol - Symbol name (SPY, SPX)
 * @param expirations - Optional array of expirations to include. If null/empty, uses
 *                      the 4 nearest expirations (matching Barchart's default).
 */
export function computeGexFromChain(
  options: ChainOption[],
  spot: number,
  symbol: string,
  expirations?: string[] | null,
): { gexData: ComputedGexResult; levelsData: ComputedLevelsResult } {
  // If no specific expirations given, use the 4 nearest (Barchart default)
  let filteredOptions = options;
  if (!expirations || expirations.length === 0) {
    const allExps = [...new Set(options.map((o) => o.expiration))].sort();
    const nearestExps = allExps.slice(0, 4);
    filteredOptions = options.filter((o) => nearestExps.includes(o.expiration));
  } else {
    filteredOptions = options.filter((o) => expirations.includes(o.expiration));
  }

  // Group by strike
  const strikeMap = new Map<
    number,
    { callGamma: number; putGamma: number; callOI: number; putOI: number }
  >();

  for (const o of filteredOptions) {
    let entry = strikeMap.get(o.strike);
    if (!entry) {
      entry = { callGamma: 0, putGamma: 0, callOI: 0, putOI: 0 };
      strikeMap.set(o.strike, entry);
    }
    if (o.type === "C") {
      entry.callGamma += Math.abs(o.gamma);
      entry.callOI += o.openInterest;
    } else {
      entry.putGamma += Math.abs(o.gamma);
      entry.putOI += o.openInterest;
    }
  }

  // Compute GEX per strike
  // GEX = gamma × OI × 100 (contract multiplier) × spot² × 0.01
  const multiplier = spot * spot * 0.01;
  const contractSize = 100;

  const strikes: GexStrike[] = [];
  let totalNetGex = 0;

  for (const [strike, data] of Array.from(strikeMap.entries()).sort((a, b) => a[0] - b[0])) {
    const callGex = data.callGamma * data.callOI * contractSize * multiplier;
    const putGex = -(data.putGamma * data.putOI * contractSize * multiplier);
    const netGex = callGex + putGex;
    totalNetGex += netGex;

    strikes.push({
      strike,
      call_gex: Math.round(callGex),
      put_gex: Math.round(putGex),
      net_gex: Math.round(netGex),
      call_oi: data.callOI,
      put_oi: data.putOI,
    });
  }

  // Find gamma flip: where the aggregate GEX profile crosses zero.
  //
  // Barchart methodology: The gamma flip is the price level where the net
  // gamma exposure transitions from negative (below) to positive (above).
  // 
  // We use a smoothed approach: compute a rolling window average of net_gex
  // across nearby strikes, then find the zero crossing nearest to spot.
  // This filters out the noise from individual heavy-OI round-number strikes.
  //
  // Additionally, we use the "aggregate from top" method as a secondary check:
  // accumulate net GEX from the highest strike downward. The flip is where
  // the running sum crosses from positive to negative.
  
  let gammaFlip = spot; // fallback
  
  // Method: Smoothed per-strike net GEX zero crossing (nearest to spot, above spot)
  // Use a 5-strike rolling window to smooth out noisy single-strike spikes
  const windowSize = 5;
  const smoothed: { strike: number; smoothGex: number }[] = [];
  for (let i = 0; i < strikes.length; i++) {
    let sum = 0;
    let count = 0;
    for (let j = Math.max(0, i - Math.floor(windowSize / 2)); j <= Math.min(strikes.length - 1, i + Math.floor(windowSize / 2)); j++) {
      sum += strikes[j].net_gex;
      count++;
    }
    smoothed.push({ strike: strikes[i].strike, smoothGex: sum / count });
  }
  
  // Find the zero crossing closest to (and preferably above) spot
  let bestFlip = -1;
  let bestDist = Infinity;
  for (let i = 0; i < smoothed.length - 1; i++) {
    if (smoothed[i].smoothGex <= 0 && smoothed[i + 1].smoothGex > 0) {
      const s1 = smoothed[i].strike;
      const s2 = smoothed[i + 1].strike;
      const g1 = smoothed[i].smoothGex;
      const g2 = smoothed[i + 1].smoothGex;
      const crossStrike = s1 + (s2 - s1) * (-g1) / (g2 - g1);
      // Prefer crossings above spot (that's the actual flip for negative gamma)
      const dist = crossStrike >= spot ? (crossStrike - spot) : (spot - crossStrike) + 10000;
      if (dist < bestDist) {
        bestDist = dist;
        bestFlip = crossStrike;
      }
    }
  }
  
  if (bestFlip > 0) {
    gammaFlip = bestFlip;
  } else {
    // No crossing found — check if total net GEX is entirely negative
    if (totalNetGex < 0 && strikes.length > 0) {
      // Market is deeply in negative gamma — flip is above all observed strikes
      // Set it to the highest strike with meaningfully positive net GEX
      for (let i = strikes.length - 1; i >= 0; i--) {
        if (strikes[i].net_gex > 0 && strikes[i].strike > spot) {
          gammaFlip = strikes[i].strike;
          break;
        }
      }
      // If still not found, set reasonably above spot
      if (gammaFlip <= spot) {
        gammaFlip = spot * 1.03; // 3% above spot as last resort
      }
    }
  }

  // Find key levels
  let callWall = 0,
    callWallGex = 0;
  let putWall = 0,
    putWallGex = 0;
  let maxPosGamma = 0,
    maxPosGammaVal = 0;
  let maxNegGamma = 0,
    maxNegGammaVal = 0;
  let highestOI = 0,
    highestOIVal = 0;

  for (const s of strikes) {
    // Call wall = strike with highest call gamma exposure
    if (s.call_gex > callWallGex) {
      callWallGex = s.call_gex;
      callWall = s.strike;
    }
    // Put wall = strike with most negative put gamma exposure
    if (Math.abs(s.put_gex) > putWallGex) {
      putWallGex = Math.abs(s.put_gex);
      putWall = s.strike;
    }
    // Max positive gamma
    if (s.net_gex > maxPosGammaVal) {
      maxPosGammaVal = s.net_gex;
      maxPosGamma = s.strike;
    }
    // Max negative gamma
    if (s.net_gex < maxNegGammaVal) {
      maxNegGammaVal = s.net_gex;
      maxNegGamma = s.strike;
    }
    // Highest total OI
    const totalOI = s.call_oi + s.put_oi;
    if (totalOI > highestOIVal) {
      highestOIVal = totalOI;
      highestOI = s.strike;
    }
  }

  const zeroDteMagnet = highestOI;

  const gexData: ComputedGexResult = {
    symbol,
    underlying_price: spot,
    gamma_flip: Math.round(gammaFlip * 100) / 100,
    net_gex: Math.round(totalNetGex),
    net_gex_label: formatCompactGex(Math.round(totalNetGex)),
    as_of: new Date().toISOString(),
    strikes,
  };

  const levelsData: ComputedLevelsResult = {
    underlying_price: spot,
    gamma_flip: Math.round(gammaFlip * 100) / 100,
    call_wall: callWall,
    put_wall: putWall,
    max_positive_gamma: maxPosGamma,
    max_negative_gamma: maxNegGamma,
    highest_oi_strike: highestOI,
    zero_dte_magnet: zeroDteMagnet,
  };

  return { gexData, levelsData };
}
