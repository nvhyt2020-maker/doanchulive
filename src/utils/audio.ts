import { isSafeMediaUrl } from './normalize';

/**
 * Unified audio engine supporting custom MP3 URLs with built-in Web Audio API
 * synthesized fallbacks for background ambience, correct chime, and wrong buzzer.
 */
class GameAudioEngine {
  private ctx: AudioContext | null = null;
  private bgAudio: HTMLAudioElement | null = null;
  private bgLoopTimer: number | null = null;
  private sfxAudio: HTMLAudioElement | null = null;
  private muted = false;
  private volume = 0.45;
  private bgPlaying = false;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.bgAudio) {
      this.bgAudio.muted = muted;
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setVolume(vol: number): void {
    this.volume = Math.max(0, Math.min(1, vol));
    if (this.bgAudio) {
      this.bgAudio.volume = this.volume * 0.65;
    }
  }

  public startBackground(customUrl?: string): void {
    this.stopBackground();
    this.bgPlaying = true;

    const trimmed = customUrl?.trim() || '';
    if (trimmed && isSafeMediaUrl(trimmed)) {
      const audio = new Audio(trimmed);
      audio.loop = true;
      audio.volume = this.volume * 0.65;
      audio.muted = this.muted;
      this.bgAudio = audio;
      audio.play().catch(() => {
        if (this.bgPlaying) {
          this.stopBackgroundAudioTag();
          this.startSynthesizedBackground();
        }
      });
      return;
    }

    this.startSynthesizedBackground();
  }

  private stopBackgroundAudioTag(): void {
    if (this.bgAudio) {
      this.bgAudio.pause();
      this.bgAudio.currentTime = 0;
      this.bgAudio = null;
    }
  }

  private startSynthesizedBackground(): void {
    const pattern = [261.63, 329.63, 392.0, 493.88, 392.0, 329.63, 293.66, 392.0];
    let step = 0;

    const tick = () => {
      if (!this.bgPlaying) return;
      if (!this.muted) {
        const ctx = this.ensureContext();
        if (ctx) {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'sine';
          const freq = pattern[step % pattern.length];
          osc.frequency.setValueAtTime(freq, ctx.currentTime);

          const peak = Math.max(0.015, this.volume * 0.08);
          gain.gain.setValueAtTime(0.0001, ctx.currentTime);
          gain.gain.exponentialRampToValueAtTime(peak, ctx.currentTime + 0.08);
          gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.72);

          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start();
          osc.stop(ctx.currentTime + 0.75);
        }
      }
      step += 1;
    };

    tick();
    this.bgLoopTimer = window.setInterval(tick, 800);
  }

  public stopBackground(): void {
    this.bgPlaying = false;
    this.stopBackgroundAudioTag();
    if (this.bgLoopTimer !== null) {
      window.clearInterval(this.bgLoopTimer);
      this.bgLoopTimer = null;
    }
  }

  public stopPreview(): void {
    this.stopBackground();
    if (this.sfxAudio) {
      this.sfxAudio.pause();
      this.sfxAudio.currentTime = 0;
      this.sfxAudio = null;
    }
  }

  public playCorrect(customUrl?: string): void {
    if (this.muted) return;
    const trimmed = customUrl?.trim() || '';
    if (trimmed && isSafeMediaUrl(trimmed)) {
      this.playCustomSfx(trimmed, () => this.playSynthCorrect());
      return;
    }
    this.playSynthCorrect();
  }

  public playWrong(customUrl?: string): void {
    if (this.muted) return;
    const trimmed = customUrl?.trim() || '';
    if (trimmed && isSafeMediaUrl(trimmed)) {
      this.playCustomSfx(trimmed, () => this.playSynthWrong());
      return;
    }
    this.playSynthWrong();
  }

  public playTick(): void {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(880, ctx.currentTime);
    gain.gain.setValueAtTime(0.04 * this.volume, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.08);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.09);
  }

  private playCustomSfx(url: string, fallback: () => void): void {
    if (this.sfxAudio) {
      this.sfxAudio.pause();
    }
    const audio = new Audio(url);
    audio.volume = Math.min(1, this.volume + 0.2);
    this.sfxAudio = audio;
    audio.play().catch(fallback);
  }

  private playSynthCorrect(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      const start = ctx.currentTime + i * 0.085;
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(
        Math.max(0.04, this.volume * 0.22),
        start + 0.02
      );
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.42);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.45);
    });
  }

  private playSynthWrong(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const notes = [293.66, 233.08];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      const start = ctx.currentTime + i * 0.16;
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(
        Math.max(0.03, this.volume * 0.12),
        start + 0.02
      );
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.34);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.36);
    });
  }
}

export const gameAudio = new GameAudioEngine();
