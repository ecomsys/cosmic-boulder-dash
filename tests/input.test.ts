import { describe, it, expect } from 'vitest';
import { Input, isReservedKey, keyLabel, DIR_OF_NAME } from '../src/input';
import { DEFAULT_KEYS, cloneKeys } from '../src/save';
import { DIR } from '../src/game/tiles';

describe('keyboard input', () => {
  it('uses arrows and WASD by default for the four directions', () => {
    const input = new Input(cloneKeys(DEFAULT_KEYS));
    expect(input.dirOfCode('ArrowUp')).toBe(DIR.UP);
    expect(input.dirOfCode('KeyW')).toBe(DIR.UP);
    expect(input.dirOfCode('ArrowRight')).toBe(DIR.RIGHT);
    expect(input.dirOfCode('KeyD')).toBe(DIR.RIGHT);
    expect(input.dirOfCode('ArrowDown')).toBe(DIR.DOWN);
    expect(input.dirOfCode('KeyS')).toBe(DIR.DOWN);
    expect(input.dirOfCode('ArrowLeft')).toBe(DIR.LEFT);
    expect(input.dirOfCode('KeyA')).toBe(DIR.LEFT);
    expect(input.dirOfCode('KeyQ')).toBeNull();
  });

  it('reveals the most recently pressed held direction and falls back on key up', () => {
    const input = new Input(cloneKeys(DEFAULT_KEYS));
    input.keyDown('ArrowRight', false);
    expect(input.current()).toBe(DIR.RIGHT);
    input.keyDown('ArrowUp', false);
    expect(input.current()).toBe(DIR.UP);
    input.keyUp('ArrowUp');
    expect(input.current()).toBe(DIR.RIGHT);
    input.keyUp('ArrowRight');
    expect(input.current()).toBeNull();
  });

  it('auto-repeat does not reorder held directions', () => {
    const input = new Input(cloneKeys(DEFAULT_KEYS));
    input.keyDown('ArrowRight', false);
    input.keyDown('ArrowUp', false);
    input.keyDown('ArrowRight', true); // repeat event ignored
    expect(input.current()).toBe(DIR.UP);
  });

  it('ignores input when disabled and clears held keys when disabled', () => {
    const input = new Input(cloneKeys(DEFAULT_KEYS));
    input.keyDown('ArrowRight', false);
    input.setEnabled(false);
    expect(input.current()).toBeNull();
    input.keyDown('KeyW', false);
    expect(input.current()).toBeNull();
    input.setEnabled(true);
    input.keyDown('KeyW', false);
    expect(input.current()).toBe(DIR.UP);
  });

  it('supports remapped bindings and reset to defaults', () => {
    const keys = cloneKeys(DEFAULT_KEYS);
    keys.up = ['KeyI'];
    const input = new Input(keys);
    expect(input.dirOfCode('ArrowUp')).toBeNull();
    expect(input.dirOfCode('KeyI')).toBe(DIR.UP);
    input.setKeys(cloneKeys(DEFAULT_KEYS));
    expect(input.dirOfCode('KeyI')).toBeNull();
    expect(input.dirOfCode('ArrowUp')).toBe(DIR.UP);
  });

  it('reserves Space and Escape and never maps them to a direction', () => {
    expect(isReservedKey('Space')).toBe(true);
    expect(isReservedKey('Escape')).toBe(true);
    expect(isReservedKey('KeyX')).toBe(false);
    expect(isReservedKey('ArrowUp')).toBe(false);
    expect(DIR_OF_NAME.up).toBe(DIR.UP);
    expect(DIR_OF_NAME.down).toBe(DIR.DOWN);
    expect(DIR_OF_NAME.left).toBe(DIR.LEFT);
    expect(DIR_OF_NAME.right).toBe(DIR.RIGHT);
  });

  it('captures the next key for rebinding', () => {
    const input = new Input(cloneKeys(DEFAULT_KEYS));
    let captured: string | null = null;
    input.captureNextKey((code) => {
      captured = code;
    });
    expect(input.isCapturing()).toBe(true);
    expect(input.keyDown('KeyI', false)).toBe(true);
    expect(captured).toBe('KeyI');
    expect(input.isCapturing()).toBe(false);
    expect(input.current()).toBeNull(); // captured key was not treated as a movement
  });

  it('maps key codes to readable labels', () => {
    expect(keyLabel('ArrowUp')).toBe('↑');
    expect(keyLabel('KeyW')).toBe('W');
    expect(keyLabel('Space')).toBe('Space');
    expect(keyLabel('Digit1')).toBe('1');
  });
});
