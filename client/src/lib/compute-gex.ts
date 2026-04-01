/**
 * Compute GEX-by-strike from CBOE option chain data for a specific expiration.
 *
 * GEX (Gamma Exposure) per strike = gamma × OI × 100 × spot²  × 0.01
 * - Call GEX is positive (dealers are long gamma on calls)
 * - Put GEX is negative (dealers are short gamma on puts)
 *
 * We derive: net_gex, gamma_flip, call_wall, put_wall, etc. from the chain.
 */

interface ChainOption {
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

interface ComputedGex {
  symbol: string;
  underlying_price: number;
  gamma_flip: number;
  net_gex: number;
  net_gex_label: string;
  as_of: string;
  strikes: GexStrike[];
}

interface ComputedLevels {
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

export function computeGexFromChain(
  options: ChainOption[],
  expiration: string,
  spot: number,
  symbol: string,
): { gexData: ComputedGex; levelsData: ComputedLevels } {
  // Filter to selected expiration
  const forExp = options.filter((o) => o.expiration === expiration);

  // Group by strike
  const strikeMap = new Map<number, { callGamma: number; putGamma: number; callOI: number; putOI: number; callVol: number; putVol: number }>();

  for (const o of forExp) {
    let entry = strikeMap.get(o.strike);
    if (!entry) {
      entry = { callGamma: 0, putGamma: 0, callOI: 0, putOI: 0, callVol: 0, putVol: 0 };
      strikeMap.set(o.strike, entry);
    }
    if (o.type === "C") {
      entry.callGamma = Math.abs(o.gamma);
      entry.callOI = o.openInterest;
      entry.callVol = o.volume;
    } else {
      entry.putGamma = Math.abs(o.gamma);
      entry.putOI = o.openInterest;
      entry.putVol = o.volume;
    }
  }

  // Compute GEX per strike
  // GEX = gamma × OI × 100 (contract multiplier) × spot² × 0.01
  // Calls: dealers are long gamma → positive GEX
  // Puts: dealers are short gamma → negative GEX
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

  // Find gamma flip: smoothed zero-crossing of per-strike net GEX
  // Use a 5-strike rolling window to smooth noisy single-strike spikes,
  // then find the crossing nearest to (and preferably above) spot.
  let gammaFlip = spot;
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
  
  let bestFlip = -1;
  let bestDist = Infinity;
  for (let i = 0; i < smoothed.length - 1; i++) {
    if (smoothed[i].smoothGex <= 0 && smoothed[i + 1].smoothGex > 0) {
      const s1 = smoothed[i].strike;
      const s2 = smoothed[i + 1].strike;
      const g1 = smoothed[i].smoothGex;
      const g2 = smoothed[i + 1].smoothGex;
      const crossStrike = s1 + (s2 - s1) * (-g1) / (g2 - g1);
      const dist = crossStrike >= spot ? (crossStrike - spot) : (spot - crossStrike) + 10000;
      if (dist < bestDist) {
        bestDist = dist;
        bestFlip = crossStrike;
      }
    }
  }
  
  if (bestFlip > 0) {
    gammaFlip = bestFlip;
  } else if (totalNetGex < 0 && strikes.length > 0) {
    // Deeply negative gamma — flip is above observed range
    for (let i = strikes.length - 1; i >= 0; i--) {
      if (strikes[i].net_gex > 0 && strikes[i].strike > spot) {
        gammaFlip = strikes[i].strike;
        break;
      }
    }
    if (gammaFlip <= spot) gammaFlip = spot * 1.03;
  }

  // Find key levels
  let callWall = 0, callWallOI = 0;
  let putWall = 0, putWallOI = 0;
  let maxPosGamma = 0, maxPosGammaVal = 0;
  let maxNegGamma = 0, maxNegGammaVal = 0;
  let highestOI = 0, highestOIVal = 0;

  for (const s of strikes) {
    // Call wall = strike with highest call OI
    if (s.call_oi > callWallOI) {
      callWallOI = s.call_oi;
      callWall = s.strike;
    }
    // Put wall = strike with highest put OI
    if (s.put_oi > putWallOI) {
      putWallOI = s.put_oi;
      putWall = s.strike;
    }
    // Max positive gamma = strike with highest positive net GEX
    if (s.net_gex > maxPosGammaVal) {
      maxPosGammaVal = s.net_gex;
      maxPosGamma = s.strike;
    }
    // Max negative gamma = strike with most negative net GEX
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

  // 0DTE magnet: for the selected expiration, use max total OI as the magnet
  const zeroDteMagnet = highestOI;

  const gexData: ComputedGex = {
    symbol,
    underlying_price: spot,
    gamma_flip: Math.round(gammaFlip * 100) / 100,
    net_gex: Math.round(totalNetGex),
    net_gex_label: formatCompactGex(Math.round(totalNetGex)),
    as_of: new Date().toISOString(),
    strikes,
  };

  const levelsData: ComputedLevels = {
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
