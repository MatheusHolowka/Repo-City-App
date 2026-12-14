import { DOCUMENT, PLATFORM_ID, Service, inject, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import type { CityTheme } from './data/city.models';
import type { SceneUpdate } from './data/city.store';
import { METEOR_FALL_SECONDS } from './scene/timings';

export type CitySound = 'plot' | 'commit' | 'upgrade' | 'release' | 'pr' | 'demolish';

/** Chords (Hz) of the ambient pad per lighting mood. */
const PADS: Readonly<Record<CityTheme, readonly number[]>> = {
  day: [261.63, 329.63, 392.0], // C major
  sunset: [220.0, 293.66, 329.63], // A sus4
  night: [196.0, 233.08, 293.66], // G minor
};

/**
 * Procedural city sound with Web Audio only (no files): a soft ambient pad and
 * wind, plus short cues for live events. Muted by default; the AudioContext is
 * created on the user's first unmute (a gesture), in the browser only.
 */
@Service()
export class CityAudioService {
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly document = inject(DOCUMENT);

  readonly muted = signal(true);

  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private ambience: GainNode | null = null;
  private pad: OscillatorNode[] = [];
  private noise: AudioBuffer | null = null;
  private crickets: ReturnType<typeof setInterval> | null = null;
  private theme: CityTheme = 'day';

  toggle(): void {
    if (this.muted()) this.unmute();
    else this.mute();
  }

  setTheme(theme: CityTheme): void {
    this.theme = theme;
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    PADS[theme].forEach((freq, i) => this.pad[i]?.frequency.setTargetAtTime(freq, now, 1.2));
    this.scheduleCrickets();
  }

  /** Plays the cue that matches a live change of the city. */
  onUpdate(update: SceneUpdate): void {
    switch (update.kind) {
      case 'plot':
        if (update.reason === 'created') this.play('plot');
        return;
      case 'removed':
        return this.play('demolish');
      case 'ruin':
      case 'snapshot':
        return;
      case 'activity': {
        const map = {
          commit_burst: 'commit',
          tier_upgraded: 'upgrade',
          release_published: 'release',
          pr_activity: 'pr',
          plot_created: null,
        } as const;
        const sound = map[update.event.type];
        if (sound) this.play(sound);
        return;
      }
    }
  }

  play(sound: CitySound): void {
    if (this.muted() || !this.ctx || !this.master) return;
    const t = this.ctx.currentTime + 0.02;
    switch (sound) {
      case 'plot':
        [523.25, 659.25, 783.99, 1046.5].forEach((f, i) =>
          this.tone(f, t + i * 0.11, 0.9, 'sine', 0.16),
        );
        return;
      case 'commit':
        for (let i = 0; i < 3; i++)
          this.knock(t + i * 0.16 + Math.random() * 0.03, 1800 + Math.random() * 600);
        return;
      case 'upgrade':
        [392, 523.25, 659.25, 783.99, 1046.5].forEach((f, i) =>
          this.tone(f, t + i * 0.09, 1.4, 'triangle', 0.13),
        );
        this.tone(1568, t + 0.5, 1.8, 'sine', 0.06);
        return;
      case 'release':
        // A bell: a fundamental plus inharmonic partials.
        for (const [ratio, gain] of [
          [1, 0.18],
          [2.76, 0.08],
          [5.4, 0.04],
        ] as const) {
          this.tone(880 * ratio, t, 2.2, 'sine', gain);
        }
        return;
      case 'pr':
        this.tone(440, t, 0.25, 'square', 0.04);
        this.tone(587.33, t + 0.14, 0.3, 'square', 0.04);
        return;
      case 'demolish': {
        // The meteor: a falling whoosh, then the impact as it hits (in step with the scene).
        this.whoosh(t, METEOR_FALL_SECONDS);
        const hit = t + METEOR_FALL_SECONDS;
        this.knock(hit, 110, 0.9, 0.55);
        this.knock(hit + 0.08, 60, 1.6, 0.5);
        this.knock(hit + 0.2, 45, 2.2, 0.35);
        return;
      }
    }
  }

  dispose(): void {
    this.mute();
    void this.ctx?.close();
    this.ctx = null;
    this.master = null;
    this.pad = [];
  }

  private unmute(): void {
    if (!this.browser) return;
    const view = this.document.defaultView as
      (typeof globalThis & { webkitAudioContext?: typeof AudioContext }) | null;
    const Ctor = view?.AudioContext ?? view?.webkitAudioContext;
    if (!Ctor) return;
    this.ctx ??= this.createGraph(new Ctor());
    void this.ctx.resume();
    this.muted.set(false);
    const now = this.ctx.currentTime;
    this.master!.gain.cancelScheduledValues(now);
    this.master!.gain.setTargetAtTime(0.9, now, 0.3);
    this.scheduleCrickets();
  }

  private mute(): void {
    this.muted.set(true);
    if (this.crickets) clearInterval(this.crickets);
    this.crickets = null;
    if (!this.ctx || !this.master) return;
    const now = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(0, now, 0.15);
    const ctx = this.ctx;
    setTimeout(() => {
      if (this.muted() && ctx.state === 'running') void ctx.suspend();
    }, 800);
  }

  private createGraph(ctx: AudioContext): AudioContext {
    const compressor = ctx.createDynamicsCompressor();
    compressor.connect(ctx.destination);
    this.master = ctx.createGain();
    this.master.gain.value = 0;
    this.master.connect(compressor);

    // White noise buffer, reused by wind and percussive cues.
    const length = ctx.sampleRate * 2;
    this.noise = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;

    this.ambience = ctx.createGain();
    this.ambience.gain.value = 0.5;
    this.ambience.connect(this.master);

    // Wind: looping noise through a slowly swept low-pass filter.
    const wind = ctx.createBufferSource();
    wind.buffer = this.noise;
    wind.loop = true;
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'lowpass';
    windFilter.frequency.value = 420;
    const windLfo = ctx.createOscillator();
    windLfo.frequency.value = 0.07;
    const windDepth = ctx.createGain();
    windDepth.gain.value = 260;
    windLfo.connect(windDepth).connect(windFilter.frequency);
    const windGain = ctx.createGain();
    windGain.gain.value = 0.05;
    wind.connect(windFilter).connect(windGain).connect(this.ambience);
    wind.start();
    windLfo.start();

    // Pad: three soft sines, gently breathing.
    const padGain = ctx.createGain();
    padGain.gain.value = 0.018;
    const breath = ctx.createOscillator();
    breath.frequency.value = 0.11;
    const breathDepth = ctx.createGain();
    breathDepth.gain.value = 0.008;
    breath.connect(breathDepth).connect(padGain.gain);
    breath.start();
    padGain.connect(this.ambience);
    this.pad = PADS[this.theme].map((freq, i) => {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = freq;
      osc.detune.value = (i - 1) * 4;
      osc.connect(padGain);
      osc.start();
      return osc;
    });
    return ctx;
  }

  /** Night crickets: short high chirps now and then. */
  private scheduleCrickets(): void {
    if (this.crickets) clearInterval(this.crickets);
    this.crickets = null;
    if (this.muted() || this.theme !== 'night') return;
    this.crickets = setInterval(() => {
      if (!this.ctx || Math.random() < 0.4) return;
      const t = this.ctx.currentTime;
      for (let i = 0; i < 3; i++)
        this.tone(4200 + Math.random() * 300, t + i * 0.06, 0.04, 'sine', 0.012, this.ambience);
    }, 900);
  }

  private tone(
    freq: number,
    at: number,
    duration: number,
    type: OscillatorType,
    gain: number,
    destination: AudioNode | null = this.master,
  ): void {
    if (!this.ctx || !destination) return;
    const osc = this.ctx.createOscillator();
    osc.type = type;
    osc.frequency.value = freq;
    const env = this.ctx.createGain();
    env.gain.setValueAtTime(0, at);
    env.gain.linearRampToValueAtTime(gain, at + 0.012);
    env.gain.exponentialRampToValueAtTime(0.0001, at + duration);
    osc.connect(env).connect(destination);
    osc.start(at);
    osc.stop(at + duration + 0.05);
  }

  /** A filtered noise hit: hammer taps (high) or a thud (low). */
  /** Noise through a band-pass sweeping down: something falling fast. */
  private whoosh(at: number, duration: number): void {
    if (!this.ctx || !this.master || !this.noise) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = 1.2;
    filter.frequency.setValueAtTime(3200, at);
    filter.frequency.exponentialRampToValueAtTime(260, at + duration);
    const env = this.ctx.createGain();
    env.gain.setValueAtTime(0.0001, at);
    env.gain.exponentialRampToValueAtTime(0.22, at + duration * 0.9);
    env.gain.exponentialRampToValueAtTime(0.0001, at + duration + 0.08);
    src.connect(filter).connect(env).connect(this.master);
    src.start(at, Math.random());
    src.stop(at + duration + 0.1);
  }

  private knock(at: number, freq: number, duration = 0.09, gain = 0.25): void {
    if (!this.ctx || !this.master || !this.noise) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    const filter = this.ctx.createBiquadFilter();
    filter.type = freq < 300 ? 'lowpass' : 'bandpass';
    filter.frequency.value = freq;
    filter.Q.value = 2.5;
    const env = this.ctx.createGain();
    env.gain.setValueAtTime(gain, at);
    env.gain.exponentialRampToValueAtTime(0.0001, at + duration);
    src.connect(filter).connect(env).connect(this.master);
    src.start(at, Math.random());
    src.stop(at + duration + 0.05);
  }
}
