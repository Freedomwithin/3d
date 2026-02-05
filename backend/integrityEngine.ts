// integrityEngine.ts - TrustChain LP Integrity Engine v2.0.0

export interface LiquidityEvent {
  wallet: string;
  poolId: string;
  timestamp: number;
  amount: number;
  type: 'add' | 'remove';
}

export interface IntegrityScores {
  giniScore: number;
  persistenceScore: number;
  extractivenessScore: number;
}

// MAIN EXPORT
export function calculateIntegrity(poolId: string, events: LiquidityEvent[]): IntegrityScores {
  const contributions = computeWalletContributions(events);
  const gini = computeGini(contributions);
  const persistence = timeWeightedPersistence(events);
  return {
    giniScore: gini,
    persistenceScore: persistence,
    extractivenessScore: gini * (1 - persistence)
  };
}

// ALL EXPORTS
export function computeWalletContributions(events: LiquidityEvent[]): number[] {
  const walletTotals: Record<string, number> = {};
  for (const event of events) {
    walletTotals[event.wallet] = (walletTotals[event.wallet] || 0) + event.amount;
  }
  return Object.values(walletTotals).filter(v => v > 0);
}

export function computeGini(contributions: number[]): number {
  const n = contributions.length;
  if (n < 2) return 0;
  const sorted = [...contributions].sort((a, b) => a - b);
  let sum = 0;
  for (let i = 0; i < n; i++) {
    sum += sorted[i] * (2 * i - n + 1);
  }
  const total = sorted.reduce((a, b) => a + b, 0);
  return total > 0 ? sum / (n * total) : 0;
}

export async function checkLpEligibility(walletAddress: string, events: LiquidityEvent[]): Promise<string> {
  const fairScoreTier = await mockFairScaleApi(walletAddress);

  // Filter events for this wallet and get absolute amounts
  const walletAmounts = events
      .filter(e => e.wallet === walletAddress)
      .map(e => Math.abs(e.amount));

  // Compute Gini of this wallet's trades
  const giniScore = computeGini(walletAmounts);

  if (giniScore > 0.3 || fairScoreTier < 2) {
      return "SYBIL_BLOCKED - Ineligible for LP rewards";
  }
  return "LP_REWARD_ELIGIBLE - Fair provider verified";
}

async function mockFairScaleApi(walletAddress: string): Promise<number> {
  // Mock implementation
  // Sybil wallet examples
  if (walletAddress.includes("sybil")) return 1;
  // Real LP examples
  if (walletAddress.includes("hero")) return 3;
  // Default
  return 2;
}

export function timeWeightedPersistence(events: LiquidityEvent[]): number {
  const windows = [1, 10, 3600];
  let totalScore = 0;
  let windowCount = 0;
  for (const window of windows) {
    const windowScore = calculateWindowPersistence(events, window);
    totalScore += windowScore;
    windowCount++;
  }
  return windowCount > 0 ? totalScore / windowCount : 0;
}

export function calculateWindowPersistence(events: LiquidityEvent[], windowSize: number): number {
  const sessions: Record<string, { start: number; end: number | null }[]> = {};
  for (const event of events) {
    const wallet = event.wallet;
    if (!sessions[wallet]) sessions[wallet] = [];
    const lastSession = sessions[wallet][sessions[wallet].length - 1];
    if (event.type === 'add') {
      if (!lastSession || lastSession.end !== undefined) {
        sessions[wallet].push({ start: event.timestamp, end: null });
      }
    } else {
      if (lastSession && lastSession.end === null) {
        lastSession.end = event.timestamp;
      }
    }
  }

  let totalPersistence = 0;
  let walletCount = 0;
  for (const walletSessions of Object.values(sessions)) {
    for (const session of walletSessions) {
      if (session.end !== null) {
        const duration = session.end - session.start;
        const normalized = Math.min(duration / windowSize, 1);
        totalPersistence += normalized > 0.1 ? normalized : 0;
      }
    }
    walletCount++;
  }
  return walletCount > 0 ? totalPersistence / walletCount : 0;
}

// TEST DIRECTLY FROM ENGINE
if (require.main === module) {
  const events: LiquidityEvent[] = [
    { wallet: "A", poolId: "test", timestamp: 1, amount: 1000, type: "add" },
    { wallet: "A", poolId: "test", timestamp: 2, amount: -1000, type: "remove" },
    { wallet: "B", poolId: "test", timestamp: 1, amount: 100, type: "add" },
    { wallet: "B", poolId: "test", timestamp: 3600, amount: 50, type: "add" }
  ];
  console.log("Pool Integrity:", calculateIntegrity("test", events));

  // Test Gini Fix
  // Perfect equality: [100, 100]. Gini should be 0.
  console.log("Gini [100, 100]:", computeGini([100, 100]));
  // Extreme inequality: [0, 100] (but we usually filter > 0). Let's say [1, 99].
  // Gini should be near 0.5 (or 0.49).
  // Formula for [x, y]: |x-y| / 2(x+y). |98|/200 = 0.49.
  console.log("Gini [1, 99]:", computeGini([1, 99]));

  // Test Gatekeeper
  (async () => {
    // Sybil: Tier 1
    const sybilRes = await checkLpEligibility("sybil_user", events);
    console.log("Sybil Check:", sybilRes);

    // Hero: Tier 3. Need Low Gini.
    // Wallet "B" has amounts 100 and 50.
    // [50, 100]. Diff=50. Mean=75. G = 50 / (2*2*75) = 50/300 = 0.166.
    // 0.166 < 0.3. So should pass if Tier >= 2.
    // Hero mock returns 3.
    const heroRes = await checkLpEligibility("hero_user", [
        { wallet: "hero_user", poolId: "t", timestamp: 1, amount: 100, type: "add" },
        { wallet: "hero_user", poolId: "t", timestamp: 2, amount: 50, type: "add" }
    ]);
    console.log("Hero Check:", heroRes);

    // Bad Gini User: Tier 2 but Gini > 0.3.
    // [1, 1000]. Gini ~ 0.5.
    const badGiniRes = await checkLpEligibility("user_bad_gini", [
        { wallet: "user_bad_gini", poolId: "t", timestamp: 1, amount: 1, type: "add" },
        { wallet: "user_bad_gini", poolId: "t", timestamp: 2, amount: 1000, type: "add" }
    ]);
    console.log("Bad Gini Check:", badGiniRes);
  })();
}
