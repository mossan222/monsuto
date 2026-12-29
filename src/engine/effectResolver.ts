import { GACHA_2027 } from '../data/gacha2027';
import type { Character, GachaConfig } from '../data/gacha2027';
import type { PullOutcome } from './rng';

export type EffectType = 'none' | 'stop_new' | 'limited_confirm' | 'pickup_confirm' | 'hoshidama_kyupiin';

export interface SlotEffect {
  characterId: string;
  effect: EffectType;
  /** 初ゲ（抽選前に未所持で、同じ抽選内でも初出） */
  isNew: boolean;
}

export interface EffectPlan {
  /** 通常枠の代表演出（最も優先度が高いもの） */
  effect: EffectType;
  /** 代表演出の対象枠。演出なしは null */
  targetIndex: number | null;
  slots: readonly SlotEffect[];
  /** 初ゲ対象の枠インデックス */
  newIndexes: readonly number[];
  /** outcome.hoshidama と同じ順 */
  hoshidama: readonly SlotEffect[];
}

const PRIORITY: Record<EffectType, number> = {
  none: 0,
  stop_new: 1,
  limited_confirm: 2,
  pickup_confirm: 3,
  hoshidama_kyupiin: 4,
};

function slotEffect(character: Character, isNew: boolean): EffectType {
  if (character.isPickup) return 'pickup_confirm';
  if (character.availability === 'limited') return 'limited_confirm';
  if (isNew && character.rarity >= 5) return 'stop_new';
  return 'none';
}

export function resolveEffects(
  outcome: PullOutcome,
  ownedIds: Iterable<string>,
  config: GachaConfig = GACHA_2027,
): EffectPlan {
  const characters = new Map(config.characters.map((c) => [c.id, c]));
  const owned = new Set(ownedIds);
  const find = (id: string): Character => {
    const character = characters.get(id);
    if (!character) throw new Error(`未定義のキャラID: ${id}`);
    return character;
  };
  const acquire = (id: string): boolean => {
    const isNew = !owned.has(id);
    owned.add(id);
    return isNew;
  };

  const slots: SlotEffect[] = [];
  const hoshidama: SlotEffect[] = [];

  // 初ゲ判定は排出順（ホシ玉は発動した枠の直後）
  outcome.characterIds.forEach((characterId, index) => {
    const isNew = acquire(characterId);
    slots.push({ characterId, isNew, effect: slotEffect(find(characterId), isNew) });

    for (const bonus of outcome.hoshidama) {
      if (bonus.afterIndex !== index) continue;
      const bonusIsNew = acquire(bonus.characterId);
      const effect = bonus.isKyupiin
        ? 'hoshidama_kyupiin'
        : bonusIsNew && find(bonus.characterId).rarity >= 5
          ? 'stop_new'
          : 'none';
      hoshidama.push({ characterId: bonus.characterId, isNew: bonusIsNew, effect });
    }
  });

  let effect: EffectType = 'none';
  let targetIndex: number | null = null;
  slots.forEach((slot, index) => {
    if (PRIORITY[slot.effect] > PRIORITY[effect]) {
      effect = slot.effect;
      targetIndex = index;
    }
  });

  return {
    effect,
    targetIndex,
    slots,
    newIndexes: slots.flatMap((slot, index) => (slot.isNew ? [index] : [])),
    hoshidama,
  };
}
