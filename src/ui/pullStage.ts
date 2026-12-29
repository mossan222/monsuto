import type { HistoryEntry } from '../state/store';
import { gachaAudio } from './audio';
import { escapeHtml, getCharacterTier, requireCharacter } from './catalog';

/** ステージ内のパーティクル定義 */
interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
  life: number;
  maxLife: number;
  color: string;
  kind: 'ambient' | 'burst';
}

export interface PullStageOptions {
  /** ドラッグを規定距離以上引っ張って離したときのコールバック */
  onPullTrigger: () => void;
  /** 現在の引っ張りモードラベル取得用 */
  getModeLabel: () => string;
}

const MAX_DRAG = 140;
const TRIGGER_DISTANCE = 48;
const AMBIENT_COUNT = 34;

/** ガチャリドラ風の和モダン新春SVGイラスト（外部画像非依存） */
const GACHA_DRAGO_SVG = `
<svg class="drago-svg" viewBox="0 0 220 220" role="img" aria-label="ガチャリドラ">
  <defs>
    <radialGradient id="dragoBody" cx="38%" cy="32%" r="65%">
      <stop offset="0%" stop-color="#86efac" />
      <stop offset="48%" stop-color="#16a34a" />
      <stop offset="100%" stop-color="#064e3b" />
    </radialGradient>
    <linearGradient id="dragoGold" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#fff6b8" />
      <stop offset="50%" stop-color="#f5c542" />
      <stop offset="100%" stop-color="#b45309" />
    </linearGradient>
    <linearGradient id="dragoCrimson" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#ff6b77" />
      <stop offset="55%" stop-color="#dc2626" />
      <stop offset="100%" stop-color="#7f1d1d" />
    </linearGradient>
    <radialGradient id="dragoOrb" cx="35%" cy="30%" r="70%">
      <stop offset="0%" stop-color="#fffbe6" />
      <stop offset="45%" stop-color="#facc15" />
      <stop offset="100%" stop-color="#ea580c" />
    </radialGradient>
  </defs>

  <!-- 背面の後光リング -->
  <circle cx="110" cy="112" r="88" fill="none" stroke="url(#dragoGold)" stroke-width="2" stroke-dasharray="10 7" opacity="0.72" />
  <circle cx="110" cy="112" r="76" fill="none" stroke="rgba(255,232,133,0.3)" stroke-width="1.5" />

  <!-- 金色の角 -->
  <path d="M74 62 L52 24 L88 49 Z" fill="url(#dragoGold)" stroke="#fff3be" stroke-width="1.5" />
  <path d="M146 62 L168 24 L132 49 Z" fill="url(#dragoGold)" stroke="#fff3be" stroke-width="1.5" />

  <!-- 翼（和風紅金の飾り羽） -->
  <path d="M52 126 C20 112 12 86 24 72 C42 82 54 98 62 114 Z" fill="url(#dragoCrimson)" stroke="url(#dragoGold)" stroke-width="2" />
  <path d="M168 126 C200 112 208 86 196 72 C178 82 166 98 158 114 Z" fill="url(#dragoCrimson)" stroke="url(#dragoGold)" stroke-width="2" />

  <!-- 胴体 -->
  <ellipse cx="110" cy="128" rx="60" ry="62" fill="url(#dragoBody)" stroke="url(#dragoGold)" stroke-width="3.5" />
  <!-- お腹の鱗模様（和モダン） -->
  <path d="M76 142 Q110 176 144 142 Q142 182 110 186 Q78 182 76 142 Z" fill="url(#dragoGold)" opacity="0.88" />
  <path d="M88 156 Q110 170 132 156" fill="none" stroke="#92400e" stroke-width="2" opacity="0.55" />
  <path d="M94 168 Q110 178 126 168" fill="none" stroke="#92400e" stroke-width="2" opacity="0.55" />

  <!-- 頭部 -->
  <ellipse cx="110" cy="88" rx="52" ry="44" fill="url(#dragoBody)" stroke="url(#dragoGold)" stroke-width="3.2" />
  <!-- 新春の鉢巻・水引リボン -->
  <path d="M62 74 Q110 56 158 74" fill="none" stroke="url(#dragoCrimson)" stroke-width="8" stroke-linecap="round" />
  <path d="M64 74 Q110 56 156 74" fill="none" stroke="#fff3be" stroke-width="1.5" stroke-dasharray="6 4" />
  <circle cx="110" cy="64" r="9" fill="url(#dragoGold)" stroke="#fff" stroke-width="1.5" />
  <text x="110" y="68" text-anchor="middle" font-size="9" font-weight="900" fill="#7f1d1d">福</text>

  <!-- 目 -->
  <ellipse cx="88" cy="90" rx="11" ry="12" fill="#fffdf2" stroke="#1e293b" stroke-width="2" />
  <circle cx="89" cy="91" r="6" fill="#0f172a" />
  <circle cx="86" cy="87" r="2.6" fill="#fff" />
  <ellipse cx="132" cy="90" rx="11" ry="12" fill="#fffdf2" stroke="#1e293b" stroke-width="2" />
  <circle cx="131" cy="91" r="6" fill="#0f172a" />
  <circle cx="128" cy="87" r="2.6" fill="#fff" />

  <!-- 口と牙 -->
  <path d="M84 112 Q110 128 136 112" fill="#450a0a" stroke="#fde047" stroke-width="2" stroke-linecap="round" />
  <path d="M95 116 L99 124 L103 117 Z" fill="#fff" />
  <path d="M117 117 L121 124 L125 116 Z" fill="#fff" />

  <!-- 中央の発射玉 -->
  <circle cx="110" cy="146" r="19" fill="url(#dragoOrb)" stroke="#fff7c2" stroke-width="2.5" />
  <circle cx="104" cy="139" r="5" fill="#fff" opacity="0.72" />
</svg>
`;

/** 虹雷のインラインSVG（キュピーン演出用） */
const LIGHTNING_SVG = `
<svg class="fx-lightning" viewBox="0 0 400 320" preserveAspectRatio="none" aria-hidden="true">
  <polyline points="55,0 92,78 68,94 128,176 102,190 155,320" fill="none" stroke="#fff" stroke-width="5" opacity="0.92" />
  <polyline points="55,0 92,78 68,94 128,176 102,190 155,320" fill="none" stroke="#38d6ff" stroke-width="11" opacity="0.45" />
  <polyline points="330,0 296,86 322,102 260,188 286,204 235,320" fill="none" stroke="#fff" stroke-width="5" opacity="0.92" />
  <polyline points="330,0 296,86 322,102 260,188 286,204 235,320" fill="none" stroke="#facc15" stroke-width="11" opacity="0.45" />
</svg>
`;

/**
 * 引っ張り操作と確定演出再生を担うステージコンポーネント。
 */
export class PullStage {
  public readonly element: HTMLElement;

  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D | null;
  private readonly arrowSvg: SVGSVGElement;
  private readonly dragoRig: HTMLElement;
  private readonly dragoAura: HTMLElement;
  private readonly modePill: HTMLElement;
  private readonly hintEl: HTMLElement;
  private readonly tensionFill: HTMLElement;
  private readonly tensionText: HTMLElement;
  private readonly fxLayer: HTMLElement;
  private readonly options: PullStageOptions;

  private width = 600;
  private height = 380;
  private particles: Particle[] = [];
  private rafId: number | null = null;
  private lastFrameTime = 0;
  private resizeObserver: ResizeObserver | null = null;

  // ドラッグ状態
  private draggingPointerId: number | null = null;
  private dragStartX = 0;
  private dragStartY = 0;
  private dragRatio = 0;

  // 演出再生・中断制御
  private playing = false;
  private sequenceToken = 0;
  private activeTimers = new Set<number>();
  private finishPlayback: (() => void) | null = null;

  constructor(options: PullStageOptions) {
    this.options = options;
    this.element = document.createElement('div');
    this.element.className = 'pull-stage';
    this.element.setAttribute('role', 'region');
    this.element.setAttribute('aria-label', 'ガチャ引っ張りステージ');

    this.element.innerHTML = `
      <canvas class="pull-stage__canvas" aria-hidden="true"></canvas>
      <div class="pull-stage__decor" aria-hidden="true"></div>
      <div class="pull-stage__mode-pill"></div>
      <div class="pull-stage__tension-wrap" aria-hidden="true">
        <span class="pull-stage__tension-text">テンション</span>
        <div class="pull-stage__tension-bar">
          <div class="pull-stage__tension-fill"></div>
        </div>
      </div>
      <svg class="pull-stage__arrow-svg" aria-hidden="true"></svg>
      <div class="pull-stage__center">
        <div class="drago-aura"></div>
        <div class="drago-rig">${GACHA_DRAGO_SVG}</div>
      </div>
      <div class="pull-stage__hint">▼ 下に引っ張って離す（または下のボタン）</div>
      <div class="stage-fx" hidden></div>
    `;

    this.canvas = this.element.querySelector('.pull-stage__canvas') as HTMLCanvasElement;
    this.ctx = this.canvas.getContext('2d');
    this.arrowSvg = this.element.querySelector('.pull-stage__arrow-svg') as SVGSVGElement;
    this.dragoRig = this.element.querySelector('.drago-rig') as HTMLElement;
    this.dragoAura = this.element.querySelector('.drago-aura') as HTMLElement;
    this.modePill = this.element.querySelector('.pull-stage__mode-pill') as HTMLElement;
    this.hintEl = this.element.querySelector('.pull-stage__hint') as HTMLElement;
    this.tensionFill = this.element.querySelector('.pull-stage__tension-fill') as HTMLElement;
    this.tensionText = this.element.querySelector('.pull-stage__tension-text') as HTMLElement;
    this.fxLayer = this.element.querySelector('.stage-fx') as HTMLElement;

    this.updateModeLabel();
    this.bindEvents();
    this.initCanvas();
  }

  /** モードピルの文言を更新する */
  public updateModeLabel(): void {
    this.modePill.textContent = `引っ張り: ${this.options.getModeLabel()}`;
  }

  /** 演出再生中かどうか */
  public isPlaying(): boolean {
    return this.playing;
  }

  /** 進行中の演出を即中断する */
  public cancelSequence(): void {
    if (!this.playing) return;
    this.sequenceToken += 1;
    this.clearTimers();
    this.playing = false;
    this.element.classList.remove('is-playing');
    this.fxLayer.hidden = true;
    this.fxLayer.innerHTML = '';
    this.dragoRig.classList.remove('is-reverse-spin', 'is-launch');
    const resolve = this.finishPlayback;
    this.finishPlayback = null;
    if (resolve) resolve();
  }

  /**
   * 抽選結果と確定演出計画に応じて段階的な演出を再生する。
   * skip=true の場合はタイマーを一切介さず 0ms で即 resolve する。
   */
  public playSequence(entry: HistoryEntry, options: { skip: boolean }): Promise<void> {
    if (options.skip) {
      return Promise.resolve();
    }

    this.cancelSequence();
    this.playing = true;
    const token = ++this.sequenceToken;
    this.element.classList.add('is-playing');
    this.fxLayer.hidden = false;

    return new Promise<void>((resolve) => {
      this.finishPlayback = resolve;
      void this.runSequence(entry, token).finally(() => {
        if (token !== this.sequenceToken) return;
        this.playing = false;
        this.element.classList.remove('is-playing');
        this.fxLayer.hidden = true;
        this.fxLayer.innerHTML = '';
        this.dragoRig.classList.remove('is-reverse-spin', 'is-launch');
        this.finishPlayback = null;
        resolve();
      });
    });
  }

  /** リソース解放 */
  public destroy(): void {
    this.cancelSequence();
    if (this.rafId !== null) cancelAnimationFrame(this.rafId);
    this.resizeObserver?.disconnect();
  }

  private async runSequence(entry: HistoryEntry, token: number): Promise<void> {
    const alive = () => token === this.sequenceToken;
    const effectType = entry.effect.effect;

    // 1. 確定前兆フェーズ
    gachaAudio.playLaunch(effectType);
    if (effectType === 'pickup_confirm') {
      this.dragoRig.classList.add('is-launch');
      this.spawnBurst(38, ['#38d6ff', '#b0f1ff', '#ffe885', '#ffffff']);
      this.renderFxOverlay(
        'stage-fx--pickup',
        `
          <div class="fx-pillar"></div>
          <div class="fx-flash"></div>
          <div class="fx-banner fx-banner--pickup">✨ 天空確定！新限定サーティーン降臨!! ✨</div>
          <div class="fx-sub">超UP 目玉限定キャラが出現します</div>
        `,
      );
      await this.wait(1100, token);
      if (!alive()) return;
    } else if (effectType === 'limited_confirm') {
      this.dragoRig.classList.add('is-reverse-spin');
      this.spawnBurst(32, ['#f5c542', '#ff6b77', '#fff6b8']);
      this.renderFxOverlay(
        'stage-fx--limited',
        `
          <div class="fx-flash"></div>
          <div class="fx-banner fx-banner--limited">⚡ 逆回転！超・獣神祭限定 確定!! ⚡</div>
          <div class="fx-sub">限定キャラクターが排出されます</div>
        `,
      );
      await this.wait(950, token);
      if (!alive()) return;
    } else {
      this.dragoRig.classList.add('is-launch');
      this.spawnBurst(20, ['#f5c542', '#ffffff', '#ff9aa3']);
      this.renderFxOverlay(
        '',
        `
          <div class="fx-flash"></div>
          <div class="fx-banner">${entry.outcome.kind === 'ten' ? '10連ガチャ 発射！' : 'シングルガチャ 発射！'}</div>
        `,
      );
      await this.wait(400, token);
      if (!alive()) return;
    }

    // 2. 卵飛び出し＆開封フェーズ（初ゲ対象枠では「止まる」タメ演出）
    const isSingle = entry.outcome.kind === 'single';
    const newIndexSet = new Set(entry.effect.newIndexes);
    this.renderFxOverlay(
      '',
      `
        <div class="fx-egg-tray ${isSingle ? 'fx-egg-tray--single' : ''}"></div>
        <div class="fx-sub fx-egg-status">${isSingle ? '結果を開封中…' : '卵が出現中…（タップでスキップ）'}</div>
      `,
    );
    const tray = this.fxLayer.querySelector('.fx-egg-tray') as HTMLElement;
    const statusEl = this.fxLayer.querySelector('.fx-egg-status') as HTMLElement;

    for (let i = 0; i < entry.outcome.characterIds.length; i++) {
      if (!alive()) return;
      const charId = entry.outcome.characterIds[i];
      if (!charId) continue;
      const char = requireCharacter(charId);
      const tier = getCharacterTier(char);
      const isGold = char.rarity >= 5;
      const isNew = newIndexSet.has(i);
      const shouldStop = isNew && isGold;

      const egg = document.createElement('div');
      egg.className = [
        'fx-egg',
        tier === 'pickup' ? 'fx-egg--pickup' : isGold ? 'fx-egg--gold' : 'fx-egg--silver',
        tier === 'limited' || tier === 'newyear' ? 'fx-egg--limited' : '',
      ]
        .filter(Boolean)
        .join(' ');
      egg.innerHTML = `${isGold ? `★${char.rarity}` : '★4'}${isNew && isGold ? '<span class="fx-egg__tag">初ゲ</span>' : ''}`;
      tray.appendChild(egg);

      if (shouldStop) {
        egg.classList.add('is-stopping');
        gachaAudio.playStopNew();
        statusEl.textContent = '…ピタッ！未所持★5-6 確定!!';
        const stopOverlay = document.createElement('div');
        stopOverlay.className = 'fx-stop-overlay';
        stopOverlay.innerHTML = `
          <div class="fx-stop-ring"></div>
          <div class="fx-stop-label">初ゲ!!</div>
        `;
        this.fxLayer.appendChild(stopOverlay);
        this.spawnBurst(24, ['#ffe885', '#ffffff', '#ff9aa3']);
        await this.wait(480, token);
        stopOverlay.remove();
        if (!alive()) return;
      } else {
        gachaAudio.playEggPop(isGold);
      }

      egg.classList.add('is-cracked');
      await this.wait(isSingle ? 260 : 95, token);
      if (!alive()) return;
    }

    await this.wait(220, token);
    if (!alive()) return;

    // 3. ホシ玉発動フェーズ
    for (let i = 0; i < entry.outcome.hoshidama.length; i++) {
      if (!alive()) return;
      const bonus = entry.outcome.hoshidama[i];
      if (!bonus) continue;
      const bonusEffect = entry.effect.hoshidama[i];
      const isKyupiin = bonus.isKyupiin || bonusEffect?.effect === 'hoshidama_kyupiin';
      const isBonusStop = !isKyupiin && bonusEffect?.effect === 'stop_new';

      gachaAudio.playHoshidama(isKyupiin);

      if (isKyupiin) {
        this.spawnBurst(44, ['#ff4d8d', '#facc15', '#38d6ff', '#c084fc', '#ffffff']);
        this.renderFxOverlay(
          'stage-fx--kyupiin',
          `
            ${LIGHTNING_SVG}
            <div class="fx-flash"></div>
            <div class="fx-hoshi-orb fx-hoshi-orb--kyupiin">★</div>
            <div class="fx-banner fx-banner--kyupiin">🌈 キュピーン!! 限定キャラ確定!! 🌈</div>
            <div class="fx-sub">ホシ玉 50個達成！奇跡の限定召喚</div>
          `,
        );
        await this.wait(1150, token);
      } else {
        this.spawnBurst(30, ['#ffe885', '#f5c542', '#ffffff']);
        this.renderFxOverlay(
          'stage-fx--hoshidama',
          `
            <div class="fx-flash"></div>
            <div class="fx-hoshi-orb">★</div>
            <div class="fx-banner fx-banner--limited">★ ホシ玉ガチャ発動！★5-6確定 ★</div>
            <div class="fx-sub">${isBonusStop ? '初ゲの★5-6キャラが出現!!' : '50個到達ボーナス！'}</div>
          `,
        );
        await this.wait(820, token);
      }
      if (!alive()) return;
    }

    // 結果ファンファーレ
    const hasLimited =
      entry.effect.effect === 'pickup_confirm' ||
      entry.effect.effect === 'limited_confirm' ||
      entry.effect.hoshidama.some((h) => h.effect === 'hoshidama_kyupiin');
    gachaAudio.playResultFanfare(hasLimited);
  }

  private renderFxOverlay(modifierClass: string, innerHtml: string): void {
    this.fxLayer.className = modifierClass ? `stage-fx ${modifierClass}` : 'stage-fx';
    this.fxLayer.innerHTML = `${innerHtml}<button type="button" class="fx-skip-btn" data-fx-skip>スキップ ▶</button>`;
    const skipBtn = this.fxLayer.querySelector('[data-fx-skip]');
    skipBtn?.addEventListener('click', (event) => {
      event.stopPropagation();
      this.cancelSequence();
    });
  }

  private wait(ms: number, token: number): Promise<void> {
    if (token !== this.sequenceToken) return Promise.resolve();
    return new Promise((resolve) => {
      const id = window.setTimeout(() => {
        this.activeTimers.delete(id);
        resolve();
      }, ms);
      this.activeTimers.add(id);
    });
  }

  private clearTimers(): void {
    for (const id of this.activeTimers) {
      window.clearTimeout(id);
    }
    this.activeTimers.clear();
  }

  private bindEvents(): void {
    this.element.addEventListener('pointerdown', (event) => {
      // 演出再生中のステージタップはスキップとして扱う
      if (this.playing) {
        if ((event.target as HTMLElement | null)?.closest('[data-fx-skip]')) return;
        this.cancelSequence();
        return;
      }
      if (event.button !== 0 && event.pointerType === 'mouse') return;

      this.draggingPointerId = event.pointerId;
      this.dragStartX = event.clientX;
      this.dragStartY = event.clientY;
      this.dragRatio = 0;
      gachaAudio.resetTension();
      this.element.classList.add('is-dragging');
      try {
        this.element.setPointerCapture(event.pointerId);
      } catch {
        // 一部環境で setPointerCapture が失敗しても継続
      }
      this.updateDragVisual(0, 0);
    });

    this.element.addEventListener('pointermove', (event) => {
      if (this.draggingPointerId !== event.pointerId) return;
      const dx = event.clientX - this.dragStartX;
      const dy = event.clientY - this.dragStartY;
      this.updateDragVisual(dx, dy);
    });

    const releaseDrag = (event: PointerEvent, cancelled: boolean) => {
      if (this.draggingPointerId !== event.pointerId) return;
      const dx = event.clientX - this.dragStartX;
      const dy = event.clientY - this.dragStartY;
      const dist = Math.hypot(dx, dy);

      this.draggingPointerId = null;
      this.dragRatio = 0;
      this.element.classList.remove(
        'is-dragging',
        'is-ready',
        'is-tension-low',
        'is-tension-mid',
        'is-tension-high',
      );
      this.dragoRig.style.transform = '';
      this.dragoAura.style.transform = '';
      this.arrowSvg.innerHTML = '';
      this.hintEl.textContent = '▼ 下に引っ張って離す（または下のボタン）';
      this.tensionFill.style.width = '0%';
      try {
        this.element.releasePointerCapture(event.pointerId);
      } catch {
        // 無視
      }

      if (!cancelled && dist >= TRIGGER_DISTANCE && !this.playing) {
        this.options.onPullTrigger();
      }
    };

    this.element.addEventListener('pointerup', (event) => releaseDrag(event, false));
    this.element.addEventListener('pointercancel', (event) => releaseDrag(event, true));
  }

  private updateDragVisual(rawDx: number, rawDy: number): void {
    const rawDist = Math.hypot(rawDx, rawDy);
    const clampedDist = Math.min(MAX_DRAG, rawDist);
    const scale = rawDist > 0 ? clampedDist / rawDist : 0;
    const dx = rawDx * scale;
    const dy = rawDy * scale;
    const ratio = clampedDist / MAX_DRAG;
    this.dragRatio = ratio;

    // 引っ張りの強さに応じたテンション段階
    this.element.classList.remove('is-tension-low', 'is-tension-mid', 'is-tension-high', 'is-ready');
    if (ratio >= 0.72) {
      this.element.classList.add('is-tension-high', 'is-ready');
      this.tensionText.textContent = 'MAX!!';
      this.hintEl.textContent = '🔥 離してガチャを回す！';
    } else if (ratio >= 0.36) {
      this.element.classList.add('is-tension-mid', 'is-ready');
      this.tensionText.textContent = '発射OK';
      this.hintEl.textContent = '✨ 離してガチャを回す！';
    } else {
      this.element.classList.add('is-tension-low');
      this.tensionText.textContent = 'テンション';
      this.hintEl.textContent = 'もう少し引っ張ろう…';
    }
    this.tensionFill.style.width = `${Math.round(ratio * 100)}%`;
    gachaAudio.playPullTension(ratio);

    // ガチャリドラを引っ張り方向へ追従・収縮・わずかな傾き
    const moveX = dx * 0.38;
    const moveY = dy * 0.38;
    const tilt = Math.max(-18, Math.min(18, -dx * 0.12));
    const stretch = 1 - ratio * 0.14;
    this.dragoRig.style.transform = `translate(${moveX.toFixed(1)}px, ${moveY.toFixed(1)}px) rotate(${tilt.toFixed(1)}deg) scale(${stretch.toFixed(3)})`;
    this.dragoAura.style.transform = `scale(${(1 + ratio * 0.45).toFixed(3)})`;

    // 逆向きの発射ガイド矢印を描画
    this.renderArrow(dx, dy, clampedDist, ratio);
  }

  private renderArrow(dx: number, dy: number, dist: number, ratio: number): void {
    if (dist < 10) {
      this.arrowSvg.innerHTML = '';
      return;
    }
    const cx = this.width / 2;
    const cy = this.height / 2;
    const nx = -dx / dist;
    const ny = -dy / dist;
    const len = 46 + ratio * 108;
    const tx = cx + nx * len;
    const ty = cy + ny * len;
    const angle = (Math.atan2(ny, nx) * 180) / Math.PI;
    const strokeColor = ratio >= 0.72 ? '#ff6b77' : ratio >= 0.36 ? '#ffe885' : '#38d6ff';
    const widthPx = 10 + ratio * 8;

    this.arrowSvg.setAttribute('viewBox', `0 0 ${this.width} ${this.height}`);
    this.arrowSvg.innerHTML = `
      <defs>
        <linearGradient id="pullArrowGrad" x1="${cx}" y1="${cy}" x2="${tx}" y2="${ty}" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stop-color="rgba(255,255,255,0.12)" />
          <stop offset="65%" stop-color="${escapeHtml(strokeColor)}" stop-opacity="0.82" />
          <stop offset="100%" stop-color="#ffffff" stop-opacity="0.96" />
        </linearGradient>
      </defs>
      <line x1="${cx}" y1="${cy}" x2="${tx}" y2="${ty}" stroke="url(#pullArrowGrad)" stroke-width="${widthPx}" stroke-linecap="round" />
      <g transform="translate(${tx.toFixed(1)}, ${ty.toFixed(1)}) rotate(${angle.toFixed(1)})">
        <polygon points="18,0 -8,-14 -3,0 -8,14" fill="${escapeHtml(strokeColor)}" stroke="#fff" stroke-width="1.5" />
      </g>
    `;
  }

  private initCanvas(): void {
    const syncSize = () => {
      const rect = this.element.getBoundingClientRect();
      this.width = Math.max(200, Math.round(rect.width || 600));
      this.height = Math.max(200, Math.round(rect.height || 380));
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      this.canvas.width = Math.round(this.width * dpr);
      this.canvas.height = Math.round(this.height * dpr);
      if (this.ctx) this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    syncSize();
    this.resizeObserver = new ResizeObserver(syncSize);
    this.resizeObserver.observe(this.element);

    // 常時舞う金粉・桜光のアンビエント粒子を初期化
    this.particles = Array.from({ length: AMBIENT_COUNT }, () => this.createAmbientParticle(true));
    this.lastFrameTime = performance.now();

    const tick = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.008, (now - this.lastFrameTime) / 1000));
      this.lastFrameTime = now;
      this.renderParticles(dt);
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  private createAmbientParticle(randomY: boolean): Particle {
    const colors = ['#ffe885', '#f5c542', '#ff9aa3', '#b0f1ff'];
    const color = colors[Math.floor(Math.random() * colors.length)] ?? '#ffe885';
    return {
      x: Math.random() * this.width,
      y: randomY ? Math.random() * this.height : this.height + 10,
      vx: (Math.random() - 0.5) * 18,
      vy: -(12 + Math.random() * 24),
      size: 1.4 + Math.random() * 2.6,
      alpha: 0.3 + Math.random() * 0.55,
      life: 0,
      maxLife: 1,
      color,
      kind: 'ambient',
    };
  }

  private spawnBurst(count: number, colors: readonly string[]): void {
    const cx = this.width / 2;
    const cy = this.height / 2;
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 70 + Math.random() * 220;
      const color = colors[i % colors.length] ?? '#ffe885';
      this.particles.push({
        x: cx,
        y: cy,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        size: 2.2 + Math.random() * 3.8,
        alpha: 1,
        life: 0,
        maxLife: 0.55 + Math.random() * 0.45,
        color,
        kind: 'burst',
      });
    }
    // 粒子数を上限内に保ち60fpsを維持
    if (this.particles.length > 96) {
      this.particles = this.particles.slice(this.particles.length - 96);
    }
  }

  private renderParticles(dt: number): void {
    const ctx = this.ctx;
    if (!ctx) return;
    ctx.clearRect(0, 0, this.width, this.height);

    const cx = this.width / 2;
    const cy = this.height / 2;
    const next: Particle[] = [];

    for (const p of this.particles) {
      if (p.kind === 'ambient') {
        if (this.dragRatio > 0.05) {
          // ドラッグ中は光が中心に集束
          const dx = cx - p.x;
          const dy = cy - p.y;
          p.x += dx * dt * (1.2 + this.dragRatio * 2.5);
          p.y += dy * dt * (1.2 + this.dragRatio * 2.5);
          if (Math.hypot(dx, dy) < 12) {
            next.push(this.createAmbientParticle(false));
            continue;
          }
        } else {
          p.x += p.vx * dt;
          p.y += p.vy * dt;
        }

        if (p.y < -12 || p.x < -12 || p.x > this.width + 12) {
          next.push(this.createAmbientParticle(false));
          continue;
        }

        ctx.globalAlpha = p.alpha;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
        next.push(p);
      } else {
        p.life += dt;
        if (p.life >= p.maxLife) continue;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vx *= 0.96;
        p.vy *= 0.96;
        const remain = 1 - p.life / p.maxLife;
        ctx.globalAlpha = remain;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * (0.4 + remain * 0.6), 0, Math.PI * 2);
        ctx.fill();
        next.push(p);
      }
    }

    ctx.globalAlpha = 1;
    this.particles = next;
  }
}
