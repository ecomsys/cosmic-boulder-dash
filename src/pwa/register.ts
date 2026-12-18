/**
 * Service worker registration.
 *
 * The worker itself is generated at build time by vite-plugin-pwa (Workbox),
 * so no registration logic is duplicated here. Registration is skipped in
 * `vite dev` because the plugin only emits the SW for production builds.
 * Updates poll hourly while the app stays open.
 */
import { registerSW } from 'virtual:pwa-register';

export type UpdateServiceWorker = (reloadPage?: boolean) => Promise<void>;

export function registerServiceWorker({
  onNeedRefresh,
  onOfflineReady,
}: {
  onNeedRefresh?: (update: UpdateServiceWorker) => void;
  onOfflineReady?: () => void;
} = {}): void {
  if (!('serviceWorker' in navigator)) return;
  if (import.meta.env.DEV) return;

  const updateSW = registerSW({
    immediate: true,
    onNeedRefresh() {
      onNeedRefresh?.(updateSW);
    },
    onOfflineReady() {
      onOfflineReady?.();
    },
    onRegisteredSW(_url, registration) {
      if (!registration) return;
      setInterval(() => registration.update().catch(() => undefined), 60 * 60 * 1000);
    },
  });
}
