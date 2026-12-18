// Cosmic Boulder Dash — application shell: screens, HUD, modals, input,
// save/restore, fullscreen, localization, fixed-step game loop.

import { Renderer, drawCaveThumb, type QualityLevel } from './render/renderer';
import { buildSprites } from './render/sprites';
import { sfx } from './audio/sfx';
import { Input, isReservedKey, keyLabel, type DirName } from './input';
import {
  loadSave,
  writeSave,
  defaultProgress,
  DEFAULT_KEYS,
  cloneKeys,
  type SaveData,
  type Lang,
  type DifficultyProgress,
  type Quality,
  type Bindings,
} from './save';
import {
  LEVELS,
} from './data/caves';
import {
  INTERMISSIONS,
} from './data/intermissions';
import {
  tickMsForDifficulty,
  DIFFICULTY_COUNT,
  START_LIVES,
  createSim,
  stepSim,
  serializeSim,
  deserializeSim,
  drainEvents,
  difficultyInfo,
  type GameState,
  type LevelDef,
} from './game/simulation';
import {
  formatNumber,
  formatTime,
  t,
  esc,
  levelName,
  difficultyName,
  getLocale,
  setLocale,
  onLocaleChange,
  applyDocumentLocale,
  bindUniverseLink,
  detectBrowserLang,
  UNIVERSE_BASE,
} from './i18n';
import { bindInstallPrompt, onInstallAvailability, requestInstall, installStatus, isStandalone } from './pwa/install';
import { MusicPlayer } from './audio/music';

type Screen = 'boot' | 'menu' | 'caves' | 'game';

type Modal =
  | { type: 'firstRun' }
  | { type: 'loader' }
  | { type: 'confirm'; title: string; text: string; confirmLabel?: string; cancelLabel?: string; okAction: string; okData?: string; danger?: boolean }
  | { type: 'attempt'; caveIndex: number }
  | { type: 'settings' }
  | { type: 'about' }
  | { type: 'pause' }
  | { type: 'installHelp'; kind: 'ios' | 'browser' }
  | { type: 'reset' }
  | { type: 'win'; score: number; bonus: number; caveIndex: number; nextLetter: string | null }
  | { type: 'lifeLost'; reason: string; lives: number }
  | { type: 'gameover' }
  | { type: 'campaign' }
  | null;

const SVG_PAUSE = `<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><rect x="6" y="4" width="4.5" height="16" rx="1.2" fill="currentColor"/><rect x="13.5" y="4" width="4.5" height="16" rx="1.2" fill="currentColor"/></svg>`;
const SVG_FS_ENTER = `<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 4H4v5"/><path d="M15 4h5v5"/><path d="M9 20H4v-5"/><path d="M15 20h5v-5"/></svg>`;
const SVG_FS_EXIT = `<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9h5V4"/><path d="M20 9h-5V4"/><path d="M4 15h5v5"/><path d="M20 15h-5v5"/></svg>`;
const SVG_MUSIC_ON = `<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18V5l10-2v13"/><circle cx="6" cy="18" r="3" fill="currentColor" stroke="none"/><circle cx="16" cy="16" r="3" fill="currentColor" stroke="none"/></svg>`;
const SVG_MUSIC_OFF = `<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18V5l10-2v13"/><circle cx="6" cy="18" r="3" fill="currentColor" stroke="none"/><circle cx="16" cy="16" r="3" fill="currentColor" stroke="none"/><line x1="4" y1="4" x2="20" y2="20" stroke="var(--danger)" stroke-width="2.4"/></svg>`;
const SVG_HEART = `<svg viewBox="0 0 24 24" width="32" height="32" aria-hidden="true"><path d="M12 21s-7.5-4.6-9.6-9.3C.9 8.2 3 4.5 6.6 4.5c2 0 3.6 1.1 4.4 2.7.8-1.6 2.4-2.7 4.4-2.7 3.6 0 5.7 3.7 4.2 7.2C19.5 16.4 12 21 12 21z" fill="#ff6b7a"/></svg>`;
const SVG_LOCK = `<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M7 10V8a5 5 0 0 1 10 0v2" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><rect x="4.5" y="10" width="15" height="10.5" rx="2.2" fill="currentColor"/></svg>`;
const SVG_CHECK = `<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M4.5 12.5l5 5 10-11"/></svg>`;
const SVG_UNIVERSE_ARROW = `<svg class="universe-arrow" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><defs><linearGradient id="universe-arrow-grad" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#5cf2cf" /><stop offset="1" stop-color="#39d7ff" /></linearGradient></defs><path d="M11 4 L3.5 12 L11 20 V15.2 H20.5 V8.8 H11 Z" fill="url(#universe-arrow-grad)" stroke="rgba(234,248,255,0.85)" stroke-width="1" stroke-linejoin="round" /></svg>`;

const LOADER_TASKS: Array<{ label: string; run: () => void }> = [];

export class App {
  private renderer: Renderer;
  private input: Input;
  private save: SaveData;
  private lang: Lang;
  private screen: Screen = 'boot';
  private modal: Modal = null;

  private selectedCave = 0;
  private sim: GameState | null = null;
  private caveIndex = 0;
  private paused = false;
  private accumulator = 0;
  private lastFrame = 0;
  private worldTime = 0;
  private uiTime = 0;
  private moving = false;
  private winHandled = false;
  private lifeHandled = false;
  private winTimer = 0;
  private deadTimer = 0;
  private saveTickCounter = 0;

  private intermissionActive = false;
  private countdown: number | null = null;
  private countdownGoPlayed = false;
  private intermissionId: string | null = null;
  private intermissionIndex = -1;
  private intermissionNextCave = 0;
  private pendingIntermission = false;
  private pendingIntermissionIndex = -1;

  private keyCapture: DirName | null = null;
  private settingsMsg = '';
  private settingsReturn: 'pause' | null = null;

  private loaderStep = 0;
  private loaderError: string | null = null;
  private loaderStartTime = 0;

  private narrow = false;
  private toastTimer = 0;
  private noticeTimer = 0;
  private noticeActive = false;
  private lastHudKey = '';
  private audioUnlocked = false;
  private storageWarned = false;
  private keys: Bindings;
  private music: MusicPlayer;

  constructor() {
    const canvas = document.getElementById('stage') as HTMLCanvasElement;
    this.renderer = new Renderer(canvas);
    const fallbackLang = detectBrowserLang(navigator.language, navigator.languages);
    const loaded = loadSave(undefined, fallbackLang);
    this.save = loaded.save;
    // Shared Cosmic routing (path > shared key > legacy save > browser > EN)
    // is resolved by src/i18n; keep the save's settings.lang in sync.
    this.lang = getLocale();
    this.save.settings.lang = this.lang;
    this.keys = this.save.settings.keys;
    this.music = new MusicPlayer({ random: Math.random });
    this.input = new Input(this.keys);
    this.input.setEnabled(false);
    this.renderer.setHudHeight(56);
    this.applyLanguageToDocument();
    this.applySettingsToSystems();
    // Defer music initialisation so the first page load and PWA offline checks
    // are not held up by the CDN playlist/track requests.
    window.setTimeout(() => {
      void this.music.init({ enabled: this.save.settings.music, volume: this.save.settings.musicVolume });
    }, 1500);
    document.documentElement.lang = this.lang;
    onLocaleChange((lang) => this.handleLocaleChange(lang));
    this.bindPwa();

    if (loaded.source === 'corrupted') {
      // corrupted data was replaced with a clean save; keep the user informed
      setTimeout(() => this.toast(t(this.lang, 'toast.saveCorrupted')), 400);
    } else if (loaded.source === 'migrated') {
      setTimeout(() => this.toast(t(this.lang, 'toast.migrated')), 400);
    }
    writeSave(this.save, this.storage());

    this.bindGlobalEvents();
    this.startLoaderTasks();

    // The fullscreen information modal is shown on every launch.
    // After OK the normal loader runs and resumes the saved game or menu.
    this.screen = 'boot';
    this.modal = { type: 'firstRun' };
    this.renderUI();
    this.lastFrame = performance.now();
    requestAnimationFrame((n) => this.loop(n));
  }

  // ---------- helpers ----------

  private tr(key: string, vars?: Record<string, string | number>): string {
    return t(this.lang, key, vars);
  }

  private storage(): Storage | null {
    try {
      return localStorage;
    } catch {
      return null;
    }
  }

  private persist(): void {
    const ok = writeSave(this.save, this.storage());
    if (!ok && !this.storageWarned) {
      this.storageWarned = true;
      this.toast(this.tr('toast.saveFailed'));
    }
  }

  private prog(difficulty = this.save.selectedDifficulty): DifficultyProgress {
    return this.save.progress[String(difficulty)];
  }

  private level(): LevelDef {
    if (this.intermissionActive && this.intermissionId) {
      const im = INTERMISSIONS.find((i) => i.id === this.intermissionId);
      if (im) return im;
    }
    return LEVELS[Math.max(0, Math.min(LEVELS.length - 1, this.caveIndex))];
  }

  private quality(): QualityLevel {
    const q: Quality = this.save.settings.quality;
    if (q === 'low' || q === 'medium' || q === 'high') return q;
    // Auto: pick a level from real device capabilities
    const cores = navigator.hardwareConcurrency ?? 4;
    const mem = (navigator as unknown as { deviceMemory?: number }).deviceMemory ?? 4;
    if (cores >= 8 && mem >= 8) return 'high';
    if (cores >= 4) return 'medium';
    return 'low';
  }

  toast(text: string): void {
    const el = document.getElementById('toast');
    if (!el) return;
    el.textContent = text;
    el.classList.add('show');
    if (this.toastTimer) window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => el.classList.remove('show'), 2600);
  }

  /** Center-screen game notice (visual only; never pauses or blocks input). */
  private showNotice(text: string): void {
    const el = document.getElementById('game-notice');
    if (!el) return;
    el.textContent = text;
    el.classList.remove('show');
    // restart the transition if a notice is triggered again quickly
    void el.offsetWidth;
    el.classList.add('show');
    this.noticeActive = true;
    if (this.noticeTimer) window.clearTimeout(this.noticeTimer);
    this.noticeTimer = window.setTimeout(() => {
      el.classList.remove('show');
      this.noticeTimer = 0;
      this.noticeActive = false;
    }, 2150);
  }

  private hideNotice(): void {
    const el = document.getElementById('game-notice');
    if (this.noticeTimer) window.clearTimeout(this.noticeTimer);
    this.noticeTimer = 0;
    this.noticeActive = false;
    if (el) {
      el.classList.remove('show');
      el.textContent = '';
    }
  }

  private updateCountdownOverlay(): void {
    const el = document.getElementById('countdown');
    if (!el) return;
    if (this.countdown === null) {
      el.classList.remove('show', 'go');
      el.textContent = '';
      return;
    }
    const r = this.countdown;
    let label = 'GO!';
    if (r > 2) label = '3';
    else if (r > 1) label = '2';
    else if (r > 0) label = '1';
    else label = 'GO!';
    if (el.textContent !== label) {
      el.textContent = label;
      el.classList.remove('show');
      void el.offsetWidth;
      el.classList.add('show');
      el.classList.toggle('go', label === 'GO!');
      if (label === 'GO!' && !this.countdownGoPlayed) {
        this.countdownGoPlayed = true;
        sfx.play('ui');
      }
    } else {
      el.classList.add('show');
    }
  }

  private hideCountdownOverlay(): void {
    const el = document.getElementById('countdown');
    if (!el) return;
    el.classList.remove('show', 'go');
    el.textContent = '';
  }

  private applySettingsToSystems(): void {
    sfx.setEnabled(this.save.settings.sfx);
    sfx.setVolume(this.save.settings.volume / 100);
    this.keys = this.save.settings.keys;
    this.input.setKeys(this.keys);
    this.music.setEnabled(this.save.settings.music);
    this.music.setVolume(this.save.settings.musicVolume);
  }

  private applyLanguageToDocument(): void {
    applyDocumentLocale();
  }

  /** React to a language switch from the menu, settings, URL or Back/Forward. */
  private handleLocaleChange(lang: Lang): void {
    this.lang = lang;
    this.save.settings.lang = lang;
    this.applyLanguageToDocument();
    if (this.screen === 'game') this.renderHudShell();
    else this.renderUI();
    if (this.modal) this.renderUI();
    if (this.noticeActive) {
      const el = document.getElementById('game-notice');
      if (el) el.textContent = this.tr('game.exitUnlocked');
    }
    this.lastHudKey = '';
    this.updateHud();
    this.persist();
  }

  private setLang(lang: Lang): void {
    if (lang === this.lang) return;
    // setLocale persists the shared Cosmic key, updates the URL segment via
    // History API and notifies handleLocaleChange (which re-renders the UI).
    setLocale(lang);
  }

  private bindPwa(): void {
    bindInstallPrompt({ onAvailable: () => this.syncInstallButtons() });
    onInstallAvailability(() => this.syncInstallButtons());
    const sync = (): void => {
      this.syncInstallButtons();
      this.syncUniverseVisibility();
    };
    for (const query of ['(display-mode: standalone)', '(display-mode: minimal-ui)']) {
      const mq = window.matchMedia?.(query);
      if (!mq) continue;
      if (typeof mq.addEventListener === 'function') mq.addEventListener('change', sync);
      else if (typeof mq.addListener === 'function') mq.addListener(sync);
    }
    window.addEventListener('appinstalled', () => {
      this.syncInstallButtons();
      this.syncUniverseVisibility();
    });
    this.syncInstallButtons();
    this.syncUniverseVisibility();
  }

  private syncInstallButtons(): void {
    const st = installStatus();
    const visible = st.available;
    document.querySelectorAll<HTMLElement>('[data-install-app]').forEach((el) => {
      el.hidden = !visible;
    });
    const note = document.getElementById('settings-install-note');
    if (note) {
      if (st.installed || st.standalone) note.textContent = this.tr('install.installed');
      else if (st.ios) note.textContent = this.tr('install.helpText');
      else if (st.promptAvailable) note.textContent = this.tr('install.availableHint');
      else note.textContent = this.tr('install.helpBrowserText');
    }
  }

  private syncUniverseVisibility(): void {
    // An installed PWA already owns the screen: hide the exit to the catalog,
    // same behaviour as Cosmic Chess and Cosmic Draughts.
    document.querySelectorAll<HTMLElement>('.universe-btn').forEach((el) => {
      el.classList.toggle('hidden', isStandalone());
    });
  }

  private unlockAudio(): void {
    if (!this.audioUnlocked) {
      this.audioUnlocked = true;
      sfx.unlock();
    }
    if (this.save.settings.music) this.music.tryPlay();
  }

  // ---------- fullscreen ----------

  private isFullscreen(): boolean {
    return !!document.fullscreenElement;
  }

  private requestFullscreen(): void {
    try {
      const el = document.documentElement;
      if (!el.requestFullscreen || this.isFullscreen()) return;
      const p = el.requestFullscreen();
      if (p && typeof p.catch === 'function') {
        p.catch(() => {
          // fullscreen not mandatory: keep playing in windowed mode
        });
      }
    } catch {
      // ignore: windowed mode is fully supported
    }
  }

  private toggleFullscreen(): void {
    if (this.isFullscreen()) {
      try {
        const p = document.exitFullscreen?.();
        if (p && typeof p.catch === 'function') p.catch(() => undefined);
      } catch {
        // ignore
      }
    } else {
      this.requestFullscreen();
    }
  }

  // ---------- loader ----------

  private startLoaderTasks(): void {
    LOADER_TASKS.length = 0;
    for (const size of [28, 44, 64]) {
      LOADER_TASKS.push({ label: `sprites-${size}`, run: () => void buildSprites(size) });
    }
    for (let i = 0; i < LEVELS.length; i++) {
      LOADER_TASKS.push({
        label: `thumb-${i}`,
        run: () => {
          const c = document.createElement('canvas');
          drawCaveThumb(c, LEVELS[i], 5);
        },
      });
    }
  }

  private runLoader(): void {
    this.screen = 'boot';
    this.modal = { type: 'loader' };
    this.loaderStep = 0;
    this.loaderError = null;
    this.loaderStartTime = performance.now();
    this.renderUI();
    this.loaderTick();
  }

  private loaderTick(): void {
    if (this.screen !== 'boot' || this.modal?.type !== 'loader') return;
    try {
      if (this.loaderStep < LOADER_TASKS.length) {
        LOADER_TASKS[this.loaderStep].run();
        this.loaderStep++;
        const el = document.getElementById('loader-progress');
        if (el) {
          el.textContent = this.tr('loading.progress', { done: this.loaderStep, total: LOADER_TASKS.length });
        }
        const bar = document.getElementById('loader-bar-fill');
        if (bar) bar.style.width = `${Math.round((this.loaderStep / LOADER_TASKS.length) * 100)}%`;
        requestAnimationFrame(() => this.loaderTick());
      } else {
        this.finishLoader();
      }
    } catch (err) {
      this.loaderError = err instanceof Error ? err.message : String(err);
      this.renderUI();
    }
  }

  private finishLoader(): void {
    const elapsed = performance.now() - this.loaderStartTime;
    const minMs = 2500;
    const remaining = Math.max(0, minMs - elapsed);
    if (remaining <= 0) {
      this.afterLoader();
      return;
    }
    window.setTimeout(() => {
      if (this.screen === 'boot' && this.modal?.type === 'loader') this.afterLoader();
    }, remaining);
  }

  private afterLoader(): void {
    // If a cave/intermission was active when the page was reloaded, resume it
    // instead of dropping the player into the main menu.
    if (this.save.resumeGame) {
      const prog = this.prog();
      if (prog.intermission) {
        this.caveIndex = Math.max(0, prog.intermission.nextCave - 1);
        this.startIntermission(prog.intermission.index, false);
        return;
      }
      const idx = prog.attempt ? prog.attempt.caveIndex : prog.currentCave;
      this.startCave(idx, !prog.attempt);
      return;
    }
    this.enterMenu();
  }

  // ---------- screens ----------

  private enterMenu(): void {
    if (this.intermissionActive) {
      this.prog().intermission = null;
      this.intermissionActive = false;
      this.intermissionId = null;
      this.intermissionIndex = -1;
    }
    this.screen = 'menu';
    this.modal = null;
    this.paused = false;
    this.save.resumeGame = false;
    this.persist();
    this.hideNotice();
    this.sim = null;
    this.countdown = null;
    this.countdownGoPlayed = false;
    this.hideCountdownOverlay();
    this.input.setEnabled(false);
    this.selectedCave = this.prog().currentCave;
    this.renderUI();
    this.updateHudVisibility();
  }

  private handleFirstRunOk(): void {
    this.unlockAudio();
    sfx.play('ui');
    this.save.firstVisitDone = true;
    this.persist();
    // Fullscreen must be requested inside the user gesture; failure is non-fatal.
    this.requestFullscreen();
    this.runLoader();
  }

  private openCaves(): void {
    this.screen = 'caves';
    this.modal = null;
    this.selectedCave = Math.min(LEVELS.length - 1, this.prog().currentCave);
    this.input.setEnabled(false);
    this.renderUI();
    this.paintCaveThumbs();
    this.updateHudVisibility();
    sfx.play('ui');
  }

  private startCave(index: number, fresh: boolean): void {
    this.hideNotice();
    const prog = this.prog();
    prog.intermission = null;
    const caveIndex = Math.max(0, Math.min(LEVELS.length - 1, index));
    if (fresh || !prog.attempt || prog.attempt.caveIndex !== caveIndex) {
      const sim = createSim(LEVELS[caveIndex], this.save.selectedDifficulty);
      this.sim = sim;
      prog.attempt = { caveIndex, sim: serializeSim(sim) };
    } else {
      const restored = deserializeSim(prog.attempt.sim);
      this.sim = restored ?? createSim(LEVELS[caveIndex], this.save.selectedDifficulty);
      if (!restored) prog.attempt = { caveIndex, sim: serializeSim(this.sim) };
    }
    this.caveIndex = caveIndex;
    prog.currentCave = caveIndex;
    this.save.resumeGame = true;
    if (prog.lives < 1) prog.lives = START_LIVES;
    this.screen = 'game';
    this.modal = null;
    this.paused = false;
    this.accumulator = 0;
    this.moving = false;
    this.winHandled = false;
    this.lifeHandled = false;
    this.winTimer = 0;
    this.deadTimer = 0;
    this.saveTickCounter = 0;
    this.lastFrame = performance.now();
    this.input.clear();
    this.input.setEnabled(false);
    this.countdown = 3;
    this.countdownGoPlayed = false;
    this.renderer.resetGameView();
    this.renderHudShell();
    this.updateHudVisibility();
    this.renderUI();
    this.updateHudForce();
    this.lastHudKey = '';
    this.persist();
    this.updateCountdownOverlay();
  }

  private saveAttempt(): void {
    if (this.intermissionActive) return;
    if (this.screen !== 'game' || !this.sim) return;
    if (this.sim.status !== 'playing') return;
    const prog = this.prog();
    prog.attempt = { caveIndex: this.caveIndex, sim: serializeSim(this.sim) };
    this.persist();
  }

  private pauseGame(): void {
    if (this.screen !== 'game' || !this.sim || this.paused) return;
    if (this.sim.status !== 'playing') return;
    this.paused = true;
    this.accumulator = 0;
    this.moving = false;
    this.input.clear();
    this.saveAttempt();
    this.modal = { type: 'pause' };
    sfx.play('pause');
    this.renderUI();
  }

  private resumeGame(): void {
    if (this.screen !== 'game' || !this.sim) return;
    if (this.sim.status !== 'playing') return;
    this.paused = false;
    this.accumulator = 0;
    this.lastFrame = performance.now();
    this.input.clear();
    this.modal = null;
    this.renderUI();
    sfx.play('ui');
  }

  // ---------- game progression ----------

  private checkExtraLives(total: number): void {
    const prog = this.prog();
    let gained = 0;
    while (total >= prog.nextExtraLifeAt) {
      prog.nextExtraLifeAt += 500;
      prog.lives = Math.min(99, prog.lives + 1);
      gained++;
    }
    if (gained > 0) {
      sfx.play('exitOpen');
      this.toast(this.tr('hud.extraLife'));
    }
  }

  private handleWin(): void {
    if (this.winHandled || !this.sim) return;
    this.winHandled = true;
    const sim = this.sim;
    const prog = this.prog();
    // Time bonus is the part of the final score above collected diamonds.
    const beforeBonus = sim.score - Math.floor((sim.ticksLeft + 0) / 10) * sim.bonusPerSec;
    const bonus = sim.score - beforeBonus;
    prog.score += sim.score;
    this.checkExtraLives(prog.score);
    this.persist();
    this.winTimer = 1.9;
    this.moving = false;
    this.input.setEnabled(false);

    if (this.intermissionActive) {
      // Intermission completed: mark it done and continue to the next cave.
      if (!prog.intermissionsCompleted) prog.intermissionsCompleted = [false, false, false, false];
      if (this.intermissionIndex >= 0 && this.intermissionIndex < 4) prog.intermissionsCompleted[this.intermissionIndex] = true;
      prog.intermission = null;
      const nextCave = this.intermissionNextCave;
      prog.currentCave = Math.min(LEVELS.length - 1, nextCave);
      prog.attempt = null;
      this.persist();
      this.modal = {
        type: 'win',
        score: sim.score,
        bonus,
        caveIndex: this.caveIndex,
        nextLetter: nextCave < LEVELS.length ? LEVELS[nextCave].letter : null,
      };
      sfx.play('win');
      this.renderUI();
      this.updateHudForce();
      return;
    }

    const caveIndex = this.caveIndex;
    const level = LEVELS[caveIndex];
    void difficultyInfo(level, this.save.selectedDifficulty);
    const wasCompleted = prog.completed[caveIndex];
    prog.completed[caveIndex] = true;
    prog.unlocked = Math.max(prog.unlocked, Math.min(LEVELS.length, caveIndex + 2));
    const nextIndex = caveIndex + 1;
    prog.currentCave = Math.min(LEVELS.length - 1, nextIndex);
    prog.attempt = null;
    this.persist();

    // Trigger the original intermission after D, H, L and P on the first completion.
    const imIndex = this.intermissionIndexForCave(caveIndex);
    if (!wasCompleted && imIndex >= 0) {
      if (!prog.intermissionsCompleted) prog.intermissionsCompleted = [false, false, false, false];
      if (!prog.intermissionsCompleted[imIndex]) {
        this.pendingIntermission = true;
        this.pendingIntermissionIndex = imIndex;
      }
    }

    this.modal = {
      type: 'win',
      score: sim.score,
      bonus,
      caveIndex,
      nextLetter: nextIndex < LEVELS.length ? LEVELS[nextIndex].letter : null,
    };
    sfx.play('win');
    this.renderUI();
    this.updateHudForce();
  }

  private afterWin(): void {
    if (this.intermissionActive) {
      this.intermissionActive = false;
      this.intermissionId = null;
      this.intermissionIndex = -1;
      const next = this.intermissionNextCave;
      if (next < LEVELS.length) {
        this.startCave(next, true);
      } else {
        this.save.resumeGame = false;
        this.persist();
        this.modal = { type: 'campaign' };
        this.renderUI();
      }
      return;
    }
    if (this.pendingIntermission) {
      this.pendingIntermission = false;
      const idx = this.pendingIntermissionIndex;
      this.pendingIntermissionIndex = -1;
      this.startIntermission(idx);
      return;
    }
    const next = this.caveIndex + 1;
    if (next < LEVELS.length) {
      this.startCave(next, true);
    } else {
      this.save.resumeGame = false;
      this.persist();
      this.modal = { type: 'campaign' };
      this.renderUI();
    }
  }

  private intermissionIndexForCave(caveIndex: number): number {
    if (caveIndex === 3) return 0;
    if (caveIndex === 7) return 1;
    if (caveIndex === 11) return 2;
    if (caveIndex === 15) return 3;
    return -1;
  }

  private startIntermission(index: number, grantLife = true): void {
    const im = INTERMISSIONS[index];
    if (!im) return;
    const prog = this.prog();
    if (prog.lives < 1) prog.lives = START_LIVES;
    // Original rule: before an intermission starts, the player gets one bonus life.
    if (grantLife) prog.lives = Math.min(99, prog.lives + 1);
    prog.intermission = { index, nextCave: this.caveIndex + 1 };
    const sim = createSim(im, this.save.selectedDifficulty);
    this.sim = sim;
    this.intermissionActive = true;
    this.intermissionId = im.id;
    this.intermissionIndex = index;
    this.intermissionNextCave = this.caveIndex + 1;
    this.save.resumeGame = true;
    // keep caveIndex as the triggering cave for reference; level() returns intermission
    this.screen = 'game';
    this.modal = null;
    this.paused = false;
    this.accumulator = 0;
    this.moving = false;
    this.winHandled = false;
    this.lifeHandled = false;
    this.winTimer = 0;
    this.deadTimer = 0;
    this.saveTickCounter = 0;
    this.lastFrame = performance.now();
    this.input.clear();
    this.input.setEnabled(false);
    this.countdown = 3;
    this.countdownGoPlayed = false;
    this.renderer.resetGameView();
    this.renderHudShell();
    this.updateHudVisibility();
    this.renderUI();
    this.updateHudForce();
    this.lastHudKey = '';
    this.persist();
    this.updateCountdownOverlay();
  }

  private handleLifeLoss(reason: string): void {
    if (this.lifeHandled || !this.sim) return;
    this.lifeHandled = true;
    const prog = this.prog();
    if (this.intermissionActive) {
      // Original rule: death in an intermission costs no life; the game
      // continues with the next cave after the death animation.
      this.moving = false;
      this.deadTimer = 1.15;
      this.modal = { type: 'lifeLost', reason, lives: prog.lives };
      this.updateHudForce();
      this.renderUI();
      return;
    }
    prog.lives = Math.max(0, prog.lives - 1);
    prog.attempt = null;
    this.moving = false;
    this.persist();
    if (prog.lives > 0) {
      this.deadTimer = 1.15;
      this.modal = { type: 'lifeLost', reason, lives: prog.lives };
      this.updateHudForce();
      this.renderUI();
    } else {
      this.modal = { type: 'gameover' };
      this.input.setEnabled(false);
      sfx.play('lose');
      this.updateHudForce();
      this.renderUI();
    }
  }

  private retryAfterGameOver(): void {
    const prog = this.prog();
    prog.lives = START_LIVES;
    this.persist();
    if (this.intermissionActive) {
      this.leaveIntermissionAfterDeath();
    } else {
      this.startCave(this.caveIndex, true);
    }
  }

  /** Original rule: after an intermission (win or death) the next cave starts. */
  private leaveIntermissionAfterDeath(): void {
    const next = this.intermissionNextCave;
    this.prog().intermission = null;
    this.intermissionActive = false;
    this.intermissionId = null;
    this.intermissionIndex = -1;
    if (next < LEVELS.length) {
      this.startCave(next, true);
    } else {
      this.save.resumeGame = false;
      this.persist();
      this.modal = { type: 'campaign' };
      this.renderUI();
    }
  }

  // ---------- loop ----------

  private loop(now: number): void {
    requestAnimationFrame((n) => this.loop(n));
    const rawDt = (now - this.lastFrame) / 1000;
    this.lastFrame = now;
    const dt = Math.max(0, Math.min(0.1, rawDt));
    this.uiTime += dt;
    const quality = this.quality();
    const narrowNow = window.innerWidth <= 768;
    if (narrowNow !== this.narrow) {
      this.narrow = narrowNow;
      if (this.narrow && this.screen === 'game' && !this.paused) this.pauseGame();
    }
    if (this.narrow) {
      // game only runs on desktop widths; freeze the simulation while narrow
      if (this.screen === 'game' && this.modal?.type !== 'loader') this.renderer.drawGame({
        time: this.worldTime, dt: 0, sim: this.sim, zoom: this.save.settings.zoom,
        quality, smoothMotion: this.save.settings.smoothMotion, moving: false, paused: true, tickAlpha: 1,
      });
      return;
    }
    if (this.screen === 'boot') {
      if (this.modal?.type === 'loader') this.renderer.drawLoader(this.uiTime);
      else this.renderer.drawStaticBackdrop(this.uiTime);
      return;
    }
    if (this.screen === 'menu') {
      this.renderer.drawMenuBackdrop(this.uiTime, quality);
      return;
    }
    if (this.screen === 'caves') {
      this.renderer.drawStaticBackdrop(this.uiTime);
      return;
    }
    if (this.screen === 'game' && this.sim) {
      const sim = this.sim;
      const countdownActive = this.countdown !== null;
      const playing = sim.status === 'playing' && !this.paused && !countdownActive;
      if (playing) {
        this.worldTime += dt;
        this.accumulator += dt * 1000;
        const tickMs = tickMsForDifficulty(sim.bonusPerSec);
        let steps = 0;
        while (this.accumulator >= tickMs && steps < 6 && sim.status === 'playing') {
          this.accumulator -= tickMs;
          steps++;
          const prevTicksLeft = sim.ticksLeft;
          stepSim(sim, this.input.current());
          this.moving = true;
          this.processEvents();
          if (sim.status === 'playing') {
            this.checkExtraLives(this.prog().score + sim.score);
            if (sim.ticksLeft < prevTicksLeft && sim.ticksLeft <= 50 && sim.ticksLeft % 10 === 0) sfx.play('timeWarn');
            this.saveTickCounter++;
            if (this.saveTickCounter >= 10) {
              this.saveTickCounter = 0;
              this.saveAttempt();
            }
          }
        }
        // discard backlog after a long stall instead of fast-forwarding
        if (this.accumulator > tickMs * 6) this.accumulator = 0;
        if (sim.status === 'won') this.handleWin();
        else if (sim.status === 'dead') this.handleLifeLoss(sim.deathReason ?? 'boulder');
        else if (sim.status === 'timeup') this.handleLifeLoss('time');
      } else {
        // paused or finished: world animations continue only for win/death/lifeLost overlays
        if (!this.paused && sim.status !== 'playing') this.worldTime += dt;
        if (this.modal?.type === 'win') {
          this.winTimer -= dt;
          if (this.winTimer <= 0 && !this.paused) this.afterWin();
        } else if (this.modal?.type === 'lifeLost') {
          this.deadTimer -= dt;
          if (this.deadTimer <= 0) {
            this.modal = null;
            if (this.intermissionActive) {
              this.leaveIntermissionAfterDeath();
            } else {
              this.startCave(this.caveIndex, true);
            }
          }
        }
      }
      if (this.countdown !== null) {
        if (!document.hidden && !this.paused) this.countdown -= dt;
        this.updateCountdownOverlay();
        if (this.countdown <= -0.5) {
          this.countdown = null;
          this.countdownGoPlayed = false;
          if (this.screen === 'game' && this.sim && this.sim.status === 'playing') this.input.setEnabled(true);
          this.hideCountdownOverlay();
        }
      }
      this.renderer.drawGame({
        time: this.screen === 'game' ? this.worldTime : this.uiTime,
        dt: playing ? dt : 0,
        sim: this.sim,
        zoom: this.save.settings.zoom,
        quality,
        smoothMotion: this.save.settings.smoothMotion,
        moving: playing && this.moving && this.input.held() !== null,
        paused: this.paused || !playing,
        tickAlpha: playing ? Math.max(0, Math.min(1, this.accumulator / tickMsForDifficulty(sim.bonusPerSec))) : 1,
      });
      if (playing || this.modal?.type === 'lifeLost') this.updateHud();
    }
  }

  private processEvents(): void {
    if (!this.sim) return;
    const events = drainEvents(this.sim);
    const q = this.quality();
    for (const ev of events) {
      this.renderer.handleSimEvent(ev.type, ev.x, ev.y, q, ev.dir);
      switch (ev.type) {
        case 'dig':
          sfx.play('dig');
          sfx.play('step');
          break;
        case 'move': sfx.play('step'); break;
        case 'diamond': sfx.play('diamond'); break;
        case 'boulder_fall': sfx.play('fall'); break;
        case 'boulder_land': sfx.play('land'); break;
        case 'boulder_roll': sfx.play('roll'); break;
        case 'boulder_push': sfx.play('roll'); break;
        case 'explode': sfx.play('explode'); break;
        case 'amoeba_grow':
        case 'amoeba_diamonds':
        case 'amoeba_boulders': sfx.play('amoeba'); break;
        case 'exit_open':
          sfx.play('exitOpen');
          // Shown once, when the exit actually changes from closed to open.
          if (this.sim.exitOpen) this.showNotice(this.tr('game.exitUnlocked'));
          break;
        case 'death': sfx.play('death'); break;
        case 'magic_start':
        case 'magic_convert':
        case 'magic_end': sfx.play('magic'); break;
        case 'win': break; // handled in handleWin
        case 'timeup': break;
        default: break;
      }
    }
  }

  // ---------- HUD ----------

  private updateHudVisibility(): void {
    const hud = document.getElementById('hud');
    if (!hud) return;
    hud.classList.toggle('hidden', this.screen !== 'game');
  }

  private renderHudShell(): void {
    const hud = document.getElementById('hud');
    if (!hud) return;
    const level = this.level();
    const diff = this.save.selectedDifficulty;
    hud.innerHTML = `
      <div class="hud-left">
        <div class="hud-cave"><span class="hud-letter">${esc(level.letter)}</span><span class="hud-cavename" id="hud-cavename">${esc(levelName(level, this.lang))}</span></div>
        <span class="badge" id="hud-diff">${esc(this.tr('common.difficultyShort'))} ${diff} · ${esc(difficultyName(this.lang, diff))}</span>
      </div>
      <div class="hud-mid">
        <div class="stat"><span class="stat-label">${esc(this.tr('hud.score'))}</span><span class="stat-value" id="hud-score">0</span></div>
        <div class="stat"><span class="stat-label">${esc(this.tr('hud.diamonds'))}</span><span class="stat-value diamond-val" id="hud-diamonds">0/0</span></div>
        <div class="stat"><span class="stat-label">${esc(this.tr('hud.time'))}</span><span class="stat-value" id="hud-time">0:00</span></div>
      </div>
      <div class="hud-right">
        <span class="lives" id="hud-lives" aria-label="${esc(this.tr('hud.lives'))}"></span>
        <button class="icon-btn" id="btn-music" type="button"></button>
        <button class="icon-btn" id="btn-pause" type="button" aria-label="${esc(this.tr('hud.pause'))}" title="${esc(this.tr('hud.pause'))}">${SVG_PAUSE}</button>
        <button class="icon-btn" id="btn-fs" type="button"></button>
      </div>`;
    this.updateFullscreenButtons();
    this.updateMusicButton();
    hud.querySelector('#btn-music')?.addEventListener('click', () => {
      this.unlockAudio();
      const checked = !this.save.settings.music;
      this.save.settings.music = checked;
      this.save.settings.musicOn = checked;
      this.music.setEnabled(checked);
      this.persist();
      this.updateMusicButton();
    });
    hud.querySelector('#btn-pause')?.addEventListener('click', () => {
      this.unlockAudio();
      this.pauseGame();
    });
    hud.querySelector('#btn-fs')?.addEventListener('click', () => {
      this.unlockAudio();
      this.toggleFullscreen();
    });
    this.lastHudKey = '';
  }

  private updateMusicButton(): void {
    const btn = document.getElementById('btn-music');
    if (!btn) return;
    const on = this.save.settings.music;
    btn.innerHTML = on ? SVG_MUSIC_ON : SVG_MUSIC_OFF;
    const label = this.tr(on ? 'hud.musicOn' : 'hud.musicOff');
    btn.setAttribute('aria-label', label);
    btn.title = label;
  }

  private updateFullscreenButtons(): void {
    const fs = this.isFullscreen();
    const btn = document.getElementById('btn-fs');
    if (btn) {
      btn.innerHTML = fs ? SVG_FS_EXIT : SVG_FS_ENTER;
      const label = this.tr(fs ? 'hud.fullscreenExit' : 'hud.fullscreenEnter');
      btn.setAttribute('aria-label', label);
      btn.title = label;
    }
    const sbtn = document.getElementById('settings-fs-btn');
    if (sbtn) {
      sbtn.textContent = fs ? this.tr('hud.fullscreenExit') : this.tr('hud.fullscreenEnter');
    }
  }

  private updateHudForce(): void {
    this.lastHudKey = '';
    this.updateHud();
  }

  private updateHud(): void {
    if (this.screen !== 'game' || !this.sim) return;
    const sim = this.sim;
    const prog = this.prog();
    const key = `${prog.score}|${sim.score}|${sim.collected}|${sim.required}|${sim.ticksLeft}|${prog.lives}|${sim.exitOpen}|${sim.status}|${this.caveIndex}|${this.save.selectedDifficulty}`;
    if (key === this.lastHudKey) return;
    this.lastHudKey = key;
    const scoreEl = document.getElementById('hud-score');
    if (scoreEl) scoreEl.textContent = formatNumber(prog.score + sim.score, this.lang);
    const dEl = document.getElementById('hud-diamonds');
    if (dEl) {
      dEl.textContent = `${sim.collected}/${sim.required}`;
      dEl.classList.toggle('done', sim.exitOpen);
    }
    const tEl = document.getElementById('hud-time');
    if (tEl) {
      tEl.textContent = formatTime(sim.ticksLeft, this.lang);
      tEl.classList.toggle('low', sim.ticksLeft <= 150);
    }
    const lEl = document.getElementById('hud-lives');
    if (lEl) {
      const n = Math.max(0, Math.min(9, prog.lives));
      let html = '';
      for (let i = 0; i < n; i++) html += SVG_HEART;
      if (prog.lives > n) html += `<span class="lives-more">×${prog.lives}</span>`;
      lEl.innerHTML = html;
      lEl.setAttribute('aria-label', `${this.tr('hud.lives')}: ${prog.lives}`);
    }
    const caveName = document.getElementById('hud-cavename');
    if (caveName) caveName.textContent = levelName(this.level(), this.lang);
  }

  // ---------- UI rendering ----------

  private renderUI(): void {
    const ui = document.getElementById('ui');
    if (!ui) return;
    this.updateHudVisibility();
    let html = '';
    if (this.screen === 'boot') {
      if (this.modal?.type === 'loader') html += this.tplLoader();
      else html += '';
    } else if (this.screen === 'menu') {
      html += this.tplMenu();
    } else if (this.screen === 'caves') {
      html += this.tplCaves();
    } else if (this.screen === 'game') {
      // only overlays/modals over the live canvas
      html += '';
    }
    if (this.modal) {
      if (this.modal.type === 'firstRun') html += this.tplFirstRun();
      else if (this.modal.type === 'confirm') html += this.tplConfirm(this.modal);
      else if (this.modal.type === 'attempt') html += this.tplAttempt(this.modal);
      else if (this.modal.type === 'settings') html += this.tplSettings();
      else if (this.modal.type === 'about') html += this.tplAbout();
      else if (this.modal.type === 'installHelp') html += this.tplInstallHelp(this.modal);
      else if (this.modal.type === 'pause') html += this.tplPause();
      else if (this.modal.type === 'reset') html += this.tplReset();
      else if (this.modal.type === 'win') html += this.tplWin(this.modal);
      else if (this.modal.type === 'lifeLost') html += this.tplLifeLost(this.modal);
      else if (this.modal.type === 'gameover') html += this.tplGameOver();
      else if (this.modal.type === 'campaign') html += this.tplCampaign();
    }
    ui.innerHTML = html;
    if (this.screen === 'menu') bindUniverseLink(ui.querySelector('.universe-btn'));
    this.syncInstallButtons();
    this.syncUniverseVisibility();
    if (this.screen === 'caves') this.paintCaveThumbs();
    this.focusDefault();
  }

  private navigableElements(): HTMLElement[] {
    const scope: ParentNode | null = this.modal
      ? document.querySelector('.modal')
      : document.getElementById('ui');
    if (!scope) return [];
    const nodes = Array.from(
      scope.querySelectorAll<HTMLElement>(
        'button:not([disabled]), a[href], [role="button"]:not([disabled]), .cave-card:not([aria-disabled="true"]), .diff-btn, .lang-btn, input:not([disabled]):not([type="hidden"]), select:not([disabled])'
      )
    );
    return nodes.filter((el) => {
      if (el.hidden) return false;
      if (el.getAttribute('aria-hidden') === 'true') return false;
      const rect = el.getClientRects();
      return rect.length > 0;
    });
  }

  private focusDefault(): void {
    // Move focus away from <body> (which would show a blinking text caret in
    // the indexable page content) onto a real control or a focus sink.
    const active = document.activeElement as HTMLElement | null;
    if (active && active !== document.body && active !== document.documentElement) {
      // keep an already valid focus inside the freshly rendered UI
      const ui = document.getElementById('ui');
      if (ui && ui.contains(active)) return;
      if (this.modal) {
        const modal = document.querySelector('.modal');
        if (modal && modal.contains(active)) return;
      }
    }
    if (this.modal) {
      const modal = document.querySelector('.modal');
      if (modal) {
        const first = modal.querySelector<HTMLElement>(
          'button:not([disabled]), a[href], [role="button"]:not([disabled])'
        );
        if (first) {
          first.focus();
          return;
        }
      }
    }
    const ui = document.getElementById('ui');
    if (!ui) return;
    let target: HTMLElement | null = null;
    if (this.screen === 'menu') {
      target = ui.querySelector<HTMLElement>('[data-action="menu-new"]');
    } else if (this.screen === 'caves') {
      target =
        ui.querySelector<HTMLElement>('.cave-card.selected') ??
        ui.querySelector<HTMLElement>('.cave-card.available');
    } else if (this.screen === 'game') {
      const canvas = document.getElementById('stage') as HTMLElement | null;
      if (canvas) {
        if (!canvas.hasAttribute('tabindex')) canvas.setAttribute('tabindex', '-1');
        canvas.focus();
        return;
      }
    }
    if (!target) {
      target = ui.querySelector<HTMLElement>('button:not([disabled]), a[href]');
    }
    if (target) target.focus();
  }

  /** Move focus to the nearest navigable element in a direction.
   *  Uses real layout rectangles so horizontal rows (Cancel / Restart Cave,
   *  Cancel / Confirm, etc.) and grids work independent of DOM order. */
  private moveFocusByDirection(direction: 'up' | 'down' | 'left' | 'right'): void {
    const items = this.navigableElements();
    if (items.length === 0) return;
    const active = document.activeElement as HTMLElement | null;
    const currentIndex = active ? items.indexOf(active) : -1;
    const forward = direction === 'right' || direction === 'down';
    if (currentIndex < 0) {
      items[forward ? 0 : items.length - 1].focus();
      return;
    }
    const from = items[currentIndex].getBoundingClientRect();
    const fromX = from.left + from.width / 2;
    const fromY = from.top + from.height / 2;
    const horizontal = direction === 'left' || direction === 'right';
    let best: HTMLElement | null = null;
    let bestScore = Infinity;
    const sameRow: Array<{ el: HTMLElement; cx: number }> = [];
    const sameCol: Array<{ el: HTMLElement; cy: number }> = [];
    for (let i = 0; i < items.length; i++) {
      if (i === currentIndex) continue;
      const el = items[i];
      const r = el.getBoundingClientRect();
      const cx = r.left + r.width / 2;
      const cy = r.top + r.height / 2;
      if (horizontal) {
        const rowTolerance = Math.max(12, Math.min(from.height, r.height) * 0.5);
        if (Math.abs(cy - fromY) <= rowTolerance) sameRow.push({ el, cx });
        const delta = (cx - fromX) * (forward ? 1 : -1);
        if (delta <= 1) continue;
        const dy = Math.abs(cy - fromY);
        const overlap = Math.max(0, Math.min(from.bottom, r.bottom) - Math.max(from.top, r.top));
        const score = delta + dy * 5 - Math.min(overlap, from.height) * 0.4;
        if (score < bestScore) {
          bestScore = score;
          best = el;
        }
      } else {
        const colTolerance = Math.max(12, Math.min(from.width, r.width) * 0.5);
        if (Math.abs(cx - fromX) <= colTolerance) sameCol.push({ el, cy });
        const delta = (cy - fromY) * (forward ? 1 : -1);
        if (delta <= 1) continue;
        const dx = Math.abs(cx - fromX);
        const overlap = Math.max(0, Math.min(from.right, r.right) - Math.max(from.left, r.left));
        const score = delta + dx * 5 - Math.min(overlap, from.width) * 0.4;
        if (score < bestScore) {
          bestScore = score;
          best = el;
        }
      }
    }
    // Wrap inside a row/column first, then fall back to the opposite edge.
    if (!best && horizontal) {
      // Horizontal movement never jumps to an unrelated row.
      if (sameRow.length === 0) return;
      sameRow.sort((a, b) => a.cx - b.cx);
      best = (forward ? sameRow[0] : sameRow[sameRow.length - 1]).el;
    } else if (!best && !horizontal) {
      if (sameCol.length > 0) {
        sameCol.sort((a, b) => a.cy - b.cy);
        best = (forward ? sameCol[0] : sameCol[sameCol.length - 1]).el;
      } else {
        // Global fallback: wrap to the top/bottom edge.
        let edge: HTMLElement | null = null;
        let edgePrimary = forward ? Infinity : -Infinity;
        let edgeSecondary = Infinity;
        for (const el of items) {
          if (el === items[currentIndex]) continue;
          const r = el.getBoundingClientRect();
          const primary = r.top + r.height / 2;
          const secondary = Math.abs(r.left + r.width / 2 - fromX);
          const better = forward
            ? primary < edgePrimary || (primary === edgePrimary && secondary < edgeSecondary)
            : primary > edgePrimary || (primary === edgePrimary && secondary < edgeSecondary);
          if (better) {
            edge = el;
            edgePrimary = primary;
            edgeSecondary = secondary;
          }
        }
        best = edge;
      }
    }
    best?.focus();
  }

  private modalWrap(inner: string, extraClass = ''): string {
    return `<div class="modal-backdrop"><div class="modal ${extraClass}" role="dialog" aria-modal="true">${inner}</div></div>`;
  }

  private tplFirstRun(): string {
    return this.modalWrap(`
      <h2 class="modal-title">${esc(this.tr('firstRun.title'))}</h2>
      <p class="modal-text">${esc(this.tr('firstRun.text'))}</p>
      <div class="modal-actions center">
        <button class="btn btn-primary btn-big" type="button" data-action="first-run-ok">${esc(this.tr('firstRun.ok'))}</button>
      </div>`);
  }

  private tplLoader(): string {
    if (this.loaderError !== null) {
      return this.modalWrap(`
        <h2 class="modal-title">${esc(this.tr('loading.errorTitle'))}</h2>
        <p class="modal-text">${esc(this.tr('loading.errorText'))}</p>
        <p class="modal-error">${esc(this.tr('toast.loadFailed', { detail: this.loaderError }))}</p>
        <div class="modal-actions center">
          <button class="btn btn-primary" type="button" data-action="loader-retry">${esc(this.tr('loading.retry'))}</button>
        </div>`);
    }
    const total = LOADER_TASKS.length || 1;
    const done = this.loaderStep;
    return `
      <div class="loader" role="status" aria-live="polite">
        <div class="loader-logo">COSMIC <span>BOULDER DASH</span></div>
        <h2 class="loader-title">${esc(this.tr('loading.title'))}</h2>
        <p class="loader-text">${esc(this.tr('loading.text'))}</p>
        <div class="loader-bar" role="progressbar" aria-valuemin="0" aria-valuemax="${total}" aria-valuenow="${done}">
          <div class="loader-bar-fill" id="loader-bar-fill" style="width:${Math.round((done / total) * 100)}%"></div>
        </div>
        <p class="loader-progress" id="loader-progress">${esc(this.tr('loading.progress', { done, total }))}</p>
      </div>`;
  }

  private tplMenu(): string {
    const prog = this.prog();
    const hasProgress = prog.score > 0 || prog.unlocked > 1 || prog.completed.some(Boolean) || prog.attempt !== null;
    const contLetter = prog.attempt ? LEVELS[prog.attempt.caveIndex]?.letter ?? 'A' : LEVELS[prog.currentCave]?.letter ?? 'A';
    const contSub = prog.attempt || hasProgress ? this.tr('menu.continueOn', { letter: contLetter }) : this.tr('menu.newCampaign');
    let diffBtns = '';
    for (let d = 1; d <= DIFFICULTY_COUNT; d++) {
      const pd = this.prog(d);
      const done = pd.completed.filter(Boolean).length;
      diffBtns += `<button type="button" class="diff-btn ${d === this.save.selectedDifficulty ? 'active' : ''}" data-action="menu-diff" data-d="${d}" aria-pressed="${d === this.save.selectedDifficulty}">
        <span class="diff-num">${d}</span><span class="diff-name">${esc(difficultyName(this.lang, d))}</span><span class="diff-progress">${done}/${LEVELS.length}</span>
      </button>`;
    }
    return `
      <main class="screen menu-screen">
        <a class="btn btn-ghost universe-btn" href="${UNIVERSE_BASE}" aria-label="${esc(this.tr('menu.toUniverseAria'))}">
          ${SVG_UNIVERSE_ARROW}
          <span>${esc(this.tr('menu.toUniverse'))}</span>
        </a>
        <div class="lang-switch lang-switch--corner" role="group" aria-label="${esc(this.tr('menu.language'))}">
          <button class="lang-btn ${this.lang === 'ru' ? 'is-selected' : ''}" type="button" data-action="menu-lang" data-lang="ru" aria-pressed="${this.lang === 'ru'}">RU</button>
          <button class="lang-btn ${this.lang === 'en' ? 'is-selected' : ''}" type="button" data-action="menu-lang" data-lang="en" aria-pressed="${this.lang === 'en'}">EN</button>
        </div>
        <div class="menu-left">
          <div class="logo">
            <div class="logo-top">${esc(this.tr('menu.logoTop'))}</div>
            <h1 class="logo-main">${esc(this.tr('menu.logoMain'))}</h1>
            <p class="tagline">${esc(this.tr('menu.tagline'))}</p>
          </div>
          <p class="menu-keys">${esc(this.tr('menu.hintKeys'))}</p>
        </div>
        <div class="menu-panel">
          <div class="menu-buttons">
            <button class="btn btn-primary btn-new" type="button" data-action="menu-new">${esc(this.tr('menu.newGame'))}</button>
            <button class="btn btn-secondary btn-continue" type="button" data-action="menu-continue"><span>${esc(this.tr('menu.continue'))}</span><span class="btn-sub">${esc(contSub)}</span></button>
            <button class="btn btn-secondary" type="button" data-action="menu-caves">${esc(this.tr('menu.caveSelect'))}</button>
            <div class="menu-row">
              <button class="btn btn-ghost" type="button" data-action="menu-settings">${esc(this.tr('menu.settings'))}</button>
              <button class="btn btn-ghost" type="button" data-action="menu-about">${esc(this.tr('menu.about'))}</button>
            </div>
            <button class="btn btn-ghost install-btn" type="button" data-action="menu-install" data-install-app>${esc(this.tr('menu.install'))}</button>
          </div>
          <div class="diff-picker">
            <div class="section-label">${esc(this.tr('menu.difficulty'))}</div>
            <div class="diff-grid">${diffBtns}</div>
          </div>
        </div>
      </main>`;
  }

  private tplCaves(): string {
    const prog = this.prog();
    const diff = this.save.selectedDifficulty;
    const sel = Math.max(0, Math.min(LEVELS.length - 1, this.selectedCave));
    const level = LEVELS[sel];
    const playable = sel < prog.unlocked || prog.completed[sel];
    const completed = prog.completed[sel];
    const info = difficultyInfo(level, diff);
    let cards = '';
    for (let i = 0; i < LEVELS.length; i++) {
      const l = LEVELS[i];
      const open = i < prog.unlocked || prog.completed[i];
      const done = prog.completed[i];
      const cls = done ? 'completed' : open ? 'available' : 'locked';
      cards += `<button type="button" class="cave-card ${cls} ${i === sel ? 'selected' : ''}" data-action="caves-card" data-index="${i}" aria-label="${esc(this.tr('caves.caveWord'))} ${l.letter}: ${esc(levelName(l, this.lang))}" ${open ? '' : 'aria-disabled="true"'}>
        <span class="cave-card-head"><span class="cave-letter">${l.letter}</span><span class="cave-state">${done ? SVG_CHECK : open ? '' : SVG_LOCK}</span></span>
        <canvas class="cave-thumb" data-thumb="${i}" width="240" height="132"></canvas>
        <span class="cave-card-name">${esc(levelName(l, this.lang))}</span>
        <span class="cave-card-status">${esc(this.tr(done ? 'caves.statusCompleted' : open ? 'caves.statusAvailable' : 'caves.statusLocked'))}</span>
      </button>`;
    }
    return `
      <main class="screen caves-screen">
        <div class="panel caves-panel">
          <div class="caves-head">
            <div>
              <h2 class="panel-title">${esc(this.tr('caves.title'))}</h2>
              <p class="panel-sub">${esc(this.tr('caves.subtitle', { difficulty: difficultyName(this.lang, diff), unlocked: prog.unlocked, total: LEVELS.length }))}</p>
            </div>
            <button class="btn btn-ghost" type="button" data-action="caves-back">${esc(this.tr('caves.back'))}</button>
          </div>
          <div class="caves-body">
            <div class="caves-grid">${cards}</div>
            <aside class="cave-preview" aria-live="polite">
              <h3 class="preview-title">${esc(this.tr('caves.preview'))}</h3>
              <div class="preview-map ${playable ? '' : 'locked-preview'}">
                <canvas id="preview-thumb" width="320" height="176"></canvas>
                ${playable ? '' : `<div class="preview-lock">${SVG_LOCK}</div>`}
              </div>
              <div class="preview-name"><span class="cave-letter small">${level.letter}</span> ${esc(levelName(level, this.lang))}</div>
              <div class="preview-status ${completed ? 'done' : playable ? 'open' : 'locked'}">${esc(this.tr(completed ? 'caves.statusCompleted' : playable ? 'caves.statusAvailable' : 'caves.statusLocked'))}</div>
              <dl class="preview-stats">
                <div><dt>${esc(this.tr('caves.required'))}</dt><dd>${info.required}</dd></div>
                <div><dt>${esc(this.tr('caves.timeLimit'))}</dt><dd>${formatTime(info.timeTicks, this.lang)}</dd></div>
                <div><dt>${esc(this.tr('caves.diamondValue'))}</dt><dd>${level.diamondValue}</dd></div>
              </dl>
              ${playable ? '' : `<p class="preview-hint">${esc(this.tr('caves.lockedHint'))}</p>`}
              <button class="btn btn-primary preview-play" type="button" data-action="caves-play" ${playable ? '' : 'disabled'}>${esc(this.tr('caves.play'))}</button>
            </aside>
          </div>
          <div class="caves-foot">
            <button class="btn btn-danger-ghost" type="button" data-action="caves-reset">${esc(this.tr('caves.resetProgress'))}</button>
          </div>
        </div>
      </main>`;
  }

  private paintCaveThumbs(): void {
    if (this.screen !== 'caves') return;
    const canvases = document.querySelectorAll<HTMLCanvasElement>('canvas[data-thumb]');
    canvases.forEach((c) => {
      const i = Number(c.dataset.thumb);
      if (i >= 0 && i < LEVELS.length) drawCaveThumb(c, LEVELS[i], 6);
    });
    const prev = document.getElementById('preview-thumb') as HTMLCanvasElement | null;
    if (prev && LEVELS[this.selectedCave]) drawCaveThumb(prev, LEVELS[this.selectedCave], 8);
  }

  private tplConfirm(m: Extract<Modal, { type: 'confirm' }>): string {
    return this.modalWrap(`
      <h2 class="modal-title">${esc(m.title)}</h2>
      <p class="modal-text">${esc(m.text)}</p>
      <div class="modal-actions">
        <button class="btn btn-ghost" type="button" data-action="confirm-cancel">${esc(m.cancelLabel ?? this.tr('common.cancel'))}</button>
        <button class="btn ${m.danger ? 'btn-danger' : 'btn-primary'}" type="button" data-action="confirm-ok">${esc(m.confirmLabel ?? this.tr('common.confirm'))}</button>
      </div>`);
  }

  private tplAttempt(m: Extract<Modal, { type: 'attempt' }>): string {
    const letter = LEVELS[m.caveIndex]?.letter ?? 'A';
    return this.modalWrap(`
      <h2 class="modal-title">${esc(this.tr('attempt.title'))}</h2>
      <p class="modal-text">${esc(this.tr('attempt.text', { letter }))}</p>
      <div class="attempt-actions">
        <div class="attempt-row">
          <button class="btn btn-ghost" type="button" data-action="attempt-cancel">${esc(this.tr('attempt.cancel'))}</button>
          <button class="btn btn-secondary" type="button" data-action="attempt-restart">${esc(this.tr('attempt.restart'))}</button>
        </div>
        <button class="btn btn-primary attempt-resume" type="button" data-action="attempt-resume">${esc(this.tr('attempt.resume'))}</button>
      </div>`);
  }

  private tplPause(): string {
    return this.modalWrap(`
      <h2 class="modal-title">${esc(this.tr('pause.title'))}</h2>
      <div class="pause-stack">
        <button class="btn btn-primary" type="button" data-action="pause-resume">${esc(this.tr('pause.resume'))}</button>
        <button class="btn btn-secondary" type="button" data-action="pause-restart">${esc(this.tr('pause.restart'))}</button>
        <button class="btn btn-ghost" type="button" data-action="pause-menu">${esc(this.tr('pause.mainMenu'))}</button>
        <button class="btn btn-secondary" type="button" data-action="pause-settings">${esc(this.tr('pause.settings'))}</button>
      </div>
      <p class="modal-hint">${esc(this.tr('pause.hint'))}</p>`);
  }

  private tplReset(): string {
    return this.modalWrap(`
      <h2 class="modal-title">${esc(this.tr('caves.resetTitle'))}</h2>
      <p class="modal-text">${esc(this.tr('caves.resetText'))}</p>
      <div class="pause-stack">
        <button class="btn btn-danger" type="button" data-action="reset-current">${esc(this.tr('caves.resetCurrent'))}</button>
        <button class="btn btn-danger" type="button" data-action="reset-all">${esc(this.tr('caves.resetAll'))}</button>
        <button class="btn btn-ghost" type="button" data-action="reset-cancel">${esc(this.tr('common.cancel'))}</button>
      </div>`);
  }

  private tplWin(m: Extract<Modal, { type: 'win' }>): string {
    return this.modalWrap(`
      <div class="win-icon">✦</div>
      <h2 class="modal-title win-title">${esc(this.tr('game.winTitle'))}</h2>
      <p class="win-line">${esc(this.tr('game.winScore', { score: formatNumber(m.score, this.lang) }))}</p>
      <p class="win-line bonus">${esc(this.tr('game.winBonus', { bonus: formatNumber(m.bonus, this.lang) }))}</p>
      <p class="modal-hint">${esc(m.nextLetter ? this.tr('game.winNext') : this.tr('game.campaignComplete'))}</p>`, 'win-modal');
  }

  private tplLifeLost(m: Extract<Modal, { type: 'lifeLost' }>): string {
    return this.modalWrap(`
      <h2 class="modal-title danger-title">${esc(this.tr('game.lifeLost'))}</h2>
      <p class="modal-text">${esc(this.tr(`game.reason.${m.reason}`))}</p>
      <p class="modal-hint">${esc(this.tr('game.lifeLostReason', { lives: m.lives }))}</p>`, 'center-modal');
  }

  private tplGameOver(): string {
    return this.modalWrap(`
      <h2 class="modal-title danger-title">${esc(this.tr('game.gameOver'))}</h2>
      <p class="modal-text">${esc(this.tr('game.gameOverText'))}</p>
      <div class="modal-actions">
        <button class="btn btn-primary" type="button" data-action="gameover-retry">${esc(this.tr('game.tryAgain'))}</button>
        <button class="btn btn-ghost" type="button" data-action="gameover-menu">${esc(this.tr('game.mainMenu'))}</button>
      </div>`);
  }

  private tplCampaign(): string {
    const prog = this.prog();
    return this.modalWrap(`
      <div class="win-icon">★</div>
      <h2 class="modal-title win-title">${esc(this.tr('game.winFinalTitle'))}</h2>
      <p class="modal-text">${esc(this.tr('game.winFinalText', { difficulty: difficultyName(this.lang, this.save.selectedDifficulty), score: formatNumber(prog.score, this.lang) }))}</p>
      <div class="modal-actions">
        <button class="btn btn-ghost" type="button" data-action="campaign-menu">${esc(this.tr('game.mainMenu'))}</button>
        <button class="btn btn-primary" type="button" data-action="campaign-caves">${esc(this.tr('menu.caveSelect'))}</button>
      </div>`);
  }

  private tplAbout(): string {
    return this.modalWrap(`
      <div class="modal-head"><h2 class="modal-title">${esc(this.tr('about.title'))}</h2><button class="icon-btn" type="button" data-action="about-close" aria-label="${esc(this.tr('common.close'))}">✕</button></div>
      <div class="about-body">
        <p>${esc(this.tr('about.p1'))}</p>
        <p>${esc(this.tr('about.p2'))}</p>
        <p>${esc(this.tr('about.p3'))}</p>
        <p>${esc(this.tr('about.p4'))}</p>
        <h3>${esc(this.tr('about.creditsTitle'))}</h3>
        <p>${esc(this.tr('about.credits'))}</p>
        <h3>${esc(this.tr('about.techTitle'))}</h3>
        <p>${esc(this.tr('about.tech'))}</p>
        <h3>${esc(this.tr('about.rightsTitle'))}</h3>
        <p>${esc(this.tr('about.rights'))}</p>
        <p class="about-version">${esc(this.tr('about.versionLabel'))}: ${esc(this.tr('about.version'))}</p>
      </div>
      <div class="modal-actions">
        <button class="btn btn-primary" type="button" data-action="about-close">${esc(this.tr('about.close'))}</button>
      </div>`, 'wide-modal about-modal');
  }

  private tplInstallHelp(m: Extract<Modal, { type: 'installHelp' }>): string {
    const ios = m.kind === 'ios';
    return this.modalWrap(`
      <h2 class="modal-title">${esc(this.tr(ios ? 'install.helpTitle' : 'install.helpBrowserTitle'))}</h2>
      <p class="modal-text">${esc(this.tr(ios ? 'install.helpText' : 'install.helpBrowserText'))}</p>
      <div class="modal-actions center">
        <button class="btn btn-primary" type="button" data-action="install-help-close">${esc(this.tr('install.gotIt'))}</button>
      </div>`);
  }

  private tplSettings(): string {
    const s = this.save.settings;
    const fs = this.isFullscreen();
    const keyRow = (dir: DirName, labelKey: string): string => {
      const keys = s.keys[dir];
      const capture = this.keyCapture === dir;
      return `<div class="key-row">
        <span class="key-label">${esc(this.tr(labelKey))}</span>
        <span class="key-caps">${keys.map((k) => `<kbd>${esc(keyLabel(k))}</kbd>`).join('')}</span>
        <button class="btn btn-small ${capture ? 'btn-primary' : 'btn-secondary'}" type="button" data-action="keys-change" data-dir="${dir}">${capture ? esc(this.tr('settings.pressKey')) : esc(this.tr('settings.changeKey'))}</button>
      </div>`;
    };
    const quality = s.quality;
    const qOpt = (v: Quality, key: string): string => `<option value="${v}" ${quality === v ? 'selected' : ''}>${esc(this.tr(key))}</option>`;
        return this.modalWrap(`
      <div class="modal-head"><h2 class="modal-title">${esc(this.tr('settings.title'))}</h2><button class="icon-btn" type="button" data-action="settings-close" aria-label="${esc(this.tr('common.close'))}">✕</button></div>
      <div class="settings-body settings-body--two">
        <section class="set-section">
          <h3>${esc(this.tr('settings.sound'))}</h3>
          <label class="set-row"><span>${esc(this.tr('settings.musicOn'))}</span><input type="checkbox" id="set-music" data-setting="music" ${s.music ? 'checked' : ''}></label>
          <label class="set-row"><span>${esc(this.tr('settings.musicVolume'))}</span><span class="range-wrap"><input type="range" id="set-music-volume" data-setting="musicVolume" min="0" max="100" step="1" value="${Math.round(s.musicVolume * 100)}"><span class="range-val" id="set-music-volume-val">${Math.round(s.musicVolume * 100)}%</span></span></label>
          <label class="set-row"><span>${esc(this.tr('settings.sfx'))}</span><input type="checkbox" id="set-sfx" data-setting="sfx" ${s.sfx ? 'checked' : ''}></label>
          <label class="set-row"><span>${esc(this.tr('settings.volume'))}</span><span class="range-wrap"><input type="range" id="set-volume" data-setting="volume" min="0" max="100" step="5" value="${s.volume}"><span class="range-val" id="set-volume-val">${s.volume}%</span></span></label>
        </section>
        <section class="set-section">
          <h3>${esc(this.tr('settings.display'))}</h3>
            <label class="set-row"><span>${esc(this.tr('settings.zoom'))}</span><span class="range-wrap"><input type="range" id="set-zoom" data-setting="zoom" min="60" max="150" step="5" value="${Math.round(s.zoom * 100)}"><span class="range-val" id="set-zoom-val">${Math.round(s.zoom * 100)}%</span></span></label>
            <div class="set-row"><span>${esc(this.tr('settings.fullscreen'))}</span><button class="btn btn-secondary btn-small" type="button" id="settings-fs-btn" data-action="settings-fs">${esc(this.tr(fs ? 'hud.fullscreenExit' : 'hud.fullscreenEnter'))}</button></div>
            <label class="set-row"><span>${esc(this.tr('settings.quality'))}</span><select id="set-quality" data-setting="quality">${qOpt('auto', 'settings.qualityAuto')}${qOpt('low', 'settings.qualityLow')}${qOpt('medium', 'settings.qualityMedium')}${qOpt('high', 'settings.qualityHigh')}</select></label>
            <label class="set-row"><span>${esc(this.tr('settings.smoothMotion'))}</span><input type="checkbox" id="set-smooth" data-setting="smoothMotion" ${s.smoothMotion ? 'checked' : ''}></label>
            <div class="set-row"><span>${esc(this.tr('settings.language'))}</span><span class="lang-btns"><button class="btn btn-small ${this.lang === 'ru' ? 'btn-primary' : 'btn-secondary'}" type="button" data-action="settings-lang" data-lang="ru">${esc(this.tr('settings.languageRu'))}</button><button class="btn btn-small ${this.lang === 'en' ? 'btn-primary' : 'btn-secondary'}" type="button" data-action="settings-lang" data-lang="en">${esc(this.tr('settings.languageEn'))}</button></span></div>
            <p class="set-note">${esc(this.tr('settings.note'))}</p>
          </section>
          <section class="set-section">
            <h3>${esc(this.tr('settings.keys'))}</h3>
            <p class="set-note">${esc(this.tr('settings.keysHint'))}</p>
            <div class="keys-list">
              ${keyRow('up', 'settings.keyUp')}
              ${keyRow('down', 'settings.keyDown')}
              ${keyRow('left', 'settings.keyLeft')}
              ${keyRow('right', 'settings.keyRight')}
            </div>
            ${this.settingsMsg ? `<p class="settings-msg" role="alert">${esc(this.settingsMsg)}</p>` : ''}
            <button class="btn btn-secondary btn-small" type="button" data-action="keys-reset">${esc(this.tr('settings.resetKeys'))}</button>
          </section>
          <section class="set-section">
            <h3>${esc(this.tr('settings.app'))}</h3>
            <div class="set-row"><span>${esc(this.tr('settings.install'))}</span><button class="btn btn-secondary btn-small" type="button" data-action="settings-install" data-install-app>${esc(this.tr('menu.install'))}</button></div>
            <p class="set-note" id="settings-install-note"></p>
          </section>
      </div>
      <div class="modal-actions">
        <button class="btn btn-primary" type="button" data-action="settings-close">${esc(this.tr('settings.close'))}</button>
      </div>`, 'wide-modal settings-modal');
  }

  // ---------- DOM events ----------

  private bindGlobalEvents(): void {
    window.addEventListener('resize', () => {
      this.renderer.resize();
      if (this.screen === 'caves') this.paintCaveThumbs();
    });
    document.addEventListener('fullscreenchange', () => {
      this.updateFullscreenButtons();
    });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.screen === 'game' && this.sim && this.sim.status === 'playing' && !this.paused) {
        this.pauseGame();
      } else if (document.hidden) {
        this.saveAttempt();
      }
    });
    window.addEventListener('blur', () => {
      if (this.screen === 'game' && this.sim && this.sim.status === 'playing' && !this.paused) {
        this.pauseGame();
      }
    });
    window.addEventListener('keydown', (e) => this.onKeyDown(e));
    window.addEventListener('keyup', (e) => {
      this.input.keyUp(e.code);
    });
    const ui = document.getElementById('ui');
    ui?.addEventListener('click', (e) => this.onUiClick(e));
    ui?.addEventListener('input', (e) => this.onUiInput(e));
    ui?.addEventListener('change', (e) => this.onUiChange(e));
    // unlock audio on the first pointer interaction anywhere
    window.addEventListener('pointerdown', () => this.unlockAudio(), { once: false });
  }

  private onKeyDown(e: KeyboardEvent): void {
    const code = e.code;
    // Key rebinding capture mode
    if (this.keyCapture) {
      if (code === 'Escape') {
        this.keyCapture = null;
        this.settingsMsg = '';
        this.renderUI();
        return;
      }
      e.preventDefault();
      if (e.repeat) return;
      this.assignKey(this.keyCapture, code);
      return;
    }
    const inUiNav = this.screen !== 'game' || !!this.modal;
    const active = document.activeElement as HTMLElement | null;
    const activeInput = active && active.tagName === 'INPUT' ? (active as HTMLInputElement) : null;
    const activeIsRange = !!activeInput && activeInput.type === 'range';
    const activeIsSelect = !!active && active.tagName === 'SELECT';
    const inTextInput =
      !!active &&
      ((!!activeInput && !['checkbox', 'radio', 'range', 'button', 'submit'].includes(activeInput.type)) ||
        active.tagName === 'TEXTAREA' ||
        active.isContentEditable);

    // Unified keyboard navigation for menus and modal dialogs. Arrow keys move
    // focus in all four directions; Enter/Space activate the focused item.
    // Text inputs and native range/select controls keep their own key behaviour.
    if (inUiNav && !inTextInput) {
      if (code === 'ArrowUp' || code === 'ArrowDown' || code === 'ArrowLeft' || code === 'ArrowRight') {
        // A focused range slider or closed select uses Left/Right natively to
        // change its value; Up/Down still move focus out of it.
        if ((activeIsRange || activeIsSelect) && (code === 'ArrowLeft' || code === 'ArrowRight')) {
          return;
        }
        e.preventDefault();
        if (e.repeat) return;
        const direction =
          code === 'ArrowUp' ? 'up' : code === 'ArrowDown' ? 'down' : code === 'ArrowLeft' ? 'left' : 'right';
        this.moveFocusByDirection(direction);
        return;
      }
      if (code === 'Enter' || code === 'Space') {
        // Let the browser open a focused select natively.
        if (activeIsSelect) return;
        e.preventDefault();
        if (e.repeat) return;
        if (active && typeof active.click === 'function') {
          const tag = active.tagName;
          const isCheckbox = !!activeInput && (activeInput.type === 'checkbox' || activeInput.type === 'radio');
          const isAction =
            tag === 'BUTTON' ||
            tag === 'A' ||
            active.getAttribute('role') === 'button' ||
            active.classList.contains('cave-card') ||
            active.classList.contains('diff-btn') ||
            active.classList.contains('lang-btn') ||
            isCheckbox;
          if (isAction) {
            active.click();
            return;
          }
        }
        const items = this.navigableElements();
        if (items.length > 0) {
          items[0].focus();
          items[0].click();
        }
        return;
      }
    }

    if (code === 'Space') {
      // Space is the only pause key and never scrolls the page during play
      if (this.countdown !== null) return;
      if (this.screen === 'game' && this.sim) {
        e.preventDefault();
        if (e.repeat) return;
        if (this.modal?.type === 'pause') this.resumeGame();
        else if (!this.modal && this.sim.status === 'playing' && !this.paused) this.pauseGame();
        return;
      }
    }
    if (this.screen === 'game' && this.sim && !this.modal && !this.paused && this.countdown === null) {
      this.unlockAudio();
      const isGame = this.input.isGameCode(code);
      if (this.input.keyDown(code, e.repeat) || isGame) {
        if (code.startsWith('Arrow') || code === 'Space') e.preventDefault();
        // Reflect a queued turn immediately in Rockford's facing so the turn
        // reads as responsive even before the next logic tick moves him.
        const queued = this.input.pendingTurnDir();
        if (queued !== null && this.sim && this.sim.status === 'playing') {
          this.sim.pdir = queued;
        }
      }
    }
    // Escape is intentionally never intercepted: it keeps the browser fullscreen exit behaviour.
  }

  private assignKey(dir: DirName, code: string): void {
    if (isReservedKey(code)) {
      this.settingsMsg = this.tr('settings.keyReserved');
      this.renderUI();
      return;
    }
    // duplicate check across the other three directions
    for (const other of ['up', 'down', 'left', 'right'] as const) {
      if (other !== dir && this.save.settings.keys[other].includes(code)) {
        this.settingsMsg = this.tr('settings.keyDuplicate');
        this.renderUI();
        return;
      }
    }
    this.save.settings.keys[dir] = [code];
    this.keyCapture = null;
    this.settingsMsg = '';
    this.applySettingsToSystems();
    this.persist();
    this.renderUI();
    sfx.play('ui');
  }

  private openConfirm(title: string, text: string, okAction: string, opts: { confirmLabel?: string; danger?: boolean; okData?: string } = {}): void {
    this.modal = { type: 'confirm', title, text, okAction, confirmLabel: opts.confirmLabel, danger: opts.danger, okData: opts.okData };
    this.keyCapture = null;
    this.renderUI();
  }

  private onUiClick(e: Event): void {
    const target = (e.target as HTMLElement).closest<HTMLElement>('[data-action]');
    if (!target) return;
    const action = target.dataset.action;
    if (!action) return;
    this.unlockAudio();
    if (action !== 'keys-change') {
      // any click outside capture mode cancels pending key capture
      if (this.keyCapture) {
        this.keyCapture = null;
        this.settingsMsg = '';
      }
    }
    switch (action) {
      case 'first-run-ok':
        this.handleFirstRunOk();
        break;
      case 'loader-retry':
        this.runLoader();
        break;
      case 'menu-new': {
        const diffName = difficultyName(this.lang, this.save.selectedDifficulty);
        const prog = this.prog();
        const hasProgress = prog.score > 0 || prog.unlocked > 1 || prog.completed.some(Boolean) || prog.attempt !== null;
        if (hasProgress) {
          this.openConfirm(
            this.tr('menu.newGameConfirmTitle'),
            this.tr('menu.newGameConfirmText', { difficulty: diffName }),
            'do-new-game',
            { confirmLabel: this.tr('menu.newGame') }
          );
        } else {
          this.doNewGame();
        }
        break;
      }
      case 'do-new-game':
        this.doNewGame();
        break;
      case 'menu-continue': {
        const prog = this.prog();
        if (prog.attempt) {
          // offer both options: resume the saved attempt or restart the cave fresh
          this.modal = { type: 'attempt', caveIndex: prog.attempt.caveIndex };
          sfx.play('ui');
          this.renderUI();
        } else {
          this.startCave(prog.currentCave, true);
        }
        break;
      }
      case 'attempt-cancel':
        sfx.play('ui');
        this.modal = null;
        this.renderUI();
        break;
      case 'attempt-resume':
        sfx.play('ui');
        this.startCave(this.modal?.type === 'attempt' ? this.modal.caveIndex : this.prog().currentCave, false);
        break;
      case 'attempt-restart':
        sfx.play('ui');
        this.startCave(this.modal?.type === 'attempt' ? this.modal.caveIndex : this.prog().currentCave, true);
        break;
      case 'menu-caves':
        this.openCaves();
        break;
      case 'menu-diff': {
        const d = Number(target.dataset.d);
        if (d >= 1 && d <= DIFFICULTY_COUNT && d !== this.save.selectedDifficulty) {
          this.save.selectedDifficulty = d;
          this.persist();
          this.selectedCave = this.prog().currentCave;
          sfx.play('ui');
          this.renderUI();
        }
        break;
      }
      case 'menu-settings':
        this.modal = { type: 'settings' };
        this.settingsReturn = null;
        this.settingsMsg = '';
        this.keyCapture = null;
        this.input.setEnabled(false);
        this.renderUI();
        sfx.play('ui');
        break;
      case 'menu-about':
        this.modal = { type: 'about' };
        this.renderUI();
        sfx.play('ui');
        break;
      case 'menu-lang': {
        const l: Lang = target.dataset.lang === 'en' ? 'en' : 'ru';
        if (l !== this.lang) {
          this.setLang(l);
          sfx.play('ui');
        }
        break;
      }
      case 'menu-install': {
        sfx.play('ui');
        void requestInstall({
          showHelp: (kind) => {
            this.modal = { type: 'installHelp', kind };
            this.renderUI();
          },
        }).then((res) => {
          if (res === 'accepted') this.toast(this.tr('install.opened'));
          else if (res === 'dismissed') this.toast(this.tr('install.dismissed'));
          this.syncInstallButtons();
        });
        break;
      }
      case 'settings-install': {
        sfx.play('ui');
        void requestInstall({
          showHelp: (kind) => {
            this.modal = { type: 'installHelp', kind };
            this.renderUI();
          },
        }).then((res) => {
          if (res === 'accepted') this.toast(this.tr('install.opened'));
          else if (res === 'dismissed') this.toast(this.tr('install.dismissed'));
          this.syncInstallButtons();
        });
        break;
      }
      case 'install-help-close':
        this.modal = null;
        this.renderUI();
        sfx.play('ui');
        break;
      case 'about-close':
        this.modal = null;
        if (this.screen === 'game' && this.sim && !this.paused) this.input.setEnabled(true);
        this.renderUI();
        sfx.play('ui');
        break;
      case 'caves-card': {
        const idx = Number(target.dataset.index);
        if (Number.isInteger(idx) && idx >= 0 && idx < LEVELS.length) {
          this.selectedCave = idx;
          sfx.play('uiHover');
          this.renderUI();
        }
        break;
      }
      case 'caves-play': {
        const prog = this.prog();
        const sel = this.selectedCave;
        if (!(sel < prog.unlocked || prog.completed[sel])) break;
        sfx.play('ui');
        this.startCave(sel, true);
        break;
      }
      case 'caves-back':
        this.enterMenu();
        sfx.play('ui');
        break;
      case 'caves-reset':
        this.modal = { type: 'reset' };
        this.renderUI();
        sfx.play('ui');
        break;
      case 'reset-cancel':
        this.modal = null;
        this.renderUI();
        break;
      case 'reset-current': {
        const diffName = difficultyName(this.lang, this.save.selectedDifficulty);
        this.openConfirm(
          this.tr('caves.resetConfirmTitle'),
          this.tr('caves.resetConfirmCurrent', { difficulty: diffName }),
          'do-reset-current',
          { confirmLabel: this.tr('caves.resetProgress'), danger: true }
        );
        break;
      }
      case 'reset-all':
        this.openConfirm(
          this.tr('caves.resetConfirmTitle'),
          this.tr('caves.resetConfirmAll'),
          'do-reset-all',
          { confirmLabel: this.tr('caves.resetProgress'), danger: true }
        );
        break;
      case 'do-reset-current': {
        const key = String(this.save.selectedDifficulty);
        this.save.progress[key] = defaultProgress();
        this.selectedCave = 0;
        this.modal = null;
        this.persist();
        this.toast(this.tr('caves.resetDone'));
        this.renderUI();
        sfx.play('ui');
        break;
      }
      case 'do-reset-all': {
        for (let d = 1; d <= DIFFICULTY_COUNT; d++) this.save.progress[String(d)] = defaultProgress();
        this.selectedCave = 0;
        this.modal = null;
        this.persist();
        this.toast(this.tr('caves.resetDone'));
        this.renderUI();
        sfx.play('ui');
        break;
      }
      case 'pause-resume':
        this.resumeGame();
        break;
      case 'pause-settings':
        this.settingsReturn = 'pause';
        this.settingsMsg = '';
        this.keyCapture = null;
        this.modal = { type: 'settings' };
        this.renderUI();
        sfx.play('ui');
        break;
      case 'pause-restart':
        this.openConfirm(
          this.tr('pause.restartConfirmTitle'),
          this.tr('pause.restartConfirmText'),
          'do-restart-cave',
          { confirmLabel: this.tr('pause.restart'), danger: true }
        );
        break;
      case 'do-restart-cave':
        sfx.play('ui');
        this.startCave(this.caveIndex, true);
        break;
      case 'pause-menu':
        this.openConfirm(
          this.tr('pause.menuConfirmTitle'),
          this.tr('pause.menuConfirmText'),
          'do-pause-menu',
          { confirmLabel: this.tr('pause.mainMenu') }
        );
        break;
      case 'do-pause-menu':
        this.saveAttempt();
        this.paused = false;
        this.enterMenu();
        sfx.play('ui');
        break;
      case 'confirm-cancel':
        sfx.play('ui');
        if (this.modal?.type === 'confirm') {
          // go back to the right previous modal
          if (this.modal.okAction === 'do-restart-cave' || this.modal.okAction === 'do-pause-menu') this.modal = { type: 'pause' };
          else if (this.modal.okAction === 'do-reset-current' || this.modal.okAction === 'do-reset-all') this.modal = { type: 'reset' };
          else {
            this.modal = null;
            if (this.screen === 'game' && this.sim && !this.paused) this.input.setEnabled(true);
          }
          this.renderUI();
        }
        break;
      case 'confirm-ok': {
        if (this.modal?.type !== 'confirm') break;
        const okAction = this.modal.okAction;
        this.modal = null;
        this.renderUI();
        const synth = { dataset: { action: okAction } } as unknown as HTMLElement;
        // dispatch internal action
        this.dispatchInternal(okAction);
        void synth;
        break;
      }
      case 'settings-close':
        this.closeSettings();
        break;
      case 'settings-fs':
        this.toggleFullscreen();
        break;
      case 'settings-lang': {
        const l = target.dataset.lang === 'en' ? 'en' : 'ru';
        this.setLang(l);
        break;
      }
      case 'keys-change': {
        const dir = target.dataset.dir as DirName | undefined;
        if (!dir) break;
        this.keyCapture = dir;
        this.settingsMsg = '';
        this.input.clear();
        this.renderUI();
        break;
      }
      case 'keys-reset':
        this.keyCapture = null;
        this.settingsMsg = '';
        this.save.settings.keys = cloneKeys(DEFAULT_KEYS);
        this.applySettingsToSystems();
        this.persist();
        this.renderUI();
        sfx.play('ui');
        break;
      case 'gameover-retry':
        sfx.play('ui');
        this.retryAfterGameOver();
        break;
      case 'gameover-menu':
        sfx.play('ui');
        this.enterMenu();
        break;
      case 'campaign-menu':
        sfx.play('ui');
        this.enterMenu();
        break;
      case 'campaign-caves':
        sfx.play('ui');
        this.openCaves();
        break;
      default:
        break;
    }
  }

  private dispatchInternal(action: string): void {
    switch (action) {
      case 'do-new-game':
        this.doNewGame();
        break;
      case 'do-restart-cave':
        sfx.play('ui');
        this.startCave(this.caveIndex, true);
        break;
      case 'do-pause-menu':
        this.saveAttempt();
        this.paused = false;
        this.enterMenu();
        break;
      case 'do-reset-current': {
        const key = String(this.save.selectedDifficulty);
        this.save.progress[key] = defaultProgress();
        this.selectedCave = 0;
        this.persist();
        this.toast(this.tr('caves.resetDone'));
        this.renderUI();
        break;
      }
      case 'do-reset-all': {
        for (let d = 1; d <= DIFFICULTY_COUNT; d++) this.save.progress[String(d)] = defaultProgress();
        this.selectedCave = 0;
        this.persist();
        this.toast(this.tr('caves.resetDone'));
        this.renderUI();
        break;
      }
      default:
        break;
    }
  }

  private doNewGame(): void {
    this.save.progress[String(this.save.selectedDifficulty)] = defaultProgress();
    this.persist();
    sfx.play('ui');
    this.startCave(0, true);
  }

  private closeSettings(): void {
    this.keyCapture = null;
    this.settingsMsg = '';
    sfx.play('ui');
    if (this.settingsReturn === 'pause' && this.screen === 'game' && this.sim) {
      this.settingsReturn = null;
      this.modal = { type: 'pause' };
    } else {
      this.modal = null;
      if (this.screen === 'game' && this.sim && !this.paused) this.input.setEnabled(true);
    }
    this.renderUI();
  }

  private onUiInput(e: Event): void {
    const el = e.target as HTMLInputElement;
    const setting = el.dataset.setting;
    if (!setting) return;
    if (setting === 'volume') {
      const v = Math.max(0, Math.min(100, Math.round(Number(el.value))));
      this.save.settings.volume = v;
      sfx.setVolume(v / 100);
      const val = document.getElementById('set-volume-val');
      if (val) val.textContent = `${v}%`;
      this.persist();
    } else if (setting === 'zoom') {
      const v = Math.max(60, Math.min(150, Math.round(Number(el.value)))) / 100;
      this.save.settings.zoom = v;
      const val = document.getElementById('set-zoom-val');
      if (val) val.textContent = `${Math.round(v * 100)}%`;
      this.persist();
    } else if (setting === 'musicVolume') {
      const v = Math.max(0, Math.min(100, Math.round(Number(el.value)))) / 100;
      this.save.settings.musicVolume = v;
      this.music.setVolume(v);
      const val = document.getElementById('set-music-volume-val');
      if (val) val.textContent = `${Math.round(v * 100)}%`;
      this.persist();
    }
  }

  private onUiChange(e: Event): void {
    const el = e.target as HTMLInputElement | HTMLSelectElement;
    const setting = el.dataset.setting;
    if (!setting) return;
    if (setting === 'sfx') {
      const checked = (el as HTMLInputElement).checked;
      this.save.settings.sfx = checked;
      sfx.setEnabled(checked);
      if (checked) {
        this.unlockAudio();
        sfx.play('ui');
      }
      this.persist();
    } else if (setting === 'smoothMotion') {
      this.save.settings.smoothMotion = (el as HTMLInputElement).checked;
      this.persist();
    } else if (setting === 'music') {
      const checked = (el as HTMLInputElement).checked;
      this.save.settings.music = checked;
      this.save.settings.musicOn = checked;
      this.music.setEnabled(checked);
      this.persist();
      this.updateMusicButton();
    } else if (setting === 'quality') {
      const v = (el as HTMLSelectElement).value as Quality;
      if (v === 'auto' || v === 'low' || v === 'medium' || v === 'high') {
        this.save.settings.quality = v;
        this.persist();
      }
    }
  }

  /**
   * Internal QA hook (not shown in the UI): replays a recorded input sequence through
   * the real simulation and the same win/life-loss handlers used by the live loop.
   * Returns the resulting simulation status.
   */
  debugReplay(actions: string): string {
    if (this.screen !== 'game' || !this.sim || this.paused) return 'not-in-game';
    const dirMap: Record<string, number> = { U: 0, R: 1, D: 2, L: 3 };
    const sim = this.sim;
    for (const ch of actions) {
      if (sim.status !== 'playing') break;
      const d = dirMap[ch];
      if (d === undefined) return 'bad-action';
      stepSim(sim, d as 0 | 1 | 2 | 3);
      this.moving = true;
      this.processEvents();
      if (sim.status === 'playing') {
        this.checkExtraLives(this.prog().score + sim.score);
      }
    }
    this.accumulator = 0;
    if (sim.status === 'won') this.handleWin();
    else if (sim.status === 'dead') this.handleLifeLoss(sim.deathReason ?? 'boulder');
    else if (sim.status === 'timeup') this.handleLifeLoss('time');
    else this.updateHudForce();
    return sim.status;
  }

  /** Internal QA hook: use the real keyboard handler path (for input tests). */
  debugPressDirection(dir: 'up' | 'down' | 'left' | 'right'): void {
    const key = this.save.settings.keys[dir][0];
    if (!key) return;
    this.onKeyDown(new KeyboardEvent('keydown', { code: key, bubbles: true }));
    window.dispatchEvent(new KeyboardEvent('keyup', { code: key }));
  }

  /** Internal hooks for QA tooling; not exposed in the UI. */
  debugState(): Record<string, unknown> {
    return {
      screen: this.screen,
      modal: this.modal?.type ?? null,
      lang: this.lang,
      difficulty: this.save.selectedDifficulty,
      caveIndex: this.caveIndex,
      paused: this.paused,
      countdown: this.countdown,
      countdownRemaining: this.countdown,
      countdownActive: this.countdown !== null,
      lives: this.prog().lives,
      score: this.prog().score,
      unlocked: this.prog().unlocked,
      completed: this.prog().completed,
      simStatus: this.sim?.status ?? null,
      simScore: this.sim?.score ?? 0,
      simTicksLeft: this.sim?.ticksLeft ?? 0,
      simTick: this.sim?.tick ?? 0,
      energy: this.sim ? { px: this.sim.px, py: this.sim.py, collected: this.sim.collected, required: this.sim.required } : null,
      settings: this.save.settings,
      camera: this.renderer.debugCamera(),
      particles: this.renderer.debugParticles(),
      moving: this.renderer.debugMoving(),
      notice: {
        shown: this.noticeActive,
        text: document.getElementById('game-notice')?.textContent ?? '',
      },
      firstVisitDone: this.save.firstVisitDone,
    };
  }
}

