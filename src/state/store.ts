import { GACHA_2027, validateGachaConfig } from '../data/gacha2027';
import type { GachaConfig, RateMode } from '../data/gacha2027';
import { resolveEffects } from '../engine/effectResolver';
import type { EffectPlan } from '../engine/effectResolver';
import { INITIAL_PULL_CONTEXT, pullSingle, pullTen } from '../engine/rng';
import type { PullContext, PullOutcome, Rng } from '../engine/rng';

export type { RateMode } from '../data/gacha2027';
export type { EffectPlan, EffectType, SlotEffect } from '../engine/effectResolver';
export type { HoshidamaResult, OmakeResult, PullContext, PullOutcome, Rng } from '../engine/rng';

export interface HistoryEntry {
  /** 1始まりの通し番号 */
  seq: number;
  outcome: PullOutcome;
  effect: EffectPlan;
}

export interface GachaState extends PullContext {
  totalOrbsSpent: number;
  /** rateMode で換算した累計金額（円） */
  totalYen: number;
  rateMode: RateMode;
  /** 図鑑: キャラID → 獲得数 */
  collection: Readonly<Record<string, number>>;
  /** おまけ（金の新春おまけ含む）: アイテムID → 所持数 */
  omakeInventory: Readonly<Record<string, number>>;
  /** 古い順 */
  history: readonly HistoryEntry[];
}

export type GachaListener = (state: GachaState) => void;

export interface GachaStore {
  pullSingle(): HistoryEntry;
  pullTen(): HistoryEntry;
  /** 換算レートの選択は保持し、それ以外を初期化する */
  reset(): void;
  setRateMode(mode: RateMode): void;
  getState(): GachaState;
  /** 戻り値を呼ぶと購読解除 */
  subscribe(listener: GachaListener): () => void;
}

export interface GachaStoreOptions {
  config?: GachaConfig;
  rng?: Rng;
  rateMode?: RateMode;
}

function addCounts(
  base: Readonly<Record<string, number>>,
  entries: readonly (readonly [string, number])[],
): Record<string, number> {
  const next = { ...base };
  for (const [id, count] of entries) next[id] = (next[id] ?? 0) + count;
  return next;
}

export function createGachaStore(options: GachaStoreOptions = {}): GachaStore {
  const { config = GACHA_2027, rng = Math.random, rateMode = 'normal' } = options;
  const validation = validateGachaConfig(config);
  if (!validation.ok) throw new Error(`ガチャ設定が不正: ${validation.errors.join(' / ')}`);

  const listeners = new Set<GachaListener>();
  const toYen = (orbs: number, mode: RateMode) => {
    const rate = config.orbRates[mode];
    return Math.round((orbs * rate.yen) / rate.orbs);
  };
  const initialState = (mode: RateMode): GachaState => ({
    ...INITIAL_PULL_CONTEXT,
    totalOrbsSpent: 0,
    totalYen: 0,
    rateMode: mode,
    collection: {},
    omakeInventory: {},
    history: [],
  });

  let state = initialState(rateMode);

  const update = (next: GachaState) => {
    state = next;
    for (const listener of listeners) listener(state);
  };

  const pull = (draw: typeof pullSingle): HistoryEntry => {
    const outcome = draw(state, rng, config);
    const effect = resolveEffects(outcome, Object.keys(state.collection), config);
    const entry: HistoryEntry = { seq: state.history.length + 1, outcome, effect };
    const totalOrbsSpent = state.totalOrbsSpent + outcome.orbCost;
    const { fixed, random, gold } = outcome.omake;

    update({
      ...state,
      hoshidamaCount: outcome.next.hoshidamaCount,
      tenPullCount: outcome.next.tenPullCount,
      goldOmakeIds: outcome.next.goldOmakeIds,
      totalOrbsSpent,
      totalYen: toYen(totalOrbsSpent, state.rateMode),
      collection: addCounts(
        state.collection,
        [...outcome.characterIds, ...outcome.hoshidama.map((h) => h.characterId)].map((id) => [id, 1]),
      ),
      omakeInventory: addCounts(state.omakeInventory, [
        ...fixed.map((grant) => [grant.itemId, grant.count] as const),
        ...random.map((id) => [id, 1] as const),
        ...(gold ? [[gold, 1] as const] : []),
      ]),
      history: [...state.history, entry],
    });
    return entry;
  };

  return {
    pullSingle: () => pull(pullSingle),
    pullTen: () => pull(pullTen),
    reset: () => update(initialState(state.rateMode)),
    setRateMode: (mode) => update({ ...state, rateMode: mode, totalYen: toYen(state.totalOrbsSpent, mode) }),
    getState: () => state,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

/** UI から使う既定のストア */
export const gachaStore: GachaStore = createGachaStore();
