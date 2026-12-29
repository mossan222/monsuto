import type { EffectType } from '../state/store';

/**
 * Web Audio API を使った軽量効果音モジュール。
 * 外部音声ファイルに依存せず、ミュート切替および自動再生ポリシー制限に安全に対応する。
 */
export class GachaAudio {
  private ctx: AudioContext | null = null;
  private muted = false;
  private lastTensionStep = -1;

  /** 現在のミュート状態を返す */
  public isMuted(): boolean {
    return this.muted;
  }

  /** ミュート状態を設定する */
  public setMuted(muted: boolean): void {
    this.muted = muted;
  }

  /** ミュート状態を反転し、反転後の状態を返す */
  public toggleMute(): boolean {
    this.muted = !this.muted;
    return this.muted;
  }

  /** 引っ張り操作開始時にテンション音ステップを初期化する */
  public resetTension(): void {
    this.lastTensionStep = -1;
  }

  /** 引っ張り距離(0..1)が段階を超えたタイミングで短い上昇音を鳴らす */
  public playPullTension(ratio: number): void {
    const step = Math.floor(Math.max(0, Math.min(1, ratio)) * 5);
    if (step === this.lastTensionStep || step <= 0) return;
    this.lastTensionStep = step;
    const freq = 280 + step * 75;
    this.tone(freq, freq * 1.15, 0.06, 'triangle', 0.05);
  }

  /** 発射および確定演出の前兆音 */
  public playLaunch(effect: EffectType): void {
    if (effect === 'pickup_confirm') {
      // 天空降臨を思わせる上昇和音
      this.tone(220, 660, 0.42, 'sawtooth', 0.07, 0);
      this.tone(523.25, 1046.5, 0.55, 'triangle', 0.09, 0.14);
      this.tone(659.25, 1318.5, 0.6, 'sine', 0.09, 0.24);
      this.tone(783.99, 1567.98, 0.72, 'sine', 0.08, 0.34);
      return;
    }
    if (effect === 'limited_confirm') {
      // 逆回転・紅金確定の緊張チャイム
      this.tone(660, 240, 0.18, 'sawtooth', 0.07, 0);
      this.tone(440, 880, 0.28, 'triangle', 0.09, 0.18);
      this.tone(659.25, 1318.5, 0.36, 'sine', 0.08, 0.3);
      return;
    }
    // 通常発射
    this.tone(190, 520, 0.22, 'triangle', 0.07, 0);
  }

  /** 卵の出現音（金卵は高めの澄んだ音） */
  public playEggPop(isGold: boolean): void {
    if (isGold) {
      this.tone(784, 1175, 0.11, 'sine', 0.065, 0);
      this.tone(1046, 1568, 0.14, 'triangle', 0.045, 0.03);
    } else {
      this.tone(360, 480, 0.07, 'sine', 0.04, 0);
    }
  }

  /** 初ゲ「止まる」タメ演出の緊張音 */
  public playStopNew(): void {
    this.tone(160, 120, 0.14, 'sawtooth', 0.06, 0);
    this.tone(587.33, 880, 0.26, 'sine', 0.08, 0.08);
    this.tone(1174.66, 1174.66, 0.32, 'triangle', 0.06, 0.14);
  }

  /** ホシ玉発動音（キュピーン時は鋭い虹雷アルペジオ） */
  public playHoshidama(isKyupiin: boolean): void {
    if (isKyupiin) {
      const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5, 1567.98];
      notes.forEach((freq, idx) => {
        this.tone(freq, freq * 1.04, 0.18, idx % 2 === 0 ? 'triangle' : 'sine', 0.08, idx * 0.055);
      });
      this.tone(1760, 880, 0.35, 'sawtooth', 0.045, 0.12);
      return;
    }
    this.tone(392, 784, 0.26, 'triangle', 0.075, 0);
    this.tone(587.33, 1174.66, 0.3, 'sine', 0.075, 0.1);
  }

  /** 結果画面表示時のファンファーレ */
  public playResultFanfare(hasLimited: boolean): void {
    if (hasLimited) {
      this.tone(523.25, 523.25, 0.16, 'triangle', 0.07, 0);
      this.tone(659.25, 659.25, 0.16, 'triangle', 0.07, 0.08);
      this.tone(783.99, 783.99, 0.18, 'triangle', 0.075, 0.16);
      this.tone(1046.5, 1046.5, 0.45, 'sine', 0.085, 0.25);
    } else {
      this.tone(440, 554.37, 0.14, 'sine', 0.05, 0);
      this.tone(554.37, 659.25, 0.22, 'sine', 0.055, 0.09);
    }
  }

  private ensureContext(): AudioContext | null {
    if (this.muted) return null;
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtor) return null;
      try {
        this.ctx = new AudioCtor();
      } catch {
        return null;
      }
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private tone(
    startFreq: number,
    endFreq: number,
    duration: number,
    type: OscillatorType,
    volume: number,
    delay = 0,
  ): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    try {
      const now = ctx.currentTime + delay;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(Math.max(40, startFreq), now);
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + duration);

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(volume, now + Math.min(0.02, duration * 0.25));
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + duration + 0.02);
    } catch {
      // 自動再生制限などで失敗してもUI進行を止めない
    }
  }
}

/** UI全体で共有する効果音インスタンス */
export const gachaAudio = new GachaAudio();
