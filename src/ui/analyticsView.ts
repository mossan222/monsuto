import { GACHA_2027 } from '../data/gacha2027';
import {
  DEFAULT_MAX_PULLS,
  analyzeCurrentStats,
  runUntilTarget,
  simulateBudget,
} from '../engine/monteCarlo';
import type {
  AutoRunResult,
  BudgetResult,
  LuckAnalysis,
  LuckLabel,
  TargetPresetId,
} from '../engine/monteCarlo';
import type { GachaState, RateMode } from '../state/store';
import {
  GOLD_OMAKE_IDS,
  LIMITED_CHARACTERS,
  escapeHtml,
  formatYen,
  getCharacterTier,
  getOmakeName,
  requireCharacter,
} from './catalog';

/** プリセット定義（出るまでガチャ） */
interface TargetPresetMeta {
  id: TargetPresetId;
  label: string;
  shortDesc: string;
}

const TARGET_PRESETS: readonly TargetPresetMeta[] = [
  { id: 'thirteen_1', label: 'サーティーン 1体', shortDesc: '目玉新限定を1体引くまで' },
  { id: 'thirteen_2', label: 'サーティーン 2体', shortDesc: '目玉新限定を2体引くまで' },
  { id: 'newyear_comp', label: '正月メビウス＆久遠 コンプ', shortDesc: '正月限定2種を各1体引くまで' },
  { id: 'all_pickup_newyear', label: 'サーティーン＋正月2体 コンプ', shortDesc: '目玉＋正月2種をコンプするまで' },
];

const QUICK_ORB_AMOUNTS = [100, 250, 500, 1000, 1500] as const;

const TRIAL_OPTIONS = [
  { value: 3000, label: '3,000回（軽量）' },
  { value: 5000, label: '5,000回（標準）' },
  { value: 10000, label: '10,000回（高精度）' },
] as const;

const DEFAULT_ORBS = 500;
const DEFAULT_TRIALS = 5000;
const MIN_ORBS = 5;
const MAX_ORBS = 10000;
const SHARE_URL = 'https://monsuto.vercel.app/';

/** 運ラベルに対応するスタイルクラスを返す */
function getLuckBadgeClass(label: LuckLabel): string {
  switch (label) {
    case '神引き':
      return 'luck-badge--god';
    case '絶好調':
      return 'luck-badge--great';
    case '並':
      return 'luck-badge--normal';
    case 'やや渋':
      return 'luck-badge--low';
    case '爆死':
      return 'luck-badge--bad';
    case '未抽選':
      return 'luck-badge--none';
  }
}

/** 理論値との差（pt）を表示文字列とクラスに整形する */
function formatRateDiff(diff: number, pulls: number): { text: string; cls: string } {
  if (pulls === 0) return { text: '—', cls: 'diff-zero' };
  const rounded = Math.round(diff * 100) / 100;
  if (Math.abs(rounded) < 0.01) return { text: '±0.00pt', cls: 'diff-zero' };
  const sign = rounded > 0 ? '+' : '';
  return {
    text: `${sign}${rounded.toFixed(2)}pt`,
    cls: rounded > 0 ? 'diff-pos' : 'diff-neg',
  };
}

/**
 * 分析パネル・出るまでオート周回・手持ちオーブ別確率シミュレーター・戦績シェアUI。
 * 抽選・統計ロジックは src/engine/monteCarlo.ts を呼び出し専用で利用し、
 * メインの gachaStore の履歴・オーブ・図鑑は一切変更しない。
 */
export class AnalyticsView {
  public readonly element: HTMLElement;

  private readonly luckBody: HTMLElement;
  private readonly sharePreview: HTMLPreElement;
  private readonly shareCopyBtn: HTMLButtonElement;
  private readonly shareXLink: HTMLAnchorElement;
  private readonly presetButtons: HTMLButtonElement[];
  private readonly autoRunBtn: HTMLButtonElement;
  private readonly autoRunResultEl: HTMLElement;
  private readonly budgetOrbInput: HTMLInputElement;
  private readonly quickOrbButtons: HTMLButtonElement[];
  private readonly budgetTrialsSelect: HTMLSelectElement;
  private readonly budgetExecBtn: HTMLButtonElement;
  private readonly budgetResultEl: HTMLElement;
  private readonly toastEl: HTMLElement;

  private latestState: GachaState | null = null;
  private selectedPreset: TargetPresetId = 'thirteen_1';
  private autoRunCount = 0;
  private lastAutoRun: { preset: TargetPresetId; runNumber: number; result: AutoRunResult } | null = null;
  private isSimulating = false;
  private currentShareText = '';
  private toastTimer: number | null = null;

  constructor() {
    this.element = document.createElement('section');
    this.element.className = 'analytics-panel';
    this.element.setAttribute('aria-label', '分析・試算・戦績シェア');

    const presetButtonsHtml = TARGET_PRESETS.map(
      (preset) => `
        <button
          type="button"
          class="preset-btn ${preset.id === this.selectedPreset ? 'is-active' : ''}"
          data-preset="${preset.id}"
          aria-pressed="${preset.id === this.selectedPreset}"
          title="${escapeHtml(preset.shortDesc)}"
        >
          ${escapeHtml(preset.label)}
        </button>
      `,
    ).join('');

    const quickOrbsHtml = QUICK_ORB_AMOUNTS.map(
      (amount) => `
        <button
          type="button"
          class="quick-orb-btn ${amount === DEFAULT_ORBS ? 'is-active' : ''}"
          data-quick-orbs="${amount}"
        >
          ${amount.toLocaleString('ja-JP')}個
        </button>
      `,
    ).join('');

    const trialOptionsHtml = TRIAL_OPTIONS.map(
      (opt) =>
        `<option value="${opt.value}" ${opt.value === DEFAULT_TRIALS ? 'selected' : ''}>${escapeHtml(opt.label)}</option>`,
    ).join('');

    this.element.innerHTML = `
      <header class="analytics-panel__header">
        <div>
          <h2 class="analytics-panel__title">分析・試算・戦績シェア</h2>
          <p class="analytics-panel__sub">現在の戦績リアルタイム分析と、別枠のオート周回・確率シミュレーション</p>
        </div>
      </header>

      <div class="analytics-top-grid">
        <article class="analytics-card" aria-label="現在戦績と運の良さ分析">
          <div class="analytics-card__head">
            <h3 class="analytics-card__title">現在戦績＆運スコア</h3>
            <span class="analytics-card__chip">リアルタイム連動</span>
          </div>
          <div class="luck-body" data-luck-body></div>
        </article>

        <article class="analytics-card" data-share-card aria-label="戦績シェア">
          <div class="analytics-card__head">
            <h3 class="analytics-card__title">戦績シェア</h3>
            <span class="analytics-card__chip">SNS向けテキスト</span>
          </div>
          <pre class="share-preview" data-share-preview></pre>
          <div class="share-actions">
            <button type="button" class="share-btn share-btn--copy" data-share-copy>
              戦績をコピー
            </button>
            <a
              class="share-btn share-btn--x"
              data-share-x
              href="https://twitter.com/intent/tweet"
              target="_blank"
              rel="noopener noreferrer"
            >
              X（旧Twitter）でポスト
            </a>
          </div>
        </article>
      </div>

      <div class="analytics-sim-grid">
        <article class="analytics-card" aria-label="ターゲット指定出るまでガチャ">
          <div class="analytics-card__head">
            <h3 class="analytics-card__title">出るまでガチャ（オート周回）</h3>
            <span class="analytics-card__chip analytics-card__chip--gold">上限 ${DEFAULT_MAX_PULLS.toLocaleString('ja-JP')}連</span>
          </div>
          <p class="sim-notice">※メインの戦績・図鑑とは別枠の試算です</p>
          <div class="preset-grid" role="group" aria-label="ターゲットプリセット">
            ${presetButtonsHtml}
          </div>
          <button type="button" class="sim-exec-btn sim-exec-btn--autorun" data-autorun-exec>
            出るまで回す（上限${DEFAULT_MAX_PULLS.toLocaleString('ja-JP')}連）
          </button>
          <div class="sim-result-slot" data-autorun-result>
            <p class="sim-empty">プリセットを選んで実行すると、目標達成までの連数・課金額・おまけを即座に試算します。</p>
          </div>
        </article>

        <article class="analytics-card" aria-label="手持ちオーブ別獲得確率シミュレーター">
          <div class="analytics-card__head">
            <h3 class="analytics-card__title">手持ちオーブ別・獲得確率シミュレーター</h3>
            <span class="analytics-card__chip analytics-card__chip--sky">モンテカルロ試算</span>
          </div>
          <p class="sim-notice">※メインの戦績・図鑑とは別枠の試算です（ホシ玉0・10連0回から開始）</p>
          <div class="budget-controls">
            <div class="budget-input-row">
              <label class="budget-field" for="budget-orbs-input">
                <span class="budget-field__label">手持ちオーブ数</span>
                <div class="budget-input-wrap">
                  <input
                    id="budget-orbs-input"
                    type="number"
                    class="budget-input"
                    data-budget-orbs
                    min="${MIN_ORBS}"
                    max="${MAX_ORBS}"
                    step="5"
                    value="${DEFAULT_ORBS}"
                    inputmode="numeric"
                  />
                  <span class="budget-input-unit">個</span>
                </div>
              </label>

              <label class="budget-field" for="budget-trials-select">
                <span class="budget-field__label">試行回数</span>
                <select id="budget-trials-select" class="budget-select" data-budget-trials>
                  ${trialOptionsHtml}
                </select>
              </label>
            </div>

            <div class="quick-orb-group" role="group" aria-label="オーブ数クイック選択">
              ${quickOrbsHtml}
            </div>

            <button type="button" class="sim-exec-btn sim-exec-btn--budget" data-budget-exec>
              確率をシミュレート
            </button>
          </div>
          <div class="sim-result-slot" data-budget-result>
            <p class="sim-empty">オーブ数と試行回数を選んで実行すると、サーティーンや正月枠の獲得確率と分布グラフを表示します。</p>
          </div>
        </article>
      </div>
    `;

    // DOM参照
    this.luckBody = this.element.querySelector<HTMLElement>('[data-luck-body]')!;
    this.sharePreview = this.element.querySelector<HTMLPreElement>('[data-share-preview]')!;
    this.shareCopyBtn = this.element.querySelector<HTMLButtonElement>('[data-share-copy]')!;
    this.shareXLink = this.element.querySelector<HTMLAnchorElement>('[data-share-x]')!;
    this.presetButtons = Array.from(this.element.querySelectorAll<HTMLButtonElement>('[data-preset]'));
    this.autoRunBtn = this.element.querySelector<HTMLButtonElement>('[data-autorun-exec]')!;
    this.autoRunResultEl = this.element.querySelector<HTMLElement>('[data-autorun-result]')!;
    this.budgetOrbInput = this.element.querySelector<HTMLInputElement>('[data-budget-orbs]')!;
    this.quickOrbButtons = Array.from(this.element.querySelectorAll<HTMLButtonElement>('[data-quick-orbs]'));
    this.budgetTrialsSelect = this.element.querySelector<HTMLSelectElement>('[data-budget-trials]')!;
    this.budgetExecBtn = this.element.querySelector<HTMLButtonElement>('[data-budget-exec]')!;
    this.budgetResultEl = this.element.querySelector<HTMLElement>('[data-budget-result]')!;

    // コピー通知トースト（body直下に1つ）
    this.toastEl = document.createElement('div');
    this.toastEl.className = 'toast';
    this.toastEl.setAttribute('role', 'status');
    this.toastEl.setAttribute('aria-live', 'polite');
    this.toastEl.hidden = true;
    document.body.appendChild(this.toastEl);

    this.bindEvents();
  }

  /**
   * 現在のストア状態に合わせて状態依存セクションのみを再描画する。
   * ユーザーの入力値・試算結果・ローディング状態は保持する。
   */
  public render(state: GachaState): void {
    this.latestState = state;
    const analysis = analyzeCurrentStats(state, GACHA_2027);
    this.renderLuckSection(analysis);
    this.renderShareSection(state, analysis);

    // 出るまでガチャの結果が出ていれば、選択中レートの強調を最新状態に同期
    if (this.lastAutoRun) {
      this.renderAutoRunResult(
        this.lastAutoRun.preset,
        this.lastAutoRun.runNumber,
        this.lastAutoRun.result,
        state.rateMode,
      );
    }
  }

  private bindEvents(): void {
    // プリセット切替
    for (const btn of this.presetButtons) {
      btn.addEventListener('click', () => {
        const presetId = btn.dataset.preset as TargetPresetId | undefined;
        if (!presetId) return;
        this.selectedPreset = presetId;
        for (const other of this.presetButtons) {
          const isActive = other.dataset.preset === presetId;
          other.classList.toggle('is-active', isActive);
          other.setAttribute('aria-pressed', String(isActive));
        }
        // プリセット切替時は「出るまで回す」表示に戻す（再実行で即更新可能）
        this.autoRunBtn.textContent = `出るまで回す（上限${DEFAULT_MAX_PULLS.toLocaleString('ja-JP')}連）`;
      });
    }

    // 出るまでガチャ実行
    this.autoRunBtn.addEventListener('click', () => {
      this.executeAutoRun();
    });

    // オーブ入力とクイックボタンの同期
    this.budgetOrbInput.addEventListener('input', () => {
      this.syncQuickOrbActiveState();
    });

    for (const btn of this.quickOrbButtons) {
      btn.addEventListener('click', () => {
        const amount = btn.dataset.quickOrbs;
        if (!amount) return;
        this.budgetOrbInput.value = amount;
        this.syncQuickOrbActiveState();
      });
    }

    // 手持ちオーブ別シミュレーター実行
    this.budgetExecBtn.addEventListener('click', () => {
      this.executeBudgetSimulation();
    });

    // 戦績コピー
    this.shareCopyBtn.addEventListener('click', () => {
      void this.copyShareText();
    });
  }

  private syncQuickOrbActiveState(): void {
    const currentVal = Number(this.budgetOrbInput.value);
    for (const btn of this.quickOrbButtons) {
      const btnVal = Number(btn.dataset.quickOrbs);
      btn.classList.toggle('is-active', Number.isFinite(currentVal) && currentVal === btnVal);
    }
  }

  private renderLuckSection(analysis: LuckAnalysis): void {
    const badgeClass = getLuckBadgeClass(analysis.label);

    if (analysis.pulls === 0) {
      this.luckBody.innerHTML = `
        <div class="luck-header">
          <div class="luck-score-wrap">
            <span class="luck-score-label">運スコア</span>
            <span class="luck-score-num luck-score-num--empty">--</span>
            <span class="luck-score-base">/ 理論値 50.0</span>
          </div>
          <span class="luck-badge ${badgeClass}">未抽選</span>
        </div>

        <div class="luck-gauge is-empty" aria-label="運スコアゲージ 未抽選">
          <div class="luck-gauge__track">
            <div class="luck-gauge__center-mark" title="理論値 50"></div>
          </div>
          <div class="luck-gauge__scale">
            <span>20（爆死）</span>
            <span>50（理論値）</span>
            <span>80（神引き）</span>
          </div>
        </div>

        <p class="luck-empty-msg">まだガチャを引いていません。ガチャを回すと実測排出率と運スコアをリアルタイム分析します。</p>

        <div class="luck-metrics">
          <div class="luck-metric">
            <span class="luck-metric__label">累計抽選（通常枠）</span>
            <strong class="luck-metric__val">0連</strong>
            <span class="luck-metric__sub">ホシ玉発動 0回</span>
          </div>
          <div class="luck-metric">
            <span class="luck-metric__label">★5-6 実測率</span>
            <strong class="luck-metric__val">—</strong>
            <span class="luck-metric__sub">理論値 ${analysis.star5.expectedRate.toFixed(1)}%</span>
          </div>
          <div class="luck-metric">
            <span class="luck-metric__label">限定 実測率</span>
            <strong class="luck-metric__val">—</strong>
            <span class="luck-metric__sub">理論値 ${analysis.limited.expectedRate.toFixed(1)}%</span>
          </div>
        </div>
      `;
      return;
    }

    const markerPos = Math.min(100, Math.max(0, ((analysis.score - 20) / 60) * 100));
    const star5Diff = formatRateDiff(analysis.star5.diff, analysis.pulls);
    const limitedDiff = formatRateDiff(analysis.limited.diff, analysis.pulls);

    this.luckBody.innerHTML = `
      <div class="luck-header">
        <div class="luck-score-wrap">
          <span class="luck-score-label">運スコア</span>
          <span class="luck-score-num">${analysis.score.toFixed(1)}</span>
          <span class="luck-score-base">/ 理論値 50.0</span>
        </div>
        <span class="luck-badge ${badgeClass}">${escapeHtml(analysis.label)}</span>
      </div>

      <div class="luck-gauge" role="meter" aria-valuemin="20" aria-valuemax="80" aria-valuenow="${analysis.score.toFixed(1)}" aria-label="運スコア ${analysis.score.toFixed(1)}（${analysis.label}）">
        <div class="luck-gauge__track">
          <div class="luck-gauge__fill" style="width: ${markerPos.toFixed(1)}%"></div>
          <div class="luck-gauge__center-mark" title="理論値 50"></div>
          <div class="luck-gauge__marker ${badgeClass}" style="left: ${markerPos.toFixed(1)}%"></div>
        </div>
        <div class="luck-gauge__scale">
          <span>20（爆死）</span>
          <span>50（理論値）</span>
          <span>80（神引き）</span>
        </div>
      </div>

      <div class="luck-metrics">
        <div class="luck-metric">
          <span class="luck-metric__label">累計抽選（通常枠）</span>
          <strong class="luck-metric__val">${analysis.pulls.toLocaleString('ja-JP')}連</strong>
          <span class="luck-metric__sub">ホシ玉 ${analysis.hoshidama.triggers}回（限定 ${analysis.hoshidama.limitedCount}）</span>
        </div>
        <div class="luck-metric">
          <span class="luck-metric__label">★5-6 実測率</span>
          <strong class="luck-metric__val">${analysis.star5.actualRate.toFixed(2)}%</strong>
          <span class="luck-metric__sub">${analysis.star5.count}体 / <span class="${star5Diff.cls}">${star5Diff.text}</span>（理論${analysis.star5.expectedRate.toFixed(1)}%）</span>
        </div>
        <div class="luck-metric">
          <span class="luck-metric__label">限定 実測率</span>
          <strong class="luck-metric__val">${analysis.limited.actualRate.toFixed(2)}%</strong>
          <span class="luck-metric__sub">${analysis.limited.count}体 / <span class="${limitedDiff.cls}">${limitedDiff.text}</span>（理論${analysis.limited.expectedRate.toFixed(1)}%）</span>
        </div>
      </div>
      <p class="luck-footnote">※実測排出率は通常枠のみで算出（ホシ玉ガチャの★5-6確定枠は除外）</p>
    `;
  }

  private buildShareText(state: GachaState, analysis: LuckAnalysis): string {
    const rateLabel = GACHA_2027.orbRates[state.rateMode].label;
    const thirteenCount = state.collection['thirteen'] ?? 0;
    const mebiusNy = state.collection['mebius-newyear'] ?? 0;
    const kuonNy = state.collection['kuon-newyear'] ?? 0;
    const nyTotal = mebiusNy + kuonNy;
    const limitedTotal = LIMITED_CHARACTERS.reduce((sum, char) => sum + (state.collection[char.id] ?? 0), 0);
    const luckText = analysis.pulls > 0 ? `${analysis.score.toFixed(1)}（${analysis.label}）` : '未抽選';

    return [
      '【2027新春 超・獣神祭 ガチャ戦績】',
      `累計: ${analysis.pulls.toLocaleString('ja-JP')}連（10連 ${state.tenPullCount}回 / ホシ玉 ${analysis.hoshidama.triggers}回）`,
      `消費オーブ: ${state.totalOrbsSpent.toLocaleString('ja-JP')}個（${formatYen(state.totalYen)}・${rateLabel}）`,
      `サーティーン: ${thirteenCount}体 / 正月枠: ${nyTotal}体（メビウス${mebiusNy}・久遠${kuonNy}）`,
      `限定合計: ${limitedTotal}体 / 運スコア: ${luckText}`,
      '#モンスト #超獣神祭2027 #新春ガチャシミュレーター',
      SHARE_URL,
    ].join('\n');
  }

  private renderShareSection(state: GachaState, analysis: LuckAnalysis): void {
    const text = this.buildShareText(state, analysis);
    this.currentShareText = text;
    this.sharePreview.textContent = text;
    this.shareXLink.href = `https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}`;
  }

  private async copyShareText(): Promise<void> {
    if (!this.currentShareText) return;
    let copied = false;

    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      try {
        await navigator.clipboard.writeText(this.currentShareText);
        copied = true;
      } catch {
        copied = false;
      }
    }

    if (!copied) {
      // Clipboard API 非対応・拒否環境向けフォールバック
      const textarea = document.createElement('textarea');
      textarea.value = this.currentShareText;
      textarea.setAttribute('readonly', 'true');
      textarea.style.position = 'fixed';
      textarea.style.left = '-9999px';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      try {
        copied = document.execCommand('copy');
      } catch {
        copied = false;
      } finally {
        textarea.remove();
      }
    }

    if (copied) {
      this.showToast('戦績テキストをクリップボードにコピーしました');
    } else {
      this.showToast('コピーに失敗しました。テキストを長押しして選択してください');
    }
  }

  private showToast(message: string): void {
    if (this.toastTimer !== null) {
      window.clearTimeout(this.toastTimer);
    }
    this.toastEl.textContent = message;
    this.toastEl.hidden = false;
    this.toastEl.classList.remove('is-visible');
    // リフローでアニメーションを毎回再生させる
    void this.toastEl.offsetWidth;
    this.toastEl.classList.add('is-visible');

    this.toastTimer = window.setTimeout(() => {
      this.toastEl.classList.remove('is-visible');
      this.toastEl.hidden = true;
      this.toastTimer = null;
    }, 2400);
  }

  private executeAutoRun(): void {
    const result = runUntilTarget(this.selectedPreset, { maxPulls: DEFAULT_MAX_PULLS });
    this.autoRunCount += 1;
    this.lastAutoRun = {
      preset: this.selectedPreset,
      runNumber: this.autoRunCount,
      result,
    };

    const activeRateMode: RateMode = this.latestState?.rateMode ?? 'normal';
    this.renderAutoRunResult(this.selectedPreset, this.autoRunCount, result, activeRateMode);
    this.autoRunBtn.textContent = 'もう1回試す（振れ幅を見る）';
  }

  private renderAutoRunResult(
    presetId: TargetPresetId,
    runNumber: number,
    result: AutoRunResult,
    activeRateMode: RateMode,
  ): void {
    const presetMeta = TARGET_PRESETS.find((p) => p.id === presetId);
    const presetLabel = presetMeta ? presetMeta.label : presetId;
    const statusClass = result.achieved ? 'status-badge--ok' : 'status-badge--fail';
    const statusText = result.achieved ? '目標達成！' : `上限${DEFAULT_MAX_PULLS.toLocaleString('ja-JP')}連で未達`;

    // 未達時の進捗表示
    const progressHtml = !result.achieved
      ? `
        <div class="autorun-progress">
          ${Object.entries(result.required)
            .map(([id, reqCount]) => {
              const name = requireCharacter(id).name;
              const got = result.obtained[id] ?? 0;
              return `<span class="autorun-progress__item">${escapeHtml(name)} ${got}/${reqCount}</span>`;
            })
            .join('')}
        </div>
      `
      : '';

    // 獲得限定の内訳
    const limitedChips = LIMITED_CHARACTERS.filter((c) => (result.limitedBreakdown[c.id] ?? 0) > 0)
      .map((char) => {
        const count = result.limitedBreakdown[char.id] ?? 0;
        const tier = getCharacterTier(char);
        return `<span class="sim-chip sim-chip--${tier}">${escapeHtml(char.name)}<strong>×${count}</strong></span>`;
      })
      .join('');

    // 獲得おまけ集計（金の新春おまけを先頭に強調表示）
    const goldOmakeEntries = GACHA_2027.goldOmake.items
      .map((item) => ({ id: item.id, name: item.name, count: result.omake[item.id] ?? 0 }))
      .filter((item) => item.count > 0);
    const regularOmakeEntries = Object.entries(result.omake)
      .filter(([id, count]) => count > 0 && !GOLD_OMAKE_IDS.has(id))
      .map(([id, count]) => ({ id, name: getOmakeName(id), count }));

    const omakeChips = [
      ...goldOmakeEntries.map(
        (item) => `<span class="sim-chip sim-chip--gold">★ ${escapeHtml(item.name)}<strong>×${item.count}</strong></span>`,
      ),
      ...regularOmakeEntries.map(
        (item) => `<span class="sim-chip">${escapeHtml(item.name)}<strong>×${item.count.toLocaleString('ja-JP')}</strong></span>`,
      ),
    ].join('');

    this.autoRunResultEl.innerHTML = `
      <div class="autorun-result">
        <div class="autorun-result__head">
          <div class="autorun-result__title">
            <span class="status-badge ${statusClass}">${statusText}</span>
            <span class="autorun-result__preset">${escapeHtml(presetLabel)}</span>
          </div>
          <span class="autorun-run-num">試算 #${runNumber}</span>
        </div>

        ${progressHtml}

        <div class="sim-kpi-grid">
          <div class="sim-kpi">
            <span class="sim-kpi__label">総連数</span>
            <strong class="sim-kpi__val">${result.totalPulls.toLocaleString('ja-JP')}連</strong>
            <span class="sim-kpi__sub">10連 ${result.tenPulls.toLocaleString('ja-JP')}回</span>
          </div>
          <div class="sim-kpi">
            <span class="sim-kpi__label">消費オーブ</span>
            <strong class="sim-kpi__val sim-kpi__val--gold">${result.orbsSpent.toLocaleString('ja-JP')}個</strong>
            <span class="sim-kpi__sub">ホシ玉 ${result.hoshidamaTriggers}回発動</span>
          </div>
          <div class="sim-kpi">
            <span class="sim-kpi__label">課金額換算</span>
            <strong class="sim-kpi__val sim-kpi__val--crimson">${formatYen(result.yen[activeRateMode])}</strong>
            <span class="sim-kpi__sub">
              通常 ${formatYen(result.yen.normal)} / お得 ${formatYen(result.yen.bulk)}
            </span>
          </div>
          <div class="sim-kpi">
            <span class="sim-kpi__label">排出合計</span>
            <strong class="sim-kpi__val">限定 ${result.limitedCount}体</strong>
            <span class="sim-kpi__sub">★5-6 合計 ${result.star5Count}体</span>
          </div>
        </div>

        <div class="sim-subblock">
          <div class="sim-subblock__label">獲得限定の内訳（${result.limitedCount}体）</div>
          <div class="sim-breakdown-chips">
            ${limitedChips || '<span class="sim-none-text">限定キャラの排出はありませんでした</span>'}
          </div>
        </div>

        <div class="sim-subblock">
          <div class="sim-subblock__label">獲得おまけ集計</div>
          <div class="sim-breakdown-chips">
            ${omakeChips || '<span class="sim-none-text">おまけはありませんでした</span>'}
          </div>
        </div>
      </div>
    `;
  }

  private executeBudgetSimulation(): void {
    if (this.isSimulating) return;

    const rawValue = Number(this.budgetOrbInput.value);
    if (!Number.isFinite(rawValue) || rawValue < MIN_ORBS) {
      this.budgetResultEl.innerHTML = `<p class="sim-error">オーブ数は ${MIN_ORBS}〜${MAX_ORBS.toLocaleString('ja-JP')} 個の範囲で入力してください。</p>`;
      return;
    }

    const orbs = Math.min(MAX_ORBS, Math.max(MIN_ORBS, Math.floor(rawValue)));
    this.budgetOrbInput.value = String(orbs);
    this.syncQuickOrbActiveState();

    const trialsRaw = Number(this.budgetTrialsSelect.value);
    const trials = Number.isInteger(trialsRaw) && trialsRaw > 0 ? trialsRaw : DEFAULT_TRIALS;

    this.isSimulating = true;
    this.budgetExecBtn.disabled = true;
    this.budgetOrbInput.disabled = true;
    this.budgetTrialsSelect.disabled = true;
    for (const btn of this.quickOrbButtons) btn.disabled = true;

    this.budgetResultEl.innerHTML = `
      <div class="sim-loading" role="status" aria-live="polite">
        <span class="sim-spinner" aria-hidden="true"></span>
        <span>オーブ ${orbs.toLocaleString('ja-JP')}個 × ${trials.toLocaleString('ja-JP')}回 を試算中...</span>
      </div>
    `;

    // ローディング表示を確実に1フレーム描画してから同期計算を実行する
    window.requestAnimationFrame(() => {
      window.setTimeout(() => {
        try {
          const startedAt = performance.now();
          const result = simulateBudget(orbs, { trials });
          const elapsedMs = performance.now() - startedAt;
          this.renderBudgetResult(result, elapsedMs);
        } catch (err) {
          const message = err instanceof Error ? err.message : '試算中にエラーが発生しました。';
          this.budgetResultEl.innerHTML = `<p class="sim-error">${escapeHtml(message)}</p>`;
        } finally {
          this.isSimulating = false;
          this.budgetExecBtn.disabled = false;
          this.budgetOrbInput.disabled = false;
          this.budgetTrialsSelect.disabled = false;
          for (const btn of this.quickOrbButtons) btn.disabled = false;
        }
      }, 24);
    });
  }

  private renderBudgetResult(result: BudgetResult, elapsedMs: number): void {
    const leftover = result.orbs - result.orbsUsed;
    const elapsedText = elapsedMs >= 1000 ? `${(elapsedMs / 1000).toFixed(2)}秒` : `${Math.round(elapsedMs)}ms`;

    const bars = [
      { key: 'zero', label: '0体', value: result.pickupHistogram.zero },
      { key: 'one', label: '1体', value: result.pickupHistogram.one },
      { key: 'two', label: '2体', value: result.pickupHistogram.two },
      { key: 'three', label: '3体以上', value: result.pickupHistogram.threeOrMore },
    ];
    const maxVal = Math.max(...bars.map((b) => b.value), 1);

    const barsHtml = bars
      .map((bar) => {
        const heightPct = bar.value > 0 ? Math.max(4, (bar.value / maxVal) * 100) : 0;
        return `
          <div class="histogram-col">
            <span class="histogram-val">${bar.value.toFixed(1)}%</span>
            <div class="histogram-bar-wrap">
              <div
                class="histogram-bar histogram-bar--${bar.key}"
                style="height: ${heightPct.toFixed(1)}%"
                title="サーティーン ${bar.label}: ${bar.value.toFixed(2)}%"
              ></div>
            </div>
            <span class="histogram-label">${bar.label}</span>
          </div>
        `;
      })
      .join('');

    this.budgetResultEl.innerHTML = `
      <div class="budget-result">
        <div class="budget-result__summary">
          <span>
            オーブ <strong>${result.orbs.toLocaleString('ja-JP')}個</strong>
            （10連 ${result.tenPulls}回 + 単発 ${result.singlePulls}回${leftover > 0 ? ` / 余り ${leftover}個` : ''}）
          </span>
          <span class="budget-result__meta">
            試行 ${result.trials.toLocaleString('ja-JP')}回 ・ ${elapsedText}
          </span>
        </div>

        <div class="budget-prob-grid">
          <div class="prob-card prob-card--pickup">
            <span class="prob-card__label">サーティーン 1体以上</span>
            <strong class="prob-card__val">${result.pickup.atLeast1.toFixed(1)}%</strong>
            <span class="prob-card__sub">2体以上: ${result.pickup.atLeast2.toFixed(1)}%</span>
          </div>
          <div class="prob-card prob-card--newyear">
            <span class="prob-card__label">正月枠 1体以上</span>
            <strong class="prob-card__val">${result.newYear.any.toFixed(1)}%</strong>
            <span class="prob-card__sub">両方コンプ: ${result.newYear.comp.toFixed(1)}%</span>
          </div>
          <div class="prob-card prob-card--limited">
            <span class="prob-card__label">限定 1体以上</span>
            <strong class="prob-card__val">${result.limitedAtLeast1.toFixed(1)}%</strong>
            <span class="prob-card__sub">限定0体: ${result.noLimitedRate.toFixed(1)}%</span>
          </div>
          <div class="prob-card prob-card--bad">
            <span class="prob-card__label">爆死率（★5-6 0体）</span>
            <strong class="prob-card__val">${result.noStar5Rate.toFixed(1)}%</strong>
            <span class="prob-card__sub">ホシ玉込み</span>
          </div>
        </div>

        <div class="budget-avg-row">
          <span class="budget-avg-pill">平均★5-6: <strong>${result.averageStar5.toFixed(2)}体</strong></span>
          <span class="budget-avg-pill">平均限定: <strong>${result.averageLimited.toFixed(2)}体</strong></span>
          <span class="budget-avg-pill">平均ホシ玉: <strong>${result.averageHoshidama.toFixed(2)}回</strong></span>
        </div>

        <div class="histogram">
          <div class="histogram__title">サーティーン獲得数の分布（確率）</div>
          <div class="histogram-bars" role="img" aria-label="サーティーン獲得数分布: 0体 ${result.pickupHistogram.zero.toFixed(1)}%、1体 ${result.pickupHistogram.one.toFixed(1)}%、2体 ${result.pickupHistogram.two.toFixed(1)}%、3体以上 ${result.pickupHistogram.threeOrMore.toFixed(1)}%">
            ${barsHtml}
          </div>
        </div>
      </div>
    `;
  }
}
