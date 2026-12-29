import { describe, expect, it, vi } from 'vitest';
import { createGachaStore } from '../src/state/store';

const sum = (record: Readonly<Record<string, number>>) => Object.values(record).reduce((a, b) => a + b, 0);

describe('store', () => {
  it('消費オーブ・金額・図鑑・おまけ・履歴を積み上げる', () => {
    const store = createGachaStore({ rng: () => 0.999999 }); // 常に★4
    store.pullSingle();
    store.pullTen();
    const state = store.getState();
    expect(state).toMatchObject({
      totalOrbsSpent: 55,
      totalYen: 3056, // 55個 × 10000円 / 180個
      hoshidamaCount: 11,
      tenPullCount: 1,
    });
    expect(sum(state.collection)).toBe(11);
    expect(sum(state.omakeInventory)).toBe(1 + 5 + 500 + 5);
    expect(state.history.map((h) => h.seq)).toEqual([1, 2]);
    // 2回目の抽選では同じ★4は初ゲ扱いにならない
    expect(state.history[1]!.effect.newIndexes).toEqual([]);
  });

  it('レート切替・購読・リセット', () => {
    const store = createGachaStore();
    const listener = vi.fn();
    const unsubscribe = store.subscribe(listener);

    store.pullTen();
    store.setRateMode('bulk');
    expect(store.getState().totalYen).toBe(2500); // 50個 × 10000円 / 200個

    store.reset();
    expect(store.getState()).toMatchObject({
      totalOrbsSpent: 0,
      totalYen: 0,
      rateMode: 'bulk',
      hoshidamaCount: 0,
      tenPullCount: 0,
      goldOmakeIds: [],
      collection: {},
      history: [],
    });
    expect(listener).toHaveBeenCalledTimes(3);

    unsubscribe();
    store.pullSingle();
    expect(listener).toHaveBeenCalledTimes(3);
  });
});
