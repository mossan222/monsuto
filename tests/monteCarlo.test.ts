import { describe, expect, it } from 'vitest';
import { GACHA_2027 } from '../src/data/gacha2027';
import type { GachaConfig } from '../src/data/gacha2027';
import { analyzeCurrentStats, runUntilTarget, simulateBudget } from '../src/engine/monteCarlo';
import type { TargetSpec } from '../src/engine/monteCarlo';
import type { Rng } from '../src/engine/rng';
import { createGachaStore } from '../src/state/store';

/** 再現性のある乱数 (mulberry32) */
function seeded(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 指定した枠だけが出る設定。ホシ玉ガチャ用に他の枠も極小の率で残す */
function only(poolId: string): GachaConfig {
  return { ...GACHA_2027, pools: GACHA_2027.pools.map((p) => ({ ...p, rate: p.id === poolId ? 100 : p.rate * 1e-12 })) };
}

describe('runUntilTarget', () => {
  const targets: [string, TargetSpec, Record<string, number>][] = [
    ['thirteen_1', 'thirteen_1', { thirteen: 1 }],
    ['thirteen_2', 'thirteen_2', { thirteen: 2 }],
    ['newyear_comp', 'newyear_comp', { 'mebius-newyear': 1, 'kuon-newyear': 1 }],
    ['all_pickup_newyear', 'all_pickup_newyear', { thirteen: 1, 'mebius-newyear': 1, 'kuon-newyear': 1 }],
    ['custom', { preset: 'custom', counts: { nike: 2, el: 1 } }, { nike: 2, el: 1 }],
  ];

  it.each(targets)('%s: 条件を満たした10連で停止する', (_name, target, required) => {
    const met = (obtained: Readonly<Record<string, number>>) =>
      Object.entries(required).every(([id, count]) => (obtained[id] ?? 0) >= count);

    for (let seed = 1; seed <= 20; seed += 1) {
      const result = runUntilTarget(target, { maxPulls: 100000, rng: seeded(seed) });
      expect(result.required).toEqual(required);
      expect(result.achieved).toBe(true);
      expect(met(result.obtained)).toBe(true);
      expect(result.totalPulls).toBe(result.tenPulls * 10);
      expect(result.orbsSpent).toBe(result.tenPulls * 50);

      // 同じ乱数で1回手前まで引くと未達成
      const before = runUntilTarget(target, { maxPulls: result.totalPulls - 10, rng: seeded(seed) });
      expect(before.achieved).toBe(false);
      expect(met(before.obtained)).toBe(false);
    }
  });

  it('上限に達したら achieved: false で終了する（既定は2000連）', () => {
    // ホシ玉ガチャからも出ないように必要数を上げる
    const base = only('star4');
    const config = { ...base, hoshidama: { ...base.hoshidama, threshold: 100000 } };
    const result = runUntilTarget('thirteen_1', { config, rng: seeded(1) });
    expect(result).toMatchObject({ achieved: false, totalPulls: 2000, tenPulls: 200, orbsSpent: 10000 });
    expect(result.yen).toEqual({ normal: 555556, bulk: 500000 });
    expect(result.obtained).toEqual({ thirteen: 0 });
  });

  it('上限は10連単位で切り捨てる', () => {
    const options = { config: only('star4'), rng: seeded(1) };
    expect(runUntilTarget('thirteen_1', { ...options, maxPulls: 39 }).totalPulls).toBe(30);
    expect(runUntilTarget('thirteen_1', { ...options, maxPulls: 9 })).toMatchObject({ achieved: false, totalPulls: 0 });
  });

  it('内訳・ホシ玉・おまけが集計される', () => {
    const result = runUntilTarget('thirteen_1', { config: only('star4'), maxPulls: 100, rng: seeded(2) });
    // ★4が100体 → ホシ玉は10連終了後に1回ずつ、50個到達で2回
    expect(result.hoshidamaTriggers).toBe(2);
    expect(result.star5Count).toBe(2);
    expect(Object.values(result.star5Breakdown).reduce((a, b) => a + b, 0)).toBe(2);
    expect(Object.values(result.limitedBreakdown).reduce((a, b) => a + b, 0)).toBe(result.limitedCount);
    expect(result.omake['magic-stone']).toBe(50);
    expect(result.omake['konki']).toBe(5000);
    expect(result.omake['eiyu-no-sho']).toBe(1);
    expect(result.omake['daieiyu-no-sho']).toBe(1);
    const random = GACHA_2027.omake.tenRandomPool.reduce((sum, id) => sum + (result.omake[id] ?? 0), 0);
    expect(random).toBe(50);
    expect(result.next.tenPullCount).toBe(10);
  });

  it('不正な指定はエラー', () => {
    expect(() => runUntilTarget({ preset: 'custom', counts: {} })).toThrow();
    expect(() => runUntilTarget({ preset: 'custom', counts: { unknown: 1 } })).toThrow();
    expect(() => runUntilTarget({ preset: 'custom', counts: { thirteen: 0 } })).toThrow();
    expect(() => runUntilTarget('thirteen_1', { maxPulls: Infinity })).toThrow();
  });
});

describe('simulateBudget', () => {
  it('オーブ500個: 確率が理論値の範囲で、分布の合計が100%', () => {
    const result = simulateBudget(500, { trials: 10000, rng: seeded(7) });
    expect(result).toMatchObject({ trials: 10000, tenPulls: 10, singlePulls: 0, orbsUsed: 500 });

    // 通常100連(0.6%) + ホシ玉1回(5.6%) → 1 - 0.994^100 * 0.944 ≒ 48.3%
    expect(result.pickup.atLeast1).toBeGreaterThan(46);
    expect(result.pickup.atLeast1).toBeLessThan(51);
    expect(result.pickup.atLeast2).toBeLessThan(result.pickup.atLeast1);

    const { zero, one, two, threeOrMore } = result.pickupHistogram;
    expect(zero + one + two + threeOrMore).toBeCloseTo(100, 9);
    expect(zero + result.pickup.atLeast1).toBeCloseTo(100, 9);
    expect(result.limitedAtLeast1 + result.noLimitedRate).toBeCloseTo(100, 9);

    expect(result.newYear.comp).toBeLessThan(result.newYear.any);
    expect(result.noStar5Rate).toBeLessThanOrEqual(result.noLimitedRate);
    // 100連 × 12% + ホシ玉ほぼ1回
    expect(result.averageStar5).toBeGreaterThan(12.7);
    expect(result.averageStar5).toBeLessThan(13.3);
    expect(result.averageLimited).toBeLessThan(result.averageStar5);
    expect(result.averageHoshidama).toBeGreaterThan(0.99);
    expect(result.averageHoshidama).toBeLessThanOrEqual(1);
  });

  it('端数は単発に回し、5個未満は使わない', () => {
    const result = simulateBudget(73, { trials: 10, rng: seeded(1) });
    expect(result).toMatchObject({ tenPulls: 1, singlePulls: 4, orbsUsed: 70 });
  });

  it('開始時のホシ玉を反映する', () => {
    const context = { hoshidamaCount: 49, tenPullCount: 0, goldOmakeIds: [] };
    const result = simulateBudget(5, { trials: 100, context, config: only('star4'), rng: seeded(1) });
    expect(result.averageHoshidama).toBe(1);
    expect(result.noStar5Rate).toBe(0);
  });

  it('オーブ0個は全て0%', () => {
    const result = simulateBudget(0, { trials: 10 });
    expect(result.pickup.atLeast1).toBe(0);
    expect(result.noStar5Rate).toBe(100);
    expect(result.pickupHistogram.zero).toBe(100);
    expect(result.averageHoshidama).toBe(0);
  });

  it('不正な指定はエラー', () => {
    expect(() => simulateBudget(-1)).toThrow();
    expect(() => simulateBudget(NaN)).toThrow();
    expect(() => simulateBudget(500, { trials: 0 })).toThrow();
  });
});

describe('analyzeCurrentStats', () => {
  it('0連でも安全な値を返す', () => {
    const result = analyzeCurrentStats(createGachaStore().getState());
    expect(result).toMatchObject({ pulls: 0, score: 50, label: '未抽選' });
    for (const rate of [result.star5, result.limited]) {
      expect(rate).toMatchObject({ count: 0, actualRate: 0, diff: 0 });
    }
    expect(result.star5.expectedRate).toBeCloseTo(12, 9);
    expect(result.limited.expectedRate).toBeCloseTo(5.4, 9);
  });

  it('全て★4なら爆死。ホシ玉ガチャは実測率に含めない', () => {
    const store = createGachaStore({ config: only('star4'), rng: seeded(3) });
    for (let i = 0; i < 10; i += 1) store.pullTen();
    const result = analyzeCurrentStats(store.getState());

    expect(result.pulls).toBe(100);
    expect(result.star5).toMatchObject({ count: 0, actualRate: 0 });
    expect(result.star5.diff).toBeCloseTo(-12, 9);
    expect(result.hoshidama.triggers).toBe(2);
    expect(result.label).toBe('爆死');
  });

  it('全て目玉なら神引きで、スコアは上限80', () => {
    const store = createGachaStore({ config: only('thirteen'), rng: seeded(3) });
    store.pullTen();
    const result = analyzeCurrentStats(store.getState());

    expect(result.limited).toMatchObject({ count: 10, actualRate: 100 });
    expect(result).toMatchObject({ score: 80, label: '神引き' });
  });
});
