import { GACHA_2027 } from '../data/gacha2027';
import type { Character, Element, OmakeItem } from '../data/gacha2027';

/** キャラ区分（演出・表示スタイル判定用） */
export type CharacterTier = 'pickup' | 'newyear' | 'limited' | 'permanent' | 'star4';

/** キャラIDからデータへの参照マップ */
export const CHARACTER_MAP: ReadonlyMap<string, Character> = new Map(
  GACHA_2027.characters.map((char) => [char.id, char]),
);

/** 通常おまけ・金の新春おまけを含む全アイテム参照マップ */
export const OMAKE_ITEM_MAP: ReadonlyMap<string, OmakeItem> = new Map(
  [...GACHA_2027.omake.items, ...GACHA_2027.goldOmake.items].map((item) => [item.id, item]),
);

/** 限定キャラ一覧（目玉新限定 → 正月限定 → その他超・獣神祭限定） */
export const LIMITED_CHARACTERS: readonly Character[] = [
  ...GACHA_2027.characters.filter((c) => c.isPickup),
  ...GACHA_2027.characters.filter((c) => !c.isPickup && c.isNewYear),
  ...GACHA_2027.characters.filter((c) => !c.isPickup && !c.isNewYear && c.availability === 'limited'),
];

/** 金の新春おまけアイテムID集合 */
export const GOLD_OMAKE_IDS: ReadonlySet<string> = new Set(GACHA_2027.goldOmake.items.map((item) => item.id));

/** 属性メタ情報 */
export interface ElementMeta {
  label: string;
  color: string;
  dark: string;
  glow: string;
  symbol: string;
  svg: string;
}

export const ELEMENT_META: Readonly<Record<Element, ElementMeta>> = {
  fire: {
    label: '火',
    color: '#ff5d47',
    dark: '#6e1410',
    glow: 'rgba(255, 93, 71, 0.55)',
    symbol: '焔',
    svg: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12.4 2.2c.4 3.4-1.8 5.2-2.7 6.8-.8 1.4-.5 3.1.5 3.8-.1-1.6.7-2.8 1.9-3.6 1.6 1.8 3.6 4.1 3.6 6.8A5.7 5.7 0 0 1 12 21.6a5.8 5.8 0 0 1-5.8-5.8c0-2.9 1.6-5.2 3.1-7.4 1.3-1.9 2.7-3.8 3.1-6.2Z"/></svg>',
  },
  water: {
    label: '水',
    color: '#38bdf8',
    dark: '#0b3559',
    glow: 'rgba(56, 189, 248, 0.58)',
    symbol: '蒼',
    svg: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2.4c3.6 4.9 6.6 8.3 6.6 12.1a6.6 6.6 0 1 1-13.2 0C5.4 10.7 8.4 7.3 12 2.4Zm-1.2 10.3a1 1 0 0 0-1.4.4 4.2 4.2 0 0 0-.4 2.3 1 1 0 0 0 2-.2c0-.4.1-.8.2-1.2a1 1 0 0 0-.4-1.3Z"/></svg>',
  },
  wood: {
    label: '木',
    color: '#4ade80',
    dark: '#0f4528',
    glow: 'rgba(74, 222, 128, 0.52)',
    symbol: '翠',
    svg: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M19.8 4.2C11.9 4.4 5.5 7.7 4.4 15.8c-.2 1.4.7 2.5 2.1 2.4 7.8-.7 12.3-6.1 13.3-14Zm-11 10.6c1.6-2.4 4.3-4.6 7.5-6.1a1 1 0 1 1 .8 1.8c-2.8 1.3-5.2 3.2-6.6 5.4a1 1 0 0 1-1.7-1.1Z"/></svg>',
  },
  light: {
    label: '光',
    color: '#facc15',
    dark: '#5e4505',
    glow: 'rgba(250, 204, 21, 0.58)',
    symbol: '輝',
    svg: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2.1 14.3 9l6.9 2.3L14.3 13.6 12 20.5 9.7 13.6 2.8 11.3 9.7 9 12 2.1Z"/></svg>',
  },
  dark: {
    label: '闇',
    color: '#c084fc',
    dark: '#38155a',
    glow: 'rgba(192, 132, 252, 0.58)',
    symbol: '冥',
    svg: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M15.8 3.2A8.8 8.8 0 1 0 20.8 16a7.2 7.2 0 1 1-5-12.8Z"/></svg>',
  },
};

/** HTMLエスケープ処理 */
export function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

/** キャラ区分を返す */
export function getCharacterTier(char: Character): CharacterTier {
  if (char.isPickup) return 'pickup';
  if (char.isNewYear) return 'newyear';
  if (char.availability === 'limited') return 'limited';
  if (char.rarity >= 5) return 'permanent';
  return 'star4';
}

/** 区分ごとの表示ラベルを返す */
export function getTierLabel(tier: CharacterTier): string {
  switch (tier) {
    case 'pickup':
      return '新限定 PICKUP';
    case 'newyear':
      return '正月限定';
    case 'limited':
      return '限定';
    case 'permanent':
      return '恒常';
    case 'star4':
      return '★4';
  }
}

/** キャラ名からビジュアル用の短縮モノグラムを作る */
function getCharacterMonogram(name: string): string {
  const cleaned = name.replace(/（.*?）|\(.*?\)/g, '').trim();
  if (cleaned === 'サーティーン') return 'XIII';
  if (cleaned === 'エボニー＆アイボリー') return 'E&I';
  if (cleaned.startsWith('恒常キャラ')) return cleaned.replace('恒常キャラ', '');
  if (cleaned.startsWith('★4キャラ')) return cleaned.replace('★4キャラ', '');
  return cleaned.slice(0, 2);
}

/** キャラIDからキャラ情報を取得する（未定義時はエラー） */
export function requireCharacter(id: string): Character {
  const char = CHARACTER_MAP.get(id);
  if (!char) throw new Error(`未定義のキャラID: ${id}`);
  return char;
}

/** おまけIDから日本語名を取得する */
export function getOmakeName(id: string): string {
  return OMAKE_ITEM_MAP.get(id)?.name ?? id;
}

/**
 * キャラビジュアルを生成する。
 * imageUrl が指定されていれば画像を自動表示し、未設定時は属性グラデーション・紋章・レアリティ枠で描画する。
 */
export function renderCharacterVisual(char: Character, size: 'sm' | 'md' | 'lg' = 'md'): string {
  const meta = ELEMENT_META[char.element];
  const tier = getCharacterTier(char);
  const stars = '★'.repeat(char.rarity);

  if (char.imageUrl) {
    return `
      <div class="char-visual char-visual--${size} char-visual--${tier}" data-element="${char.element}">
        <img src="${escapeHtml(char.imageUrl)}" alt="${escapeHtml(char.name)}" class="char-art-img" loading="lazy" />
        <span class="char-visual__element" title="${meta.label}属性">${meta.svg}</span>
        <span class="char-visual__stars" aria-label="レアリティ${char.rarity}">${stars}</span>
      </div>
    `;
  }

  const monogram = escapeHtml(getCharacterMonogram(char.name));
  const newYearOrnament = char.isNewYear ? '<span class="char-visual__ornament" aria-hidden="true">賀正</span>' : '';
  const pickupOrnament = char.isPickup ? '<span class="char-visual__ornament char-visual__ornament--pickup" aria-hidden="true">超UP</span>' : '';

  return `
    <div class="char-visual char-visual--${size} char-visual--${tier}" data-element="${char.element}">
      <div class="char-visual__bg" aria-hidden="true"></div>
      <div class="char-visual__ring" aria-hidden="true"></div>
      <div class="char-visual__crest" aria-hidden="true">${meta.svg}</div>
      <span class="char-visual__monogram" aria-hidden="true">${monogram}</span>
      ${newYearOrnament}
      ${pickupOrnament}
      <span class="char-visual__element" title="${meta.label}属性">${meta.svg}</span>
      <span class="char-visual__stars" aria-label="レアリティ${char.rarity}">${stars}</span>
    </div>
  `;
}

/** 重複ありランダムおまけ配列を集計済みリストへ変換する */
export interface AggregatedOmake {
  id: string;
  name: string;
  count: number;
}

export function aggregateRandomOmake(ids: readonly string[]): AggregatedOmake[] {
  const counts = new Map<string, number>();
  for (const id of ids) {
    counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  return Array.from(counts.entries()).map(([id, count]) => ({
    id,
    name: getOmakeName(id),
    count,
  }));
}

/** 金額を日本円表記へ整形する */
export function formatYen(yen: number): string {
  return `¥${yen.toLocaleString('ja-JP')}`;
}
