// 2027新春 超・獣神祭の設定。数値・キャラの更新はこのファイルだけで完結する。
// 仕様は AGENTS.md 4章。
//
// 注意: 4章の値は仮設定。さらに次の項目は4章に無いため仮置き。
//   恒常★5-6・★4のキャラ / 全キャラのレアリティ / 正月版の属性
// 確定値に差し替えたら isProvisional を false にする。

export type Element = 'fire' | 'water' | 'wood' | 'light' | 'dark';
export type Rarity = 4 | 5 | 6;
export type Availability = 'permanent' | 'limited';
export type RateMode = 'normal' | 'bulk';
/** after_pull: その抽選(単発/10連)の終了後に発動 / immediate: 50個到達した枠の直後に発動 */
export type HoshidamaTiming = 'after_pull' | 'immediate';

export interface Character {
  id: string;
  name: string;
  element: Element;
  rarity: Rarity;
  availability: Availability;
  isPickup: boolean;
  isNewYear: boolean;
  imageUrl?: string;
}

/** 提供割合の枠。rate(%) を枠内のキャラで均等に分ける。 */
export interface RatePool {
  id: string;
  label: string;
  rate: number;
  characterIds: readonly string[];
}

export interface OmakeItem {
  id: string;
  name: string;
}

export interface OmakeGrant {
  itemId: string;
  count: number;
}

export interface OrbRate {
  label: string;
  yen: number;
  orbs: number;
}

export interface HoshidamaConfig {
  threshold: number;
  /** このレアリティの排出1体につきホシ玉+1 */
  countRarity: Rarity;
  timing: HoshidamaTiming;
  /** after_pull のとき超過分を次へ持ち越すか（immediate では超過が出ないため無関係） */
  carryOver: boolean;
  /**
   * ホシ玉ガチャでキュピーン（限定確定）が起きる確率(0-1)。
   * 起きれば限定★5-6、起きなければ★5-6全体から、どちらも pools の比率で抽選する。
   */
  kyupiinRate: number;
}

export interface GachaConfig {
  id: string;
  title: string;
  isProvisional: boolean;
  characters: readonly Character[];
  pools: readonly RatePool[];
  costs: { single: number; ten: number };
  omake: {
    /** 全おまけアイテムの定義 */
    items: readonly OmakeItem[];
    /** 単発: この中からランダムに1個 */
    singlePool: readonly string[];
    tenFixed: readonly OmakeGrant[];
    /** 10連: この中から重複ありで tenRandomCount 個 */
    tenRandomPool: readonly string[];
    tenRandomCount: number;
  };
  goldOmake: {
    items: readonly OmakeItem[];
    /** 累計何回目の10連で獲得するか */
    tenPullNumbers: readonly number[];
  };
  hoshidama: HoshidamaConfig;
  orbRates: Record<RateMode, OrbRate>;
}

function character(
  id: string,
  name: string,
  element: Element,
  rarity: Rarity,
  flags: Partial<Pick<Character, 'availability' | 'isPickup' | 'isNewYear' | 'imageUrl'>> = {},
): Character {
  return {
    id,
    name,
    element,
    rarity,
    availability: 'permanent',
    isPickup: false,
    isNewYear: false,
    ...flags,
  };
}

const NEW_YEAR = { availability: 'limited', isNewYear: true } as const;
const LIMITED = { availability: 'limited' } as const;

const CHARACTERS: readonly Character[] = [
  character('thirteen', 'サーティーン', 'water', 6, { availability: 'limited', isPickup: true }),

  character('mebius-newyear', 'メビウス（正月）', 'wood', 6, NEW_YEAR),
  character('kuon-newyear', '久遠（正月）', 'water', 6, NEW_YEAR),

  character('masamune', 'マサムネ', 'fire', 6, LIMITED),
  character('mebius', 'メビウス', 'wood', 6, LIMITED),
  character('kuon', '久遠', 'water', 6, LIMITED),
  character('ebony-ivory', 'エボニー＆アイボリー', 'dark', 6, LIMITED),
  character('nightmare', 'ナイトメア', 'wood', 6, LIMITED),
  character('nike', 'ニケ', 'light', 6, LIMITED),
  character('el', 'エル', 'light', 6, LIMITED),
  character('kaguya', 'カグヤ', 'fire', 6, LIMITED),
  character('magia', 'マギア', 'dark', 6, LIMITED),
  character('rinne', 'リンネ', 'fire', 6, LIMITED),

  character('permanent-a', '恒常キャラA(仮)', 'fire', 6),
  character('permanent-b', '恒常キャラB(仮)', 'water', 6),
  character('permanent-c', '恒常キャラC(仮)', 'wood', 6),
  character('permanent-d', '恒常キャラD(仮)', 'light', 5),
  character('permanent-e', '恒常キャラE(仮)', 'dark', 5),

  character('star4-a', '★4キャラA(仮)', 'fire', 4),
  character('star4-b', '★4キャラB(仮)', 'water', 4),
  character('star4-c', '★4キャラC(仮)', 'wood', 4),
  character('star4-d', '★4キャラD(仮)', 'light', 4),
  character('star4-e', '★4キャラE(仮)', 'dark', 4),
];

const NEW_YEAR_IDS = ['mebius-newyear', 'kuon-newyear'];
const LIMITED_IDS = [
  'masamune',
  'mebius',
  'kuon',
  'ebony-ivory',
  'nightmare',
  'nike',
  'el',
  'kaguya',
  'magia',
  'rinne',
];
const PERMANENT_IDS = ['permanent-a', 'permanent-b', 'permanent-c', 'permanent-d', 'permanent-e'];
const STAR4_IDS = ['star4-a', 'star4-b', 'star4-c', 'star4-d', 'star4-e'];

const SINGLE_OMAKE: readonly OmakeItem[] = [
  { id: 'power-tasux', name: 'パワタスX' },
  { id: 'speed-tasux', name: 'スピタスX' },
  { id: 'hp-tasux', name: 'ヒトポタスX' },
];

const TEN_FIXED_OMAKE: readonly OmakeItem[] = [
  { id: 'magic-stone', name: 'マジックストーン' },
  { id: 'konki', name: '魂気' },
];

const TEN_RANDOM_OMAKE: readonly OmakeItem[] = [
  { id: 'erabellbell', name: 'エラベルベル' },
  { id: 'fueru-biscuit', name: 'フエ〜ルビスケット' },
  { id: 'wakuwaku-stick', name: 'わくわくステッキ' },
  { id: 'travel-bell', name: 'トラベルベル' },
  { id: 'wakuwaku-min', name: 'わくわくミン' },
  { id: 'miracle-min', name: 'ミラクルミン' },
  { id: 'continue-min', name: 'コンテニュミン' },
  { id: 'stamina-min', name: 'スタミナミン' },
  { id: 'suketto-min', name: '助っ人ミン' },
  { id: 'jyuryu-dama', name: '獣竜玉' },
];

export const GACHA_2027: GachaConfig = {
  id: 'shinshun-2027',
  title: '新春！特別おまけ付き 超・獣神祭（2027年1月）',
  isProvisional: true,
  characters: CHARACTERS,

  pools: [
    { id: 'thirteen', label: 'サーティーン', rate: 0.6, characterIds: ['thirteen'] },
    { id: 'newyear', label: '正月限定', rate: 0.8, characterIds: NEW_YEAR_IDS },
    { id: 'limited', label: '超・獣神祭限定', rate: 4.0, characterIds: LIMITED_IDS },
    { id: 'permanent', label: '恒常★5-6', rate: 6.6, characterIds: PERMANENT_IDS },
    { id: 'star4', label: '★4', rate: 88.0, characterIds: STAR4_IDS },
  ],

  costs: { single: 5, ten: 50 },

  omake: {
    items: [...SINGLE_OMAKE, ...TEN_FIXED_OMAKE, ...TEN_RANDOM_OMAKE],
    singlePool: SINGLE_OMAKE.map((item) => item.id),
    tenFixed: [
      { itemId: 'magic-stone', count: 5 },
      { itemId: 'konki', count: 500 },
    ],
    tenRandomPool: TEN_RANDOM_OMAKE.map((item) => item.id),
    tenRandomCount: 5,
  },

  goldOmake: {
    items: [
      { id: 'eiyu-no-sho', name: '英雄の書' },
      { id: 'daieiyu-no-sho', name: '大英雄の書' },
    ],
    tenPullNumbers: [5, 10],
  },

  hoshidama: {
    threshold: 50,
    countRarity: 4,
    timing: 'after_pull',
    carryOver: false,
    kyupiinRate: 0.1,
  },

  orbRates: {
    normal: { label: '通常レート', yen: 10000, orbs: 180 },
    bulk: { label: 'お得レート（Webショップ等）', yen: 10000, orbs: 200 },
  },
};

export interface ValidationResult {
  ok: boolean;
  errors: string[];
}

export function validateGachaConfig(config: GachaConfig = GACHA_2027): ValidationResult {
  const errors: string[] = [];
  const characters = new Map(config.characters.map((c) => [c.id, c]));
  if (characters.size !== config.characters.length) errors.push('キャラIDが重複している');

  const checkPools = (name: string, pools: readonly RatePool[]) => {
    const total = pools.reduce((sum, pool) => sum + pool.rate, 0);
    if (!(Math.abs(total - 100) < 1e-9)) errors.push(`${name}: 確率合計が${total}%（100.0%でない）`);
    for (const pool of pools) {
      if (!(pool.rate >= 0)) errors.push(`${name}/${pool.id}: 確率が不正`);
      if (pool.characterIds.length === 0) errors.push(`${name}/${pool.id}: キャラが空`);
      for (const id of pool.characterIds) {
        if (!characters.has(id)) errors.push(`${name}/${pool.id}: 未定義のキャラID ${id}`);
      }
    }
  };
  checkPools('pools', config.pools);

  // ホシ玉ガチャは pools から★5-6・限定の枠を拾うため、1枠に混在させない
  for (const pool of config.pools) {
    const members = pool.characterIds.flatMap((id) => characters.get(id) ?? []);
    if (new Set(members.map((c) => c.rarity >= 5)).size > 1) errors.push(`pools/${pool.id}: ★4と★5-6が混在`);
    if (new Set(members.map((c) => c.availability)).size > 1) errors.push(`pools/${pool.id}: 限定と恒常が混在`);
  }
  const hasRate = (availability: Availability | null) =>
    config.pools.some(
      (pool) =>
        pool.rate > 0 &&
        pool.characterIds.every((id) => {
          const c = characters.get(id);
          return c !== undefined && c.rarity >= 5 && (availability === null || c.availability === availability);
        }),
    );
  if (!hasRate(null)) errors.push('ホシ玉ガチャ用の★5-6枠がない');
  if (config.hoshidama.kyupiinRate > 0 && !hasRate('limited')) errors.push('キュピーン用の限定★5-6枠がない');

  const { items, singlePool, tenFixed, tenRandomPool, tenRandomCount } = config.omake;
  const itemIds = new Set(items.map((item) => item.id));
  if (itemIds.size !== items.length) errors.push('おまけIDが重複している');
  if (singlePool.length === 0) errors.push('単発おまけが空');
  if (tenRandomPool.length !== 10 || new Set(tenRandomPool).size !== 10) {
    errors.push('ランダムおまけは重複なしの10種が必要');
  }
  for (const id of [...singlePool, ...tenRandomPool, ...tenFixed.map((grant) => grant.itemId)]) {
    if (!itemIds.has(id)) errors.push(`未定義のおまけID ${id}`);
  }
  for (const grant of tenFixed) {
    if (!Number.isInteger(grant.count) || grant.count <= 0) errors.push(`おまけ個数が不正: ${grant.itemId}`);
  }
  if (!Number.isInteger(tenRandomCount) || tenRandomCount < 0) errors.push('ランダムおまけ数が不正');

  const goldIds = new Set(config.goldOmake.items.map((item) => item.id));
  if (config.goldOmake.items.length !== 2 || goldIds.size !== 2) errors.push('金の新春おまけは2種が必要');

  const { threshold, kyupiinRate } = config.hoshidama;
  if (!Number.isInteger(threshold) || threshold <= 0) errors.push('ホシ玉の必要数が不正');
  if (!(kyupiinRate >= 0 && kyupiinRate <= 1)) errors.push('kyupiinRate は0-1');

  if (!(config.costs.single > 0 && config.costs.ten > 0)) errors.push('消費オーブ数が不正');
  for (const rate of Object.values(config.orbRates)) {
    if (!(rate.yen > 0 && rate.orbs > 0)) errors.push(`オーブレートが不正: ${rate.label}`);
  }

  return { ok: errors.length === 0, errors };
}
