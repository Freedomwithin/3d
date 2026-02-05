import { calculateIntegrity, computeGini, checkLpEligibility, LiquidityEvent } from './integrityEngine';
import assert from 'assert';

async function runTests() {
  console.log('Running Integrity Engine Tests...');

  // Test Data
  const events: LiquidityEvent[] = [
    { wallet: "A", poolId: "test", timestamp: 1, amount: 1000, type: "add" },
    { wallet: "A", poolId: "test", timestamp: 2, amount: -1000, type: "remove" },
    { wallet: "B", poolId: "test", timestamp: 1, amount: 100, type: "add" },
    { wallet: "B", poolId: "test", timestamp: 3600, amount: 50, type: "add" }
  ];

  // 1. Test calculateIntegrity
  const integrity = calculateIntegrity("test", events);
  console.log("Pool Integrity:", integrity);
  assert(integrity.giniScore >= 0 && integrity.giniScore <= 1, "Gini score should be between 0 and 1");
  assert(integrity.persistenceScore >= 0 && integrity.persistenceScore <= 1, "Persistence score should be between 0 and 1");

  // 2. Test Gini Calculation
  // Perfect equality
  const gini0 = computeGini([100, 100]);
  console.log("Gini [100, 100]:", gini0);
  assert(Math.abs(gini0) < 0.0001, "Gini for equal contributions should be 0");

  // Inequality
  const gini1 = computeGini([1, 99]);
  console.log("Gini [1, 99]:", gini1);
  assert(gini1 > 0.4, "Gini for [1, 99] should be high (approx 0.49)");

  // 3. Test LP Eligibility
  // Sybil check (mock returns 1 for "sybil")
  const sybilRes = await checkLpEligibility("sybil_user", events);
  console.log("Sybil Check:", sybilRes);
  assert(sybilRes.includes("SYBIL_BLOCKED") || sybilRes.includes("Ineligible"), "Sybil user should be blocked");

  // Hero check (mock returns 3 for "hero")
  // Hero needs low Gini.
  const heroEvents: LiquidityEvent[] = [
      { wallet: "hero_user", poolId: "t", timestamp: 1, amount: 100, type: "add" },
      { wallet: "hero_user", poolId: "t", timestamp: 2, amount: 50, type: "add" }
  ];
  const heroRes = await checkLpEligibility("hero_user", heroEvents);
  console.log("Hero Check:", heroRes);
  assert(heroRes.includes("LP_REWARD_ELIGIBLE"), "Hero user should be eligible");

  console.log('All tests passed!');
}

runTests().catch(err => {
  console.error('Test failed:', err);
  process.exit(1);
});
