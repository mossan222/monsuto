import { GACHA_2027 } from '../data/gacha2027';
import type { GachaConfig, OmakeGrant, RatePool } from '../data/gacha2027';

/** [0, 1) の乱数を返す関数。テストでは差し替える。 */
export type Rng = () => number;

/** 抽選をまたいで引き継ぐ値 */
export interface PullContext {
  hoshidamaCount: number;
  /** これまでの10連回数 */
  tenPullCount: number;
  goldOmakeIds: readonly string[];
}

export const INITIAL_PULL_CONTEXT: PullContext = {
  hoshidamaCount: 0,
  tenPullCount: 0,
  goldOmakeIds: [],
};

export interface HoshidamaResult {
  characterId: string;
  isKyupiin: boolean;
  /** 何枠目(0始まり)の直後に発動したか */
  afterIndex: number;
}

export interface OmakeResult {
  fixed: readonly OmakeGrant[];
  /** ランダムおまけのアイテムID（単発は1個、10連は重複ありで複数） */
  random: readonly string[];
  /** 金の新春おまけのアイテムID */
  gold: string | null;
}

export interface PullOutcome {
  kind: 'single' | 'ten';
  orbCost: number;
  characterIds: readonly string[];
  omake: OmakeResult;
  hoshidama: readonly HoshidamaResult[];
  /** 次の抽選に渡すコンテキスト */
  next: PullContext;
}

function pick<T>(list: readonly T[], rng: Rng): T {
  const item = list[Math.min(list.length - 1, Math.floor(rng() * list.length))];
  if (item === undefined) throw new Error('抽選対象が空');
  return item;
}

/** 枠を確率で選び、枠内から均等に1体選ぶ。 */
export function drawCharacterId(pools: readonly RatePool[], rng: Rng = Math.random): string {
  // 試算で大量に呼ぶため配列は作らない
  let total = 0;
  for (const pool of pools) if (pool.rate > 0) total += pool.rate;
  let remaining = rng() * total;
  let last: RatePool | undefined;
  for (const pool of pools) {
    if (!(pool.rate > 0)) continue;
    remaining -= pool.rate;
    if (remaining < 0) return pick(pool.characterIds, rng);
    last = pool;
  }
  // 浮動小数の誤差で抜けた場合は末尾の枠
  if (!last) throw new Error('抽選枠が空');
  return pick(last.characterIds, rng);
}

/** ホシ玉ガチャの抽選枠。all は★5-6全体、limited はそのうち限定のみ。比率は通常枠と同じ。 */
export function getHoshidamaPools(config: GachaConfig = GACHA_2027): {
  all: readonly RatePool[];
  limited: readonly RatePool[];
} {
  const characters = new Map(config.characters.map((c) => [c.id, c]));
  const all = config.pools.filter((pool) => pool.characterIds.every((id) => (characters.get(id)?.rarity ?? 0) >= 5));
  const limited = all.filter((pool) =>
    pool.characterIds.every((id) => characters.get(id)?.availability === 'limited'),
  );
  return { all, limited };
}

interface HoshidamaLookup {
  rarities: ReadonlyMap<string, number>;
  pools: ReturnType<typeof getHoshidamaPools>;
}

/** 設定は読み取り専用なので、参照テーブルは設定ごとに1回だけ作る */
const hoshidamaLookups = new WeakMap<GachaConfig, HoshidamaLookup>();

function getHoshidamaLookup(config: GachaConfig): HoshidamaLookup {
  let lookup = hoshidamaLookups.get(config);
  if (!lookup) {
    lookup = {
      rarities: new Map(config.characters.map((c) => [c.id, c.rarity])),
      pools: getHoshidamaPools(config),
    };
    hoshidamaLookups.set(config, lookup);
  }
  return lookup;
}

function resolveHoshidama(
  characterIds: readonly string[],
  startCount: number,
  rng: Rng,
  config: GachaConfig,
): { results: HoshidamaResult[]; count: number } {
  const { threshold, countRarity, timing, carryOver, kyupiinRate } = config.hoshidama;
  const { rarities, pools } = getHoshidamaLookup(config);
  const results: HoshidamaResult[] = [];
  let count = startCount;

  const trigger = (afterIndex: number) => {
    const isKyupiin = rng() < kyupiinRate;
    const characterId = drawCharacterId(isKyupiin ? pools.limited : pools.all, rng);
    results.push({ characterId, isKyupiin, afterIndex });
  };

  characterIds.forEach((id, index) => {
    if (rarities.get(id) !== countRarity) return;
    count += 1;
    if (timing === 'immediate' && count >= threshold) {
      trigger(index);
      count = 0;
    }
  });

  if (timing === 'after_pull') {
    while (count >= threshold) {
      trigger(characterIds.length - 1);
      count = carryOver ? count - threshold : 0;
    }
  }

  return { results, count };
}

export function pullSingle(
  context: PullContext = INITIAL_PULL_CONTEXT,
  rng: Rng = Math.random,
  config: GachaConfig = GACHA_2027,
): PullOutcome {
  const characterIds = [drawCharacterId(config.pools, rng)];
  const omake = pick(config.omake.singlePool, rng);
  const hoshidama = resolveHoshidama(characterIds, context.hoshidamaCount, rng, config);

  return {
    kind: 'single',
    orbCost: config.costs.single,
    characterIds,
    omake: { fixed: [], random: [omake], gold: null },
    hoshidama: hoshidama.results,
    next: { ...context, hoshidamaCount: hoshidama.count },
  };
}

export function pullTen(
  context: PullContext = INITIAL_PULL_CONTEXT,
  rng: Rng = Math.random,
  config: GachaConfig = GACHA_2027,
): PullOutcome {
  const characterIds = Array.from({ length: 10 }, () => drawCharacterId(config.pools, rng));
  const random = Array.from({ length: config.omake.tenRandomCount }, () => pick(config.omake.tenRandomPool, rng));
  const tenPullCount = context.tenPullCount + 1;

  let gold: string | null = null;
  if (config.goldOmake.tenPullNumbers.includes(tenPullCount)) {
    const remaining = config.goldOmake.items.filter((item) => !context.goldOmakeIds.includes(item.id));
    if (remaining.length > 0) gold = pick(remaining, rng).id;
  }

  const hoshidama = resolveHoshidama(characterIds, context.hoshidamaCount, rng, config);

  return {
    kind: 'ten',
    orbCost: config.costs.ten,
    characterIds,
    omake: { fixed: config.omake.tenFixed, random, gold },
    hoshidama: hoshidama.results,
    next: {
      hoshidamaCount: hoshidama.count,
      tenPullCount,
      goldOmakeIds: gold ? [...context.goldOmakeIds, gold] : context.goldOmakeIds,
    },
  };
}
