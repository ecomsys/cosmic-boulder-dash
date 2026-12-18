/**
 * Single source of truth for PWA installation, adapted from Cosmic Chess and
 * Cosmic Draughts.
 *
 * - The buttons stay visible until the app is installed (or already runs
 *   standalone), even when no prompt event has arrived yet.
 * - Chromium browsers: when the browser fires `beforeinstallprompt`, a click
 *   runs the real system install dialog; without the event, a click shows
 *   browser-menu instructions instead.
 * - iOS / iPadOS Safari has no such event: a click shows short "Add to Home
 *   Screen" instructions instead.
 * - A standalone launch or a completed `appinstalled` hides the buttons.
 */

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

declare global {
  interface Window {
    __cosmicInstallPrompt?: BeforeInstallPromptEvent | null;
  }
}

let deferredPrompt: BeforeInstallPromptEvent | null = null;
let installed = false;
const listeners = new Set<(visible: boolean) => void>();

/** True when the app was launched as an installed PWA, not as a browser tab. */
export function isStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  if (window.matchMedia?.('(display-mode: standalone)').matches) return true;
  if (window.matchMedia?.('(display-mode: minimal-ui)').matches) return true;
  return Boolean((window.navigator as Navigator & { standalone?: boolean }).standalone);
}

function isIosSafari(): boolean {
  const ua = window.navigator.userAgent || '';
  const iOsDevice = /iPad|iPhone|iPod/.test(ua);
  const iPadOs = ua.includes('Macintosh') && 'ontouchend' in document;
  const crios = /CriOS|FxiOS|EdgiOS|OPiOS/.test(ua);
  return (iOsDevice || iPadOs) && !crios;
}

function canShow(): boolean {
  return !installed && !isStandalone();
}

function emit(): void {
  for (const fn of listeners) {
    try {
      fn(canShow());
    } catch {
      /* a broken listener must not break install handling */
    }
  }
}

export function bindInstallPrompt({ onAvailable }: { onAvailable?: (visible: boolean) => void } = {}): void {
  const notify = (visible: boolean): void => {
    onAvailable?.(visible);
    emit();
  };
  // Adopt an event captured before this module loaded (inline script in
  // index.html). Chrome fires the event once per page load.
  if (window.__cosmicInstallPrompt && !deferredPrompt) {
    deferredPrompt = window.__cosmicInstallPrompt;
    window.__cosmicInstallPrompt = null;
  }
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    deferredPrompt = event as BeforeInstallPromptEvent;
    notify(canShow());
  });
  window.addEventListener('appinstalled', () => {
    installed = true;
    deferredPrompt = null;
    notify(false);
  });
  for (const query of ['(display-mode: standalone)', '(display-mode: minimal-ui)']) {
    const mq = window.matchMedia?.(query);
    if (!mq) continue;
    const onModeChange = (): void => emit();
    if (typeof mq.addEventListener === 'function') mq.addEventListener('change', onModeChange);
    else if (typeof mq.addListener === 'function') mq.addListener(onModeChange);
  }
  notify(canShow());
}

export function onInstallAvailability(fn: (visible: boolean) => void): () => void {
  listeners.add(fn);
  fn(canShow());
  return () => {
    listeners.delete(fn);
  };
}

/** Run the install action from a user click. */
export async function requestInstall({
  showHelp,
}: { showHelp?: (kind: 'ios' | 'browser') => void } = {}): Promise<'accepted' | 'dismissed' | 'help' | 'unavailable'> {
  if (installed || isStandalone()) return 'unavailable';
  if (deferredPrompt) {
    const promptEvent = deferredPrompt;
    deferredPrompt = null;
    try {
      await promptEvent.prompt();
      const choice = await promptEvent.userChoice;
      if (choice?.outcome === 'accepted') {
        installed = true;
        emit();
        return 'accepted';
      }
      emit();
      return 'dismissed';
    } catch {
      emit();
      return 'unavailable';
    }
  }
  if (isIosSafari()) {
    showHelp?.('ios');
    return 'help';
  }
  showHelp?.('browser');
  return 'help';
}

export function installStatus(): {
  available: boolean;
  promptAvailable: boolean;
  ios: boolean;
  standalone: boolean;
  installed: boolean;
} {
  return {
    available: canShow(),
    promptAvailable: Boolean(deferredPrompt),
    ios: isIosSafari(),
    standalone: isStandalone(),
    installed,
  };
}
