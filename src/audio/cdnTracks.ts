// Centralized soundtrack playlist from the shared cosmic-game-assets CDN.
// The game keeps no local copy of the track list: it imports the library's
// own `CDN_TRACKS` export.

export const CDN_TRACKS_URL =
  'https://cdn.jsdelivr.net/gh/ecomsys/cosmic-game-assets@v1.0.0/exports/cdn-tracks.js';

let cached: string[] | null = null;

export async function loadCdnTracks(importer?: (url: string) => Promise<unknown>): Promise<string[]> {
  if (cached) return cached.slice();
  // Avoid noisy failed network requests (and console errors) while offline.
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return [];
  const load = importer || ((url: string) => import(/* @vite-ignore */ url));
  try {
    const mod = (await load(CDN_TRACKS_URL)) as { CDN_TRACKS?: unknown } | null;
    const tracks = mod && Array.isArray(mod.CDN_TRACKS) ? mod.CDN_TRACKS : [];
    cached = tracks.filter((url): url is string => typeof url === 'string' && url.length > 0);
  } catch {
    cached = null;
    return [];
  }
  return cached.slice();
}

export function resetCdnTracksCache(): void {
  cached = null;
}
