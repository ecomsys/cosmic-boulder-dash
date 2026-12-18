// The single music player for the whole application.
// Playback order uses a shuffled "bag": every track is played exactly once
// per cycle, then the whole playlist is reshuffled for the next cycle.

import { loadCdnTracks } from './cdnTracks';

const FALLBACK_VOLUME = 0.25;

function clampVolume(value: number, fallback: number): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(1, Math.max(0, n));
}

export function shuffleIndices(length: number, random: () => number = Math.random): number[] {
  const indices = Array.from({ length }, (_, index) => index);
  for (let i = indices.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [indices[i], indices[j]] = [indices[j], indices[i]];
  }
  return indices;
}

export class MusicPlayer {
  random: () => number;
  private _loadTracks: () => Promise<string[]>;
  audio: HTMLAudioElement | null = null;
  tracks: string[] = [];
  queue: number[] = [];
  trackIndex = -1;
  lastPlayedIndex = -1;
  cycle = 0;
  enabled = false;
  volume = FALLBACK_VOLUME;
  ready = false;
  gestureBound = false;
  failures = 0;
  suspended = false;
  awaitingPlay = false;
  playing = false;
  onChange: ((...args: unknown[]) => void) | null = null;

  constructor({ random = Math.random, loadTracks = loadCdnTracks }: { random?: () => number; loadTracks?: () => Promise<string[]> } = {}) {
    this.random = random;
    this._loadTracks = loadTracks;
  }

  async init({ enabled = false, volume = FALLBACK_VOLUME }: { enabled?: boolean; volume?: number } = {}): Promise<number> {
    this.enabled = Boolean(enabled);
    this.volume = clampVolume(volume, FALLBACK_VOLUME);
    await this.loadPlaylist();
    this.ready = true;
    if (this.enabled && this.tracks.length) this.tryPlay();
    this.bindGesture();
    return this.tracks.length;
  }

  async loadPlaylist(): Promise<number> {
    this.tracks = await this._loadTracks();
    this.queue = [];
    this.failures = 0;
    this.suspended = false;
    return this.tracks.length;
  }

  ensureAudio(): HTMLAudioElement {
    if (this.audio) return this.audio;
    const audio = new Audio();
    audio.preload = 'metadata';
    audio.volume = this.volume;
    audio.addEventListener('ended', () => {
      this.awaitingPlay = false;
      this.playing = false;
      if (this.enabled) this.next();
    });
    audio.addEventListener('playing', () => {
      this.awaitingPlay = false;
      this.playing = true;
      this.failures = 0;
    });
    audio.addEventListener('error', () => this.handleTrackError());
    this.audio = audio;
    return audio;
  }

  handleTrackError(): void {
    if (!this.enabled || this.suspended) return;
    if (!this.awaitingPlay && !this.playing) return;
    this.awaitingPlay = false;
    this.playing = false;
    this.failures += 1;
    if (!this.tracks.length || this.failures >= this.tracks.length) {
      this.suspended = true;
      if (this.audio) {
        try {
          this.audio.pause();
        } catch {
          // ignore
        }
      }
      return;
    }
    this.next();
  }

  bindGesture(): void {
    if (this.gestureBound) return;
    this.gestureBound = true;
    const handler = () => {
      this.gestureBound = false;
      if (this.enabled) this.tryPlay();
      document.removeEventListener('pointerdown', handler, true);
      document.removeEventListener('keydown', handler, true);
    };
    document.addEventListener('pointerdown', handler, true);
    document.addEventListener('keydown', handler, true);
  }

  tryPlay(): void {
    if (!this.enabled || this.suspended || !this.tracks.length) return;
    const audio = this.ensureAudio();
    if (!audio.src) {
      const index = this.pickTrack();
      if (index >= 0) this.playIndex(index);
      return;
    }
    const promise = audio.play();
    if (promise && typeof promise.catch === 'function') {
      promise.catch(() => {
        this.bindGesture();
      });
    }
  }

  beginCycle(): number[] {
    const order = shuffleIndices(this.tracks.length, this.random);
    if (order.length > 1 && order[0] === this.trackIndex) {
      const swapAt = 1 + Math.floor(this.random() * (order.length - 1));
      [order[0], order[swapAt]] = [order[swapAt], order[0]];
    }
    this.queue = order;
    this.cycle += 1;
    return order;
  }

  pickTrack(): number {
    if (!this.tracks.length) return -1;
    if (!this.queue.length) this.beginCycle();
    const index = this.queue.shift() as number;
    this.trackIndex = index;
    return index;
  }

  playIndex(index: number): boolean {
    if (!this.tracks[index]) return false;
    this.trackIndex = index;
    this.lastPlayedIndex = index;
    this.awaitingPlay = true;
    this.playing = false;
    const audio = this.ensureAudio();
    audio.src = this.tracks[index];
    audio.volume = this.volume;
    const promise = audio.play();
    if (promise && typeof promise.catch === 'function') {
      promise.catch(() => this.bindGesture());
    }
    return true;
  }

  next(): number {
    if (!this.enabled || this.suspended || !this.tracks.length) return -1;
    const index = this.pickTrack();
    if (index < 0) return -1;
    this.playIndex(index);
    return index;
  }

  start(): void {
    this.enabled = true;
    this.suspended = false;
    this.failures = 0;
    if (!this.ready) return;
    if (!this.tracks.length) {
      this.loadPlaylist().then(() => this.tryPlay()).catch(() => {});
      return;
    }
    this.tryPlay();
  }

  stop(): void {
    this.enabled = false;
    this.awaitingPlay = false;
    this.playing = false;
    if (!this.audio) return;
    this.audio.pause();
    try {
      this.audio.currentTime = 0;
    } catch {
      // Some browsers refuse currentTime before metadata; pause is enough.
    }
  }

  setEnabled(enabled: boolean): void {
    if (enabled) this.start();
    else this.stop();
  }

  setVolume(volume: number): void {
    this.volume = clampVolume(volume, 0);
    if (this.audio) this.audio.volume = this.volume;
  }

  destroy(): void {
    this.stop();
    if (this.audio) {
      this.audio.removeAttribute('src');
      try {
        this.audio.load();
      } catch {
        // ignore
      }
      this.audio = null;
    }
  }
}
