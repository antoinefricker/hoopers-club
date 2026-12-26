import type { PathDisplay } from './use-path-display-context';
import { DEFAULT_PATH_DISPLAY, PATH_MODES } from './use-path-display-context';

/** Versioned, so a later shape of the value can leave this one behind. */
export const PATH_DISPLAY_STORAGE_KEY = 'hoopers-club:plays:path-display:v1';

const listeners = new Set<() => void>();
const notify = () => listeners.forEach((listener) => listener());

// What a storage that refuses to write cannot hold: the choice then lasts as long as the page.
let unsaved: PathDisplay | null = null;
let lastRaw: string | null | undefined;
let lastValue: PathDisplay = DEFAULT_PATH_DISPLAY;

function parse(raw: string | null): PathDisplay {
  if (raw === null) return DEFAULT_PATH_DISPLAY;

  try {
    const value: unknown = JSON.parse(raw);
    if (typeof value !== 'object' || value === null) return DEFAULT_PATH_DISPLAY;
    const { mode, handles } = value as Record<string, unknown>;

    return {
      mode: PATH_MODES.find((candidate) => candidate === mode) ?? DEFAULT_PATH_DISPLAY.mode,
      handles: typeof handles === 'boolean' ? handles : DEFAULT_PATH_DISPLAY.handles,
    };
  } catch {
    return DEFAULT_PATH_DISPLAY;
  }
}

/**
 * The remembered display, or the default when nothing valid is stored. Storage that is missing
 * or throws (private mode, a blocked cookie setting) is read as empty. The same object comes
 * back while the stored text is the same, which is what an external store's snapshot needs.
 */
export function readPathDisplay(): PathDisplay {
  if (unsaved !== null) return unsaved;

  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(PATH_DISPLAY_STORAGE_KEY);
  } catch {
    raw = null;
  }
  if (raw !== lastRaw) {
    lastRaw = raw;
    lastValue = parse(raw);
  }

  return lastValue;
}

/** What a page rendered on the server shows: no storage there, so the default. */
export const readServerPathDisplay = (): PathDisplay => DEFAULT_PATH_DISPLAY;

/** Remembers the display and tells whoever shows it, in this tab and, through storage events, in others. */
export function writePathDisplay(display: PathDisplay): void {
  try {
    window.localStorage.setItem(PATH_DISPLAY_STORAGE_KEY, JSON.stringify(display));
    unsaved = null;
  } catch {
    unsaved = display;
  }
  notify();
}

/** Forgets a choice a refusing storage could not keep. For tests. */
export function forgetUnsavedPathDisplay(): void {
  unsaved = null;
}

export function subscribePathDisplay(listener: () => void): () => void {
  listeners.add(listener);
  window.addEventListener('storage', listener);

  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', listener);
  };
}
