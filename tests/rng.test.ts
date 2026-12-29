import { describe, expect, it } from 'vitest';
import { GACHA_2027, validateGachaConfig } from '../src/data/gacha2027';
import type { GachaConfig, HoshidamaConfig } from '../src/data/gacha2027';
import { resolveEffects } from '../src/engine/effectResolver';
import { INITIAL_PULL_CONTEXT, pullSingle, pullTen } from '../src/engine/rng';
import type { PullContext, PullOutcome, Rng } from '../src/engine/rng';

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

const characters = new Map(GACHA_2027.characters.map((c) => [c.id, c]));

/** 通常枠が実質必ず★4になる設定（ホシ玉ガチャ用に★5-6の比率は保つ） */
function allStar4(hoshidama: Partial<HoshidamaConfig> = {}): GachaConfig {
  return {
    ...GACHA_2027,
    pools: GACHA_2027.pools.map((p) => ({ ...p, rate: p.id === 'star4' ? 100 : p.rate * 1e-12 })),
    hoshidama: { ...GACHA_2027.hoshidama, ...hoshidama },
  };
}

const withCount = (hoshidamaCount: number): PullContext => ({ ...INITIAL_PULL_CONTEXT, hoshidamaCount });

describe('ガチャ設定', () => {
  it('確率テーブルの合計が100.0%で、検証を通る', () => {
    expect(GACHA_2027.pools.reduce((sum, p) => sum + p.rate, 0)).toBeCloseTo(100, 9);
    expect(validateGachaConfig()).toEqual({ ok: true, errors: [] });
  });

  it('AGENTS.md 4.1 の内訳どおり', () => {
    const perCharacter = new Map(
      GACHA_2027.pools.flatMap((p) => p.characterIds.map((id) => [id, p.rate / p.characterIds.length] as const)),
    );
    const rateOf = (name: string) => perCharacter.get(GACHA_2027.characters.find((c) => c.name === name)!.id);
    const total = (filter: (id: string) => boolean) =>
      [...perCharacter].reduce((sum, [id, rate]) => (filter(id) ? sum + rate : sum), 0);

    expect(rateOf('サーティーン')).toBeCloseTo(0.6, 9);
    expect(characters.get('thirteen')!.element).toBe('water');
    for (const name of ['メビウス（正月）', '久遠（正月）', 'マサムネ', 'メビウス', '久遠', 'エボニー＆アイボリー']) {
      expect(rateOf(name)).toBeCloseTo(0.4, 9);
    }
    for (const name of ['ナイトメア', 'ニケ', 'エル', 'カグヤ', 'マギア', 'リンネ']) {
      expect(rateOf(name)).toBeCloseTo(0.4, 9);
    }
    expect(total((id) => characters.get(id)!.availability === 'limited')).toBeCloseTo(5.4, 9);
    expect(total((id) => characters.get(id)!.availability === 'permanent' && characters.get(id)!.rarity >= 5))
      .toBeCloseTo(6.6, 9);
    expect(total((id) => characters.get(id)!.rarity === 4)).toBeCloseTo(88, 9);
  });

  it('合計が100%でない設定や未定義IDを弾く', () => {
    const broken: GachaConfig = {
      ...GACHA_2027,
      pools: [{ id: 'x', label: 'x', rate: 99.9, characterIds: ['missing'] }],
    };
    const { ok, errors } = validateGachaConfig(broken);
    expect(ok).toBe(false);
    expect(errors.join()).toContain('99.9%');
    expect(errors.join()).toContain('missing');
  });

  it('限定と恒常が混在する枠を弾く', () => {
    const mixed: GachaConfig = {
      ...GACHA_2027,
      pools: [
        { id: 'mixed', label: 'mixed', rate: 12, characterIds: ['thirteen', 'permanent-a'] },
        { id: 'star4', label: '★4', rate: 88, characterIds: ['star4-a'] },
      ],
    };
    expect(validateGachaConfig(mixed).errors).toContain('pools/mixed: 限定と恒常が混在');
  });
});

describe('抽選', () => {
  it('単発はオーブ5個・キャラ1体・タスX3種からランダム1体', () => {
    const rng = seeded(1);
    const seen = new Set<string>();
    for (let i = 0; i < 100; i++) {
      const outcome = pullSingle(INITIAL_PULL_CONTEXT, rng);
      expect(outcome.orbCost).toBe(5);
      expect(outcome.characterIds).toHaveLength(1);
      expect(outcome.omake.fixed).toEqual([]);
      expect(outcome.omake.random).toHaveLength(1);
      expect(outcome.omake.gold).toBeNull();
      expect(outcome.next.tenPullCount).toBe(0);
      seen.add(outcome.omake.random[0]!);
    }
    expect([...seen].sort()).toEqual(['hp-tasux', 'power-tasux', 'speed-tasux']);
  });

  it('10連はオーブ50個・キャラ10体・固定おまけ+10種からランダム5個', () => {
    const rng = seeded(1);
    const seen = new Set<string>();
    let duplicated = false;
    for (let i = 0; i < 100; i++) {
      const outcome = pullTen(INITIAL_PULL_CONTEXT, rng);
      expect(outcome.orbCost).toBe(50);
      expect(outcome.characterIds).toHaveLength(10);
      expect(outcome.omake.fixed).toEqual([
        { itemId: 'magic-stone', count: 5 },
        { itemId: 'konki', count: 500 },
      ]);
      expect(outcome.omake.random).toHaveLength(5);
      expect(outcome.next.tenPullCount).toBe(1);
      outcome.omake.random.forEach((id) => seen.add(id));
      duplicated ||= new Set(outcome.omake.random).size < 5;
    }
    expect([...seen].sort()).toEqual([...GACHA_2027.omake.tenRandomPool].sort());
    expect(duplicated).toBe(true);
  });

  it('10万連で★5-6が12.0%、サーティーンが0.6%に収束する', () => {
    const rng = seeded(2027);
    let context = INITIAL_PULL_CONTEXT;
    let high = 0;
    let thirteen = 0;
    for (let i = 0; i < 10_000; i++) {
      const outcome = pullTen(context, rng);
      context = outcome.next;
      for (const id of outcome.characterIds) {
        if (characters.get(id)!.rarity >= 5) high++;
        if (id === 'thirteen') thirteen++;
      }
    }
    // 許容幅は約4σ
    expect(Math.abs(high / 100_000 - 0.12)).toBeLessThan(0.004);
    expect(Math.abs(thirteen / 100_000 - 0.006)).toBeLessThan(0.001);
  });
});

describe('ホシ玉', () => {
  it('★4のみ1個ずつ加算される', () => {
    const rng = seeded(7);
    for (let i = 0; i < 100; i++) {
      const outcome = pullTen(INITIAL_PULL_CONTEXT, rng);
      const star4 = outcome.characterIds.filter((id) => characters.get(id)!.rarity === 4).length;
      expect(outcome.next.hoshidamaCount).toBe(star4);
    }
  });

  it('50到達で★5-6確定のホシ玉ガチャが発動する', () => {
    const config = allStar4();
    const rng = seeded(3);
    let context = INITIAL_PULL_CONTEXT;
    for (let i = 1; i <= 5; i++) {
      const outcome = pullTen(context, rng, config);
      context = outcome.next;
      expect(outcome.hoshidama).toHaveLength(i === 5 ? 1 : 0);
      if (i === 5) {
        expect(characters.get(outcome.hoshidama[0]!.characterId)!.rarity).toBeGreaterThanOrEqual(5);
      }
    }
    expect(context.hoshidamaCount).toBe(0);

    const single = pullSingle(withCount(49), rng, config);
    expect(single.hoshidama).toHaveLength(1);
    expect(single.next.hoshidamaCount).toBe(0);
  });

  it('既定では10連終了後に発動し、超過分は持ち越さない', () => {
    const outcome = pullTen(withCount(45), seeded(4), allStar4());
    expect(outcome.hoshidama.map((h) => h.afterIndex)).toEqual([9]);
    expect(outcome.next.hoshidamaCount).toBe(0);
  });

  it('設定で超過持ち越し・即時発動に切り替えられる', () => {
    const carried = pullTen(withCount(45), seeded(4), allStar4({ carryOver: true }));
    expect(carried.next.hoshidamaCount).toBe(5);

    const immediate = pullTen(withCount(45), seeded(4), allStar4({ timing: 'immediate' }));
    expect(immediate.hoshidama.map((h) => h.afterIndex)).toEqual([4]);
    expect(immediate.next.hoshidamaCount).toBe(5);
  });

  it('キュピーンは10%で限定確定、それ以外は★5-6の内訳どおり', () => {
    const rng = seeded(5);
    const config = allStar4();
    const trials = 100_000;
    let kyupiin = 0;
    let normalLimited = 0;
    for (let i = 0; i < trials; i++) {
      const [bonus] = pullSingle(withCount(49), rng, config).hoshidama;
      const character = characters.get(bonus!.characterId)!;
      expect(character.rarity).toBeGreaterThanOrEqual(5);
      if (bonus!.isKyupiin) {
        kyupiin++;
        expect(character.availability).toBe('limited');
      } else if (character.availability === 'limited') {
        normalLimited++;
      }
    }
    expect(Math.abs(kyupiin / trials - 0.1)).toBeLessThan(0.004);
    // 非キュピーン時の限定割合は 5.4 / 12.0 = 45%
    expect(Math.abs(normalLimited / (trials - kyupiin) - 0.45)).toBeLessThan(0.007);
  });
});

describe('金の新春おまけ', () => {
  it('10連の5回目と10回目だけで、重複せず両方揃う', () => {
    const firstPicks = new Set<string>();
    for (let seed = 0; seed < 100; seed++) {
      const rng = seeded(seed);
      let context = INITIAL_PULL_CONTEXT;
      const golds: (string | null)[] = [];
      for (let i = 0; i < 15; i++) {
        const outcome = pullTen(context, rng);
        context = outcome.next;
        golds.push(outcome.omake.gold);
      }
      expect(golds.flatMap((g, i) => (g ? [i + 1] : []))).toEqual([5, 10]);
      expect([...context.goldOmakeIds].sort()).toEqual(['daieiyu-no-sho', 'eiyu-no-sho']);
      firstPicks.add(golds[4]!);
    }
    expect(firstPicks.size).toBe(2);
  });
});

describe('effectResolver', () => {
  const outcomeOf = (characterIds: string[], hoshidama: PullOutcome['hoshidama'] = []): PullOutcome => ({
    kind: 'ten',
    orbCost: 50,
    characterIds,
    omake: { fixed: [], random: [], gold: null },
    hoshidama,
    next: INITIAL_PULL_CONTEXT,
  });

  it('未所持の恒常★5-6は stop_new、所持済みは演出なし', () => {
    const outcome = outcomeOf(['star4-a', 'permanent-a']);
    const fresh = resolveEffects(outcome, ['star4-a']);
    expect(fresh).toMatchObject({ effect: 'stop_new', targetIndex: 1, newIndexes: [1] });

    const owned = resolveEffects(outcome, ['star4-a', 'permanent-a']);
    expect(owned).toMatchObject({ effect: 'none', targetIndex: null, newIndexes: [] });
  });

  it('未所持の★4は初ゲだが止まる演出はなし', () => {
    const plan = resolveEffects(outcomeOf(['star4-a']), []);
    expect(plan).toMatchObject({ effect: 'none', newIndexes: [0] });
  });

  it('限定は limited_confirm、サーティーンは pickup_confirm が優先される', () => {
    expect(resolveEffects(outcomeOf(['masamune']), ['masamune'])).toMatchObject({
      effect: 'limited_confirm',
      targetIndex: 0,
      newIndexes: [],
    });
    expect(resolveEffects(outcomeOf(['permanent-a', 'masamune', 'thirteen']), [])).toMatchObject({
      effect: 'pickup_confirm',
      targetIndex: 2,
      newIndexes: [0, 1, 2],
    });
  });

  it('正月版は通常版と別IDとして初ゲ判定する', () => {
    const plan = resolveEffects(outcomeOf(['mebius-newyear']), ['mebius']);
    expect(plan).toMatchObject({ effect: 'limited_confirm', newIndexes: [0] });
  });

  it('同じ抽選内の重複は最初の1体だけ初ゲ', () => {
    const plan = resolveEffects(outcomeOf(['permanent-a', 'permanent-a']), []);
    expect(plan.newIndexes).toEqual([0]);
    expect(plan.slots[1]!.effect).toBe('none');
  });

  it('ホシ玉のキュピーンと、排出順を踏まえた初ゲ判定', () => {
    const kyupiin = resolveEffects(
      outcomeOf(['star4-a'], [{ characterId: 'masamune', isKyupiin: true, afterIndex: 0 }]),
      [],
    );
    expect(kyupiin.hoshidama).toEqual([{ characterId: 'masamune', isNew: true, effect: 'hoshidama_kyupiin' }]);

    // 即時発動: 0枠目直後のホシ玉で得たキャラは、1枠目では初ゲではない
    const ordered = resolveEffects(
      outcomeOf(['star4-a', 'permanent-a'], [{ characterId: 'permanent-a', isKyupiin: false, afterIndex: 0 }]),
      [],
    );
    expect(ordered.hoshidama[0]!.effect).toBe('stop_new');
    expect(ordered.newIndexes).toEqual([0]);
  });
});
