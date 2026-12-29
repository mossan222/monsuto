import './styles/main.css';
import { GACHA_2027 } from './data/gacha2027';
import { gachaStore } from './state/store';
import type { GachaState, RateMode } from './state/store';
import { AnalyticsView } from './ui/analyticsView';
import { gachaAudio } from './ui/audio';
import { escapeHtml, formatYen } from './ui/catalog';
import { PullStage } from './ui/pullStage';
import { ResultView } from './ui/resultView';

/**
 * 2027新春 超・獣神祭 ガチャシミュレーター UI エントリポイント。
 * 抽選・状態管理は src/state/store.ts の gachaStore を呼び出し専用で利用する。
 */
function bootstrap(): void {
  const app = document.querySelector<HTMLDivElement>('#app');
  if (!app) throw new Error('#app が見つかりません');

  let pullMode: 'single' | 'ten' = 'ten';
  let skipEffects = false;
  let isAnimating = false;

  app.innerHTML = `
    <div class="app-shell">
      <header class="site-header">
        <div class="site-header__brand">
          <div class="site-header__emblem" aria-hidden="true">2027<br />新春</div>
          <div>
            <div class="site-header__kicker">
              <span>超・獣神祭 ガチャシミュレーター</span>
              ${GACHA_2027.isProvisional ? '<span class="provisional-badge">仮確率設定</span>' : ''}
            </div>
            <h1 class="site-header__title">${escapeHtml(GACHA_2027.title)}</h1>
          </div>
        </div>
        <button type="button" class="rates-toggle-btn" data-rates-toggle aria-expanded="false">
          提供割合を見る ▾
        </button>
      </header>

      <section class="rates-drawer" data-rates-drawer hidden aria-label="提供割合">
        <h2 class="rates-drawer__title">提供割合（合計100.0%）</h2>
        <div class="rates-list">
          ${GACHA_2027.pools
            .map(
              (pool) => `
                <div class="rates-item">
                  <span>${escapeHtml(pool.label)}</span>
                  <span class="rates-item__val">${pool.rate.toFixed(1)}%</span>
                </div>
              `,
            )
            .join('')}
        </div>
        <p class="rates-drawer__note">
          ホシ玉ガチャ（★4を${GACHA_2027.hoshidama.threshold}体排出で発動）：キュピーン（限定確定）発生率
          ${Math.round(GACHA_2027.hoshidama.kyupiinRate * 100)}% ／
          通常時は★5-6比率で抽選
        </p>
      </section>

      <section class="hud-grid" aria-label="ステータス">
        <article class="hud-card">
          <div class="hud-card__label"><span>累計消費オーブ</span></div>
          <div class="hud-card__value hud-card__value--gold" data-hud-orbs>0個</div>
          <div class="hud-card__sub" data-hud-total-pulls>総排出 0体</div>
        </article>

        <article class="hud-card">
          <div class="hud-card__label"><span>課金額換算</span></div>
          <div class="hud-card__value hud-card__value--crimson" data-hud-yen>¥0</div>
          <div class="rate-switch" role="group" aria-label="オーブ換算レート切替">
            <button type="button" class="rate-switch__btn" data-rate-mode="normal">通常(180個)</button>
            <button type="button" class="rate-switch__btn" data-rate-mode="bulk">お得(200個)</button>
          </div>
        </article>

        <article class="hud-card">
          <div class="hud-card__label">
            <span>10連累計</span>
            <span class="hud-card__sub" data-hud-gold-next></span>
          </div>
          <div class="hud-card__value" data-hud-ten-count>0回</div>
          <div class="gold-steps" data-hud-gold-steps aria-label="金の新春おまけ進捗"></div>
        </article>

        <article class="hud-card hoshi-card" data-hud-hoshi-card>
          <div class="hud-card__label">
            <span>ホシ玉ゲージ</span>
            <span class="hud-card__sub" data-hud-hoshi-triggers>発動 0回</span>
          </div>
          <div class="hud-card__value hud-card__value--gold" data-hud-hoshi-count>0 / 50</div>
          <div class="hoshi-gauge" data-hud-hoshi-gauge>
            <div class="hoshi-gauge__fill" data-hud-hoshi-fill></div>
          </div>
        </article>
      </section>

      <main class="workspace">
        <section class="stage-panel" aria-label="ガチャ実行エリア">
          <div data-stage-mount></div>

          <div class="controls">
            <div class="mode-selector" role="group" aria-label="引っ張りモード切替">
              <button type="button" class="mode-tab" data-mode="single">
                引っ張り: シングル（${GACHA_2027.costs.single}個）
              </button>
              <button type="button" class="mode-tab is-active" data-mode="ten">
                引っ張り: 10連（${GACHA_2027.costs.ten}個）
              </button>
            </div>

            <div class="pull-actions">
              <button type="button" class="pull-btn pull-btn--single" data-pull="single">
                <span class="pull-btn__main">シングルを引く</span>
                <span class="pull-btn__cost">オーブ ${GACHA_2027.costs.single}個</span>
              </button>
              <button type="button" class="pull-btn pull-btn--ten" data-pull="ten">
                <span class="pull-btn__main">10連を引く</span>
                <span class="pull-btn__cost">オーブ ${GACHA_2027.costs.ten}個・特別おまけ付</span>
              </button>
            </div>

            <div class="utility-bar">
              <div class="toggle-group">
                <button type="button" class="toggle-chip" data-toggle-skip aria-pressed="false">
                  <span class="toggle-chip__dot" aria-hidden="true"></span>
                  <span>演出スキップ: <strong data-skip-label>OFF</strong></span>
                </button>
                <button type="button" class="toggle-chip is-on" data-toggle-audio aria-pressed="true">
                  <span class="toggle-chip__dot" aria-hidden="true"></span>
                  <span>効果音: <strong data-audio-label>ON</strong></span>
                </button>
              </div>
              <button type="button" class="reset-btn" data-reset>リセット</button>
            </div>
          </div>
        </section>

        <div data-panel-mount></div>
      </main>

      <div data-analytics-mount></div>
    </div>
  `;

  // DOM 参照
  const ratesToggleBtn = app.querySelector<HTMLButtonElement>('[data-rates-toggle]')!;
  const ratesDrawer = app.querySelector<HTMLElement>('[data-rates-drawer]')!;
  const hudOrbs = app.querySelector<HTMLElement>('[data-hud-orbs]')!;
  const hudTotalPulls = app.querySelector<HTMLElement>('[data-hud-total-pulls]')!;
  const hudYen = app.querySelector<HTMLElement>('[data-hud-yen]')!;
  const hudTenCount = app.querySelector<HTMLElement>('[data-hud-ten-count]')!;
  const hudGoldNext = app.querySelector<HTMLElement>('[data-hud-gold-next]')!;
  const hudGoldSteps = app.querySelector<HTMLElement>('[data-hud-gold-steps]')!;
  const hudHoshiCard = app.querySelector<HTMLElement>('[data-hud-hoshi-card]')!;
  const hudHoshiCount = app.querySelector<HTMLElement>('[data-hud-hoshi-count]')!;
  const hudHoshiTriggers = app.querySelector<HTMLElement>('[data-hud-hoshi-triggers]')!;
  const hudHoshiGauge = app.querySelector<HTMLElement>('[data-hud-hoshi-gauge]')!;
  const hudHoshiFill = app.querySelector<HTMLElement>('[data-hud-hoshi-fill]')!;
  const rateButtons = Array.from(app.querySelectorAll<HTMLButtonElement>('[data-rate-mode]'));
  const modeButtons = Array.from(app.querySelectorAll<HTMLButtonElement>('[data-mode]'));
  const pullButtons = Array.from(app.querySelectorAll<HTMLButtonElement>('[data-pull]'));
  const skipBtn = app.querySelector<HTMLButtonElement>('[data-toggle-skip]')!;
  const skipLabel = app.querySelector<HTMLElement>('[data-skip-label]')!;
  const audioBtn = app.querySelector<HTMLButtonElement>('[data-toggle-audio]')!;
  const audioLabel = app.querySelector<HTMLElement>('[data-audio-label]')!;
  const resetBtn = app.querySelector<HTMLButtonElement>('[data-reset]')!;
  const stageMount = app.querySelector<HTMLElement>('[data-stage-mount]')!;
  const panelMount = app.querySelector<HTMLElement>('[data-panel-mount]')!;
  const analyticsMount = app.querySelector<HTMLElement>('[data-analytics-mount]')!;

  // コンポーネント初期化
  const resultView = new ResultView({
    onPullAgain: (kind) => {
      void executePull(kind);
    },
  });

  const analyticsView = new AnalyticsView();

  const pullStage = new PullStage({
    onPullTrigger: () => {
      void executePull(pullMode);
    },
    getModeLabel: () =>
      pullMode === 'ten' ? `10連（${GACHA_2027.costs.ten}個）` : `シングル（${GACHA_2027.costs.single}個）`,
  });

  stageMount.appendChild(pullStage.element);
  panelMount.appendChild(resultView.panelElement);
  analyticsMount.appendChild(analyticsView.element);

  const setPullMode = (mode: 'single' | 'ten') => {
    pullMode = mode;
    for (const btn of modeButtons) {
      btn.classList.toggle('is-active', btn.dataset.mode === mode);
    }
    pullStage.updateModeLabel();
  };

  const setActionButtonsDisabled = (disabled: boolean) => {
    for (const btn of pullButtons) btn.disabled = disabled;
    resetBtn.disabled = disabled;
  };

  const renderHud = (state: GachaState) => {
    hudOrbs.textContent = `${state.totalOrbsSpent.toLocaleString('ja-JP')}個`;
    const totalChars = Object.values(state.collection).reduce((sum, count) => sum + count, 0);
    hudTotalPulls.textContent = `総排出 ${totalChars.toLocaleString('ja-JP')}体`;
    hudYen.textContent = formatYen(state.totalYen);

    for (const btn of rateButtons) {
      btn.classList.toggle('is-active', btn.dataset.rateMode === state.rateMode);
    }

    hudTenCount.textContent = `${state.tenPullCount}回`;
    const milestones = GACHA_2027.goldOmake.tenPullNumbers;
    const nextMilestone = milestones.find((m) => m > state.tenPullCount);
    hudGoldNext.textContent = nextMilestone
      ? `金おまけまであと${nextMilestone - state.tenPullCount}回`
      : '金おまけ獲得済';

    const maxMilestone = Math.max(...milestones, 10);
    hudGoldSteps.innerHTML = Array.from({ length: maxMilestone }, (_, i) => {
      const stepNum = i + 1;
      const isDone = state.tenPullCount >= stepNum;
      const isMilestone = milestones.includes(stepNum);
      return `<span class="gold-step ${isDone ? 'is-done' : ''} ${isMilestone ? 'is-milestone' : ''}" title="${stepNum}回目${isMilestone ? '（金の新春おまけ）' : ''}"></span>`;
    }).join('');

    const threshold = GACHA_2027.hoshidama.threshold;
    const ratio = Math.min(100, (state.hoshidamaCount / threshold) * 100);
    const isHot = state.hoshidamaCount >= Math.floor(threshold * 0.8);
    const triggerCount = state.history.reduce((sum, entry) => sum + entry.outcome.hoshidama.length, 0);

    hudHoshiCount.textContent = `${state.hoshidamaCount} / ${threshold}`;
    hudHoshiTriggers.textContent = `発動 ${triggerCount}回`;
    hudHoshiFill.style.width = `${ratio.toFixed(1)}%`;
    hudHoshiGauge.classList.toggle('is-hot', isHot);
    hudHoshiCard.classList.toggle('is-hot', isHot);
  };

  const renderAll = (state: GachaState) => {
    renderHud(state);
    resultView.renderPanel(state);
    analyticsView.render(state);
  };

  // ガチャ実行ハンドラ
  const executePull = async (kind: 'single' | 'ten') => {
    if (isAnimating) return;
    setPullMode(kind);

    if (skipEffects) {
      // スキップON時は 0ms で即抽選＆結果表示
      const entry = kind === 'ten' ? gachaStore.pullTen() : gachaStore.pullSingle();
      resultView.showResult(entry);
      return;
    }

    // 演出OFF時は演出完了までHUD・パネルの更新を保留してネタバレを防ぐ
    isAnimating = true;
    resultView.closeModal();
    setActionButtonsDisabled(true);

    const entry = kind === 'ten' ? gachaStore.pullTen() : gachaStore.pullSingle();
    try {
      await pullStage.playSequence(entry, { skip: false });
    } finally {
      isAnimating = false;
      setActionButtonsDisabled(false);
      renderAll(gachaStore.getState());
      resultView.showResult(entry);
    }
  };

  // ストア購読
  gachaStore.subscribe((state) => {
    if (isAnimating) return;
    renderAll(state);
  });

  // イベント接続
  ratesToggleBtn.addEventListener('click', () => {
    const willOpen = ratesDrawer.hidden;
    ratesDrawer.hidden = !willOpen;
    ratesToggleBtn.setAttribute('aria-expanded', String(willOpen));
    ratesToggleBtn.textContent = willOpen ? '提供割合を閉じる ▴' : '提供割合を見る ▾';
  });

  for (const btn of rateButtons) {
    btn.addEventListener('click', () => {
      const mode = btn.dataset.rateMode as RateMode | undefined;
      if (!mode) return;
      gachaStore.setRateMode(mode);
    });
  }

  for (const btn of modeButtons) {
    btn.addEventListener('click', () => {
      const mode = btn.dataset.mode === 'single' ? 'single' : 'ten';
      setPullMode(mode);
    });
  }

  for (const btn of pullButtons) {
    btn.addEventListener('click', () => {
      const kind = btn.dataset.pull === 'single' ? 'single' : 'ten';
      void executePull(kind);
    });
  }

  skipBtn.addEventListener('click', () => {
    skipEffects = !skipEffects;
    skipBtn.classList.toggle('is-on', skipEffects);
    skipBtn.setAttribute('aria-pressed', String(skipEffects));
    skipLabel.textContent = skipEffects ? 'ON' : 'OFF';
    if (skipEffects && pullStage.isPlaying()) {
      pullStage.cancelSequence();
    }
  });

  audioBtn.addEventListener('click', () => {
    const muted = gachaAudio.toggleMute();
    const isOn = !muted;
    audioBtn.classList.toggle('is-on', isOn);
    audioBtn.setAttribute('aria-pressed', String(isOn));
    audioLabel.textContent = isOn ? 'ON' : 'OFF';
  });

  resetBtn.addEventListener('click', () => {
    if (isAnimating) pullStage.cancelSequence();
    resultView.closeModal();
    gachaStore.reset();
  });

  // 初期描画
  renderAll(gachaStore.getState());
}

bootstrap();
