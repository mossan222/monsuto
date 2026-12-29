import { GACHA_2027 } from '../data/gacha2027';
import type { Character, GachaConfig, RateMode } from '../data/gacha2027';
import { INITIAL_PULL_CONTEXT, pullSingle, pullTen } from './rng';
import type { PullContext, PullOutcome, Rng } from './rng';

// オート周回・確率試算・戦績分析。抽選は rng.ts の pullTen / pullSingle をそのまま使う。

export const DEFAULT_MAX_PULLS = 2000;
export const DEFAULT_TRIALS = 10000;

export type TargetPresetId = 'thirteen_1' | 'thirteen_2' | 'newyear_comp' | 'all_pickup_newyear';

export type TargetSpec = TargetPresetId | { preset: 'custom'; counts: Readonly<Record<string, number>> };

export interface AutoRunOptions {
  /** 安全上限（連）。10連単位で、超える分は引かない。ホシ玉ガチャは数えない */
  maxPulls?: number;
  /** 開始時のホシ玉・10連回数・取得済みの金おまけ */
  context?: PullContext;
  rng?: Rng;
  config?: GachaConfig;
}

export interface AutoRunResult {
  achieved: boolean;
  /** 目標: キャラID → 体数 */
  required: Readonly<Record<string, number>>;
  /** 目標キャラの獲得数: キャラID → 体数 */
  obtained: Readonly<Record<string, number>>;
  totalPulls: number;
  tenPulls: number;
  orbsSpent: number;
  yen: Record<RateMode, number>;
  hoshidamaTriggers: number;
  /** 以下の獲得数はホシ玉ガチャ分を含む */
  star5Count: number;
  limitedCount: number;
  star5Breakdown: Readonly<Record<string, number>>;
  limitedBreakdown: Readonly<Record<string, number>>;
  /** 固定・ランダム・金おまけの合計: アイテムID → 個数 */
  omake: Readonly<Record<string, number>>;
  /** 続きから引くためのコンテキスト */
  next: PullContext;
}

export interface BudgetOptions {
  trials?: number;
  context?: PullContext;
  rng?: Rng;
  config?: GachaConfig;
}

/** 確率はすべて % */
export interface BudgetResult {
  trials: number;
  orbs: number;
  orbsUsed: number;
  tenPulls: number;
  singlePulls: number;
  /** 目玉（isPickup = サーティーン） */
  pickup: { atLeast1: number; atLeast2: number };
  /** 正月枠: いずれか1体以上 / 全種コンプ */
  newYear: { any: number; comp: number };
  limitedAtLeast1: number;
  noStar5Rate: number;
  noLimitedRate: number;
  averageStar5: number;
  averageLimited: number;
  averageHoshidama: number;
  pickupHistogram: { zero: number; one: number; two: number; threeOrMore: number };
}

export interface StatsSource {
  history: readonly { outcome: PullOutcome }[];
}

export type LuckLabel = '未抽選' | '爆死' | 'やや渋' | '並' | '絶好調' | '神引き';

export interface RateComparison {
  count: number;
  /** 実測排出率(%) */
  actualRate: number;
  /** 理論値(%) */
  expectedRate: number;
  /** actualRate - expectedRate。0連時は0 */
  diff: number;
}

export interface LuckAnalysis {
  /** 通常枠の抽選数（ホシ玉ガチャは含まない） */
  pulls: number;
  star5: RateComparison;
  limited: RateComparison;
  hoshidama: { triggers: number; limitedCount: number };
  /** 偏差値風スコア。理論値どおりで50、20〜80に丸める */
  score: number;
  label: LuckLabel;
}

const mapCharacters = (config: GachaConfig): Map<string, Character> => new Map(config.characters.map((c) => [c.id, c]));

const increment = (counts: Record<string, number>, id: string, amount = 1) => {
  counts[id] = (counts[id] ?? 0) + amount;
};

export function orbsToYen(orbs: number, mode: RateMode, config: GachaConfig = GACHA_2027): number {
  const rate = config.orbRates[mode];
  return Math.round((orbs * rate.yen) / rate.orbs);
}

export function resolveTarget(target: TargetSpec, config: GachaConfig = GACHA_2027): Record<string, number> {
  const pickups = config.characters.filter((c) => c.isPickup).map((c) => c.id);
  const newYears = config.characters.filter((c) => c.isNewYear).map((c) => c.id);
  const each = (ids: readonly string[], count: number) => Object.fromEntries(ids.map((id) => [id, count]));

  let required: Record<string, number>;
  if (typeof target !== 'string') required = { ...target.counts };
  else if (target === 'thirteen_1') required = each(pickups, 1);
  else if (target === 'thirteen_2') required = each(pickups, 2);
  else if (target === 'newyear_comp') required = each(newYears, 1);
  else required = each([...pickups, ...newYears], 1);

  const entries = Object.entries(required);
  if (entries.length === 0) throw new Error('目標キャラが空');
  const characters = mapCharacters(config);
  for (const [id, count] of entries) {
    if (!characters.has(id)) throw new Error(`未定義のキャラID ${id}`);
    if (!Number.isInteger(count) || count <= 0) throw new Error(`目標体数が不正: ${id}`);
  }
  return required;
}

/** 目標がそろうか上限に達するまで10連を繰り返す。 */
export function runUntilTarget(target: TargetSpec, options: AutoRunOptions = {}): AutoRunResult {
  const { maxPulls = DEFAULT_MAX_PULLS, rng = Math.random, config = GACHA_2027 } = options;
  if (!Number.isFinite(maxPulls) || maxPulls < 0) throw new Error('maxPulls は0以上の有限値');

  const required = resolveTarget(target, config);
  const characters = mapCharacters(config);
  const obtained: Record<string, number> = Object.fromEntries(Object.keys(required).map((id) => [id, 0]));
  const star5Breakdown: Record<string, number> = {};
  const limitedBreakdown: Record<string, number> = {};
  const omake: Record<string, number> = {};

  let context = options.context ?? INITIAL_PULL_CONTEXT;
  let achieved = false;
  let tenPulls = 0;
  let orbsSpent = 0;
  let hoshidamaTriggers = 0;
  let star5Count = 0;
  let limitedCount = 0;

  const acquire = (id: string) => {
    if (id in obtained) increment(obtained, id);
    const character = characters.get(id);
    if (!character || character.rarity < 5) return;
    star5Count += 1;
    increment(star5Breakdown, id);
    if (character.availability !== 'limited') return;
    limitedCount += 1;
    increment(limitedBreakdown, id);
  };

  const maxTenPulls = Math.floor(maxPulls / 10);
  while (!achieved && tenPulls < maxTenPulls) {
    const outcome = pullTen(context, rng, config);
    context = outcome.next;
    tenPulls += 1;
    orbsSpent += outcome.orbCost;
    hoshidamaTriggers += outcome.hoshidama.length;

    outcome.characterIds.forEach(acquire);
    for (const result of outcome.hoshidama) acquire(result.characterId);

    const { fixed, random, gold } = outcome.omake;
    for (const grant of fixed) increment(omake, grant.itemId, grant.count);
    for (const id of random) increment(omake, id);
    if (gold) increment(omake, gold);

    achieved = Object.entries(required).every(([id, count]) => (obtained[id] ?? 0) >= count);
  }

  return {
    achieved,
    required,
    obtained,
    totalPulls: tenPulls * 10,
    tenPulls,
    orbsSpent,
    yen: { normal: orbsToYen(orbsSpent, 'normal', config), bulk: orbsToYen(orbsSpent, 'bulk', config) },
    hoshidamaTriggers,
    star5Count,
    limitedCount,
    star5Breakdown,
    limitedBreakdown,
    omake,
    next: context,
  };
}

/** orbs を10連＋端数の単発に使い切る試行を繰り返し、獲得確率を集計する。 */
export function simulateBudget(orbs: number, options: BudgetOptions = {}): BudgetResult {
  const { trials = DEFAULT_TRIALS, context = INITIAL_PULL_CONTEXT, rng = Math.random, config = GACHA_2027 } = options;
  if (!Number.isFinite(orbs) || orbs < 0) throw new Error('オーブ数は0以上の有限値');
  if (!Number.isInteger(trials) || trials <= 0) throw new Error('試行回数は1以上の整数');

  const tenPulls = Math.floor(orbs / config.costs.ten);
  const singlePulls = Math.floor((orbs - tenPulls * config.costs.ten) / config.costs.single);
  const characters = mapCharacters(config);
  const newYearIds = config.characters.filter((c) => c.isNewYear).map((c) => c.id);

  // 体数の分布: 0, 1, 2, 3体以上
  const histogram: [number, number, number, number] = [0, 0, 0, 0];
  let newYearAny = 0;
  let newYearComp = 0;
  let noStar5 = 0;
  let noLimited = 0;
  let star5Total = 0;
  let limitedTotal = 0;
  let hoshidamaTotal = 0;

  const newYearGot = new Set<string>();
  let pickup = 0;
  let star5 = 0;
  let limited = 0;
  const acquire = (id: string) => {
    const character = characters.get(id);
    if (!character || character.rarity < 5) return;
    star5 += 1;
    if (character.availability === 'limited') limited += 1;
    if (character.isPickup) pickup += 1;
    if (character.isNewYear) newYearGot.add(id);
  };

  for (let trial = 0; trial < trials; trial += 1) {
    newYearGot.clear();
    pickup = 0;
    star5 = 0;
    limited = 0;
    let current = context;

    for (let i = 0; i < tenPulls + singlePulls; i += 1) {
      const outcome = (i < tenPulls ? pullTen : pullSingle)(current, rng, config);
      current = outcome.next;
      outcome.characterIds.forEach(acquire);
      for (const result of outcome.hoshidama) acquire(result.characterId);
      hoshidamaTotal += outcome.hoshidama.length;
    }

    histogram[Math.min(pickup, 3) as 0 | 1 | 2 | 3] += 1;
    if (newYearGot.size > 0) newYearAny += 1;
    if (newYearIds.length > 0 && newYearGot.size === newYearIds.length) newYearComp += 1;
    if (star5 === 0) noStar5 += 1;
    if (limited === 0) noLimited += 1;
    star5Total += star5;
    limitedTotal += limited;
  }

  const percent = (count: number) => (count * 100) / trials;
  const [zero, one, two, threeOrMore] = histogram;

  return {
    trials,
    orbs,
    orbsUsed: tenPulls * config.costs.ten + singlePulls * config.costs.single,
    tenPulls,
    singlePulls,
    pickup: { atLeast1: percent(one + two + threeOrMore), atLeast2: percent(two + threeOrMore) },
    newYear: { any: percent(newYearAny), comp: percent(newYearComp) },
    limitedAtLeast1: percent(trials - noLimited),
    noStar5Rate: percent(noStar5),
    noLimitedRate: percent(noLimited),
    averageStar5: star5Total / trials,
    averageLimited: limitedTotal / trials,
    averageHoshidama: hoshidamaTotal / trials,
    pickupHistogram: {
      zero: percent(zero),
      one: percent(one),
      two: percent(two),
      threeOrMore: percent(threeOrMore),
    },
  };
}

/** 二項分布で、実測が理論値から何標準偏差離れているか */
function zScore(count: number, pulls: number, probability: number): number {
  const variance = pulls * probability * (1 - probability);
  return variance > 0 ? (count - pulls * probability) / Math.sqrt(variance) : 0;
}

function luckLabel(score: number): LuckLabel {
  if (score >= 70) return '神引き';
  if (score >= 60) return '絶好調';
  if (score >= 45) return '並';
  if (score >= 38) return 'やや渋';
  return '爆死';
}

/**
 * 通常枠の実測排出率を理論値と比べる（ホシ玉ガチャは★5-6確定なので率に含めない）。
 * score は ★5-6 と限定の標準偏差値の平均から 50 + 10z。
 */
export function analyzeCurrentStats(state: StatsSource, config: GachaConfig = GACHA_2027): LuckAnalysis {
  const characters = mapCharacters(config);
  const isStar5 = (id: string) => (characters.get(id)?.rarity ?? 0) >= 5;
  const isLimited = (id: string) => isStar5(id) && characters.get(id)?.availability === 'limited';

  const slots = state.history.flatMap((entry) => entry.outcome.characterIds);
  const hoshidama = state.history.flatMap((entry) => entry.outcome.hoshidama);
  const pulls = slots.length;

  const totalRate = config.pools.reduce((sum, pool) => sum + pool.rate, 0);
  const expected = (matches: (id: string) => boolean) =>
    config.pools.filter((pool) => pool.characterIds.every(matches)).reduce((sum, pool) => sum + pool.rate, 0) /
    totalRate;

  const compare = (matches: (id: string) => boolean): RateComparison & { z: number } => {
    const count = slots.filter(matches).length;
    const probability = expected(matches);
    const actualRate = pulls > 0 ? (count * 100) / pulls : 0;
    const expectedRate = probability * 100;
    return {
      count,
      actualRate,
      expectedRate,
      diff: pulls > 0 ? actualRate - expectedRate : 0,
      z: zScore(count, pulls, probability),
    };
  };

  const { z: star5Z, ...star5 } = compare(isStar5);
  const { z: limitedZ, ...limited } = compare(isLimited);
  const raw = 50 + 5 * (star5Z + limitedZ);
  const score = Math.round(Math.min(80, Math.max(20, raw)) * 10) / 10;

  return {
    pulls,
    star5,
    limited,
    hoshidama: {
      triggers: hoshidama.length,
      limitedCount: hoshidama.filter((result) => isLimited(result.characterId)).length,
    },
    score,
    label: pulls > 0 ? luckLabel(score) : '未抽選',
  };
}
