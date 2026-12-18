// Keyboard input: four directions with remappable keys, no gamepads.

import type { Bindings } from './save';
import { DIR, type Dir } from './game/tiles';

export type DirName = 'up' | 'down' | 'left' | 'right';
export const DIR_NAMES: DirName[] = ['up', 'right', 'down', 'left'];
export const DIR_OF_NAME: Record<DirName, Dir> = {
  up: DIR.UP,
  right: DIR.RIGHT,
  down: DIR.DOWN,
  left: DIR.LEFT,
};

const PREVENT_CODES = new Set([
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'Space',
]);

/** Keys that must never be used for movement (browser/system reserved or pause). */
export function isReservedKey(code: string): boolean {
  return code === 'Space' || code === 'Escape' || code === 'Tab' || code === 'F5' || code === 'F11' || code === 'F12' || code.startsWith('Meta') || code.startsWith('Alt') || code.startsWith('Control');
}

export function keyLabel(code: string): string {
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  if (code.startsWith('Numpad')) return 'Num ' + code.slice(6);
  switch (code) {
    case 'ArrowUp': return '↑';
    case 'ArrowDown': return '↓';
    case 'ArrowLeft': return '←';
    case 'ArrowRight': return '→';
    case 'Space': return 'Space';
    case 'Comma': return ',';
    case 'Period': return '.';
    case 'Slash': return '/';
    case 'Semicolon': return ';';
    case 'Quote': return "'";
    case 'BracketLeft': return '[';
    case 'BracketRight': return ']';
    case 'Backslash': return '\\';
    case 'Minus': return '-';
    case 'Equal': return '=';
    default: return code;
  }
}

export class Input {
  private keys: Bindings;
  private heldDirs: Dir[] = [];
  /** Short taps queued for delivery on upcoming ticks (bounded to avoid stale buildup). */
  private buffer: Dir[] = [];
  /** A direction pressed while another direction is already held: delivered for one tick, then normal held input resumes. */
  private pendingTurn: Dir | null = null;
  private static readonly BUFFER_CAP = 4;
  private enabled = true;
  private capture: ((code: string) => void) | null = null;

  constructor(keys: Bindings) {
    this.keys = keys;
  }

  setKeys(keys: Bindings): void {
    this.keys = keys;
    this.clear();
  }

  setEnabled(v: boolean): void {
    this.enabled = v;
    if (!v) this.clear();
  }

  clear(): void {
    this.heldDirs = [];
    this.buffer = [];
    this.pendingTurn = null;
  }

  /** While set, the next keydown is passed to the callback instead of gameplay. */
  captureNextKey(cb: ((code: string) => void) | null): void {
    this.capture = cb;
    this.clear();
  }

  isCapturing(): boolean {
    return this.capture !== null;
  }

  dirOfCode(code: string): Dir | null {
    for (const name of DIR_NAMES) {
      if (this.keys[name].includes(code)) return DIR_OF_NAME[name];
    }
    return null;
  }

  isGameCode(code: string): boolean {
    return PREVENT_CODES.has(code) || this.dirOfCode(code) !== null;
  }

  /** Handle keydown; returns true when the listener should call preventDefault(). */
  keyDown(code: string, repeat: boolean): boolean {
    if (this.capture) {
      if (!repeat) {
        const cb = this.capture;
        this.capture = null;
        cb(code);
      }
      return true;
    }
    if (!this.enabled) return false;
    const dir = this.dirOfCode(code);
    if (dir === null) return false;
    if (!repeat) {
      const hadOtherHeld = this.heldDirs.length > 0 && !this.heldDirs.includes(dir);
      this.heldDirs = this.heldDirs.filter((d) => d !== dir);
      this.heldDirs.push(dir);
      if (hadOtherHeld) {
        // Turn buffering: remember a direction pressed while moving in another
        // direction so the turn can be taken on the next logic tick without
        // requiring the previous key to be released first.
        this.pendingTurn = dir;
      } else {
        // Buffer the tap so a release before the next logic tick is not lost.
        // A bounded queue preserves several rapid taps without unbounded buildup.
        if (this.buffer.length < Input.BUFFER_CAP) this.buffer.push(dir);
      }
    }
    return true;
  }

  keyUp(code: string): void {
    const dir = this.dirOfCode(code);
    if (dir === null) return;
    this.heldDirs = this.heldDirs.filter((d) => d !== dir);
    // Keep the buffered tap: it may still need to be delivered on the next tick.
  }

  /** Non-destructive view of the direction that would be delivered next. */
  peek(): Dir | null {
    if (!this.enabled) return null;
    // A buffered turn takes priority even after the held key is released,
    // so the queued turn is never lost from view.
    if (this.pendingTurn !== null) return this.pendingTurn;
    if (this.heldDirs.length) return this.heldDirs[this.heldDirs.length - 1];
    return this.buffer.length ? this.buffer[0] : null;
  }

  /** Read the currently queued turn (if any) without consuming it. */
  pendingTurnDir(): Dir | null {
    return this.pendingTurn;
  }

  /** Currently held direction only, without consuming any buffer. */
  held(): Dir | null {
    if (!this.enabled) return null;
    // A queued turn counts as "moving" for animation purposes, even when the
    // original held key has already been released.
    if (this.pendingTurn !== null) return this.pendingTurn;
    return this.heldDirs.length ? this.heldDirs[this.heldDirs.length - 1] : null;
  }

  /**
   * Direction for the next logic tick. While a key is held, that key wins and
   * any buffered taps are discarded (no phantom move after release). When
   * nothing is held, buffered short taps are delivered one per tick.
   * A buffered turn (pressed while another direction was held) is delivered
   * for a single tick before normal held input resumes.
   */
  current(): Dir | null {
    if (!this.enabled) return null;
    // A queued turn is delivered for a single tick as soon as possible, even
    // when the original held key has already been released: otherwise the turn
    // would be stranded and Rockford would miss the corner entirely.
    if (this.pendingTurn !== null) {
      const t = this.pendingTurn;
      this.pendingTurn = null;
      // Continuous input supersedes any stale buffered taps.
      this.buffer = [];
      return t;
    }
    if (this.heldDirs.length) {
      // Continuous input supersedes buffered taps.
      this.buffer = [];
      return this.heldDirs[this.heldDirs.length - 1];
    }
    if (this.buffer.length === 0) return null;
    return this.buffer.shift()!;
  }
}
