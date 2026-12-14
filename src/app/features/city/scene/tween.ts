/** Small, dependency-free animation runner, driven by the render loop's clock. */

export type Easing = (t: number) => number;

export const ease = {
  linear: (t: number) => t,
  outCubic: (t: number) => 1 - (1 - t) ** 3,
  inCubic: (t: number) => t ** 3,
  inOutCubic: (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2),
  outBack: (t: number) => {
    const c1 = 1.70158;
    const c3 = c1 + 1;
    return 1 + c3 * (t - 1) ** 3 + c1 * (t - 1) ** 2;
  },
  outElastic: (t: number) =>
    t === 0 || t === 1 ? t : 2 ** (-10 * t) * Math.sin(((t * 10 - 0.75) * (2 * Math.PI)) / 3) + 1,
  outQuart: (t: number) => 1 - (1 - t) ** 4,
} satisfies Record<string, Easing>;

interface Job {
  start: number;
  duration: number;
  easing: Easing;
  step: (k: number, raw: number) => void;
  resolve: () => void;
  cancelled: boolean;
}

export interface TweenOptions {
  duration: number;
  delay?: number;
  easing?: Easing;
}

export class Tweens {
  private jobs: Job[] = [];
  private now = 0;
  /** 0 when the user prefers reduced motion: every tween jumps to its end. */
  constructor(private readonly speed: () => number = () => 1) {}

  /** Runs `step(k)` with k going 0 → 1. Resolves when done (or cancelled). */
  run(
    options: TweenOptions,
    step: (k: number, raw: number) => void,
  ): { done: Promise<void>; cancel(): void } {
    let job!: Job;
    const done = new Promise<void>((resolve) => {
      const instant = this.speed() === 0 || options.duration <= 0;
      job = {
        start: this.now + (instant ? 0 : (options.delay ?? 0)),
        duration: instant ? 0 : options.duration,
        easing: options.easing ?? ease.outCubic,
        step,
        resolve,
        cancelled: false,
      };
    });
    this.jobs.push(job);
    return {
      done,
      cancel: () => {
        job.cancelled = true;
        job.resolve();
      },
    };
  }

  /** Waits `seconds` of scene time. */
  wait(seconds: number): Promise<void> {
    return this.run({ duration: 0, delay: seconds }, () => undefined).done;
  }

  update(now: number): void {
    this.now = now;
    const active: Job[] = [];
    for (const job of this.jobs) {
      if (job.cancelled) continue;
      if (now < job.start) {
        active.push(job);
        continue;
      }
      const raw = job.duration === 0 ? 1 : Math.min(1, (now - job.start) / job.duration);
      job.step(job.easing(raw), raw);
      if (raw >= 1) job.resolve();
      else active.push(job);
    }
    this.jobs = active;
  }

  clear(): void {
    for (const job of this.jobs) job.resolve();
    this.jobs = [];
  }
}
