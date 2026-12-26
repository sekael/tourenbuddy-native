import { useEffect } from 'react';
import { AppState, Platform } from 'react-native';

import { sessionUser } from '@/core/auth/session-user';
import { createLogger } from '@/core/logging/logger';
import { useLatest } from '@/core/use-latest';

import { draftStorage } from './storage';

/**
 * Unsaved forms kept across a restart (#40, the owner's decision: draft restore). A form that is
 * open says what it would lose (`useKeptDraft`); a moment after it changes, and when the app leaves
 * the foreground or the web page is reloaded or closed, the newest open form's values are written to
 * the device for the signed-in user (the moment after: an app ended at once after leaving it never
 * hears that it left). After a restart the shell takes the kept draft
 * (`takeKeptDraft`), hands it over (`handOver`) and opens its form, which picks it up
 * (`claimRestored`). A form closed the normal way (saved, cancelled, left) drops its kept copy, a
 * kept draft is someone else's or older than a day is dropped unread, and only one is kept: one
 * form is open at a time.
 *
 * Plain values only (JSON): a file picked but not uploaded is not kept, and dates come back as
 * strings for the form to revive.
 */
export type KeptDraft<T = unknown> = { kind: string; userId: string; savedAt: number; value: T };

const KEY = 'kept-draft';
/** A draft older than this is not brought back. */
export const KEPT_DRAFT_MAX_AGE_MS = 24 * 60 * 60 * 1000;

const log = createLogger('Drafts');

/** The open forms, the newest last; a snapshot returns null while there is nothing unsaved. */
const open: { kind: string; snapshot: () => unknown; userId: string | null }[] = [];

function read(): KeptDraft | null {
  try {
    const raw = draftStorage.read(KEY);
    return raw ? (JSON.parse(raw) as KeptDraft) : null;
  } catch {
    return null;
  }
}

function remove() {
  try {
    draftStorage.remove(KEY);
  } catch {
    // ponytail: storage gone (private mode); the next write fails the same way, nothing to undo.
  }
}

/** A form's unsaved values, offered while it is open; returns its close. */
export function keepWhileOpen(kind: string, snapshot: () => unknown): () => void {
  // Whose form it is: one left open while the account changes is never written under the next
  // account (#100). Registered before anybody signed in (a store, for the app's lifetime): it is
  // anybody's, and such a store empties itself at sign-out.
  const entry = { kind, snapshot, userId: sessionUser.getState().id };
  open.push(entry);
  return () => {
    const i = open.indexOf(entry);
    if (i >= 0) open.splice(i, 1);
    dropKept(kind);
  };
}

/** `keepWhileOpen` for a mounted form: unmounted, it is closed. Each render may be a change. */
export function useKeptDraft(kind: string, snapshot: () => unknown) {
  const latest = useLatest(snapshot);
  useEffect(() => keepWhileOpen(kind, () => latest.current()), [kind, latest]);
  useEffect(keepSoon);
}

/** The form was closed the normal way: a copy kept earlier (the app was away a while) is stale. */
export function dropKept(kind: string) {
  if (read()?.kind === kind) remove();
}

const SOON_MS = 1000;
let soon: ReturnType<typeof setTimeout> | undefined;

/**
 * A form changed: its values are written a moment later, once typing pauses. Only written, never
 * cleared: at launch, before the shell took it, the kept draft is not this run's to drop.
 */
export function keepSoon() {
  clearTimeout(soon);
  soon = setTimeout(() => storeOpenDrafts({ clear: false }), SOON_MS);
}

/** Writes the newest open form's unsaved values, or clears a stale copy when there are none. */
export function storeOpenDrafts({ clear = true }: { clear?: boolean } = {}) {
  const userId = sessionUser.getState().id;
  if (!userId) return;
  for (let i = open.length - 1; i >= 0; i--) {
    const { kind, snapshot, userId: owner } = open[i]!;
    if (owner && owner !== userId) continue;
    let value: unknown;
    try {
      value = snapshot();
    } catch (error) {
      log.error('Draft snapshot failed', error);
      continue;
    }
    if (value == null) continue;
    try {
      const kept: KeptDraft = { kind, userId, savedAt: Date.now(), value };
      draftStorage.write(KEY, JSON.stringify(kept));
    } catch (error) {
      // Full or private storage: the form stays open; only a restart would lose it, as before.
      log.warn('Keeping the draft failed', error);
    }
    return;
  }
  if (clear) remove();
}

/** This user's kept draft, once (it is removed): none when it is another's or too old. */
export function takeKeptDraft(userId: string, now = Date.now()): KeptDraft | null {
  const kept = read();
  if (!kept) return null;
  remove();
  if (kept.userId !== userId || !(now - kept.savedAt <= KEPT_DRAFT_MAX_AGE_MS)) return null;
  return kept;
}

let restoring: KeptDraft | null = null;

/** The draft the shell is about to open its form for. */
export function handOver(kept: KeptDraft | null) {
  restoring = kept;
}

/** Whether a draft of `kind` waits for its form (a host opens the view that holds the form). */
export const isRestoring = (kind: string) => restoring?.kind === kind;

/** The handed-over values, once, if they are this form's (`accept` tells, e.g. by the record id). */
export function claimRestored<T>(
  kind: string,
  accept: (value: T) => boolean = () => true,
): T | null {
  if (!restoring || restoring.kind !== kind || !accept(restoring.value as T)) return null;
  const { value } = restoring;
  restoring = null;
  return value as T;
}

/** Nobody's form may stay on the device: the kept draft and a write still pending go. */
export function forgetKeptDraft() {
  clearTimeout(soon);
  remove();
}

// Sign-out, or another account: the kept draft was the previous user's and must not stay on the
// device (#100).
sessionUser.subscribe((state, previous) => {
  if (!previous.id || previous.id === state.id) return;
  forgetKeptDraft();
});

let registered = false;

/**
 * The moments a form's values are written: the app leaving the foreground (iOS and Android end
 * apps only in the background; the switcher makes it inactive first), the page hidden, reloaded or
 * closed (web).
 */
export function registerDraftTriggers(): void {
  if (registered) return;
  registered = true;
  if (Platform.OS === 'web') {
    window.addEventListener('pagehide', () => storeOpenDrafts());
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') storeOpenDrafts();
    });
    return;
  }
  AppState.addEventListener('change', (state) => {
    if (state !== 'active') storeOpenDrafts();
  });
}

/** Test seam. */
export function resetDrafts() {
  clearTimeout(soon);
  open.length = 0;
  restoring = null;
  remove();
}
