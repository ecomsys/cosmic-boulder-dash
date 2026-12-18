import { App } from './app';
import { getLocale, onLocaleChange, t } from './i18n';
import { registerServiceWorker, type UpdateServiceWorker } from './pwa/register';

declare global {
  interface Window {
    __CBD_APP__?: App;
  }
}

function showFatal(err: unknown): void {
  const el = document.getElementById('fatal-error');
  if (el) {
    el.classList.remove('hidden');
    el.textContent = err instanceof Error ? err.message : String(err);
  } else {
    console.error(err);
  }
}

/** Persistent top banner for a waiting service worker update, like Cosmic Chess. */
function showUpdateBanner(update: UpdateServiceWorker): void {
  const banner = document.createElement('div');
  banner.className = 'pwa-update-banner';
  banner.setAttribute('role', 'status');
  const text = document.createElement('span');
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'btn btn-small btn-primary';
  const refreshText = (): void => {
    text.textContent = t(getLocale(), 'pwa.update');
    button.textContent = t(getLocale(), 'pwa.reload');
  };
  refreshText();
  const off = onLocaleChange(refreshText);
  button.addEventListener('click', () => {
    off();
    void update(true);
  });
  banner.append(text, button);
  document.body.appendChild(banner);
}

try {
  const app = new App();
  window.__CBD_APP__ = app;
  registerServiceWorker({
    onNeedRefresh(update) {
      showUpdateBanner(update);
    },
    onOfflineReady() {
      app.toast(t(getLocale(), 'pwa.offlineReady'));
    },
  });
} catch (err) {
  console.error('Cosmic Boulder Dash failed to start:', err);
  showFatal(err);
}
