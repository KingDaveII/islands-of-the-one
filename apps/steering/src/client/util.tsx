import { useCallback, useEffect, useState } from 'preact/hooks';
import { ApiFailure } from './api';

export interface Loaded<T> {
  data: T | null;
  error: string | null;
  loading: boolean;
  reload: () => void;
}

/** Loads on mount and whenever `version` changes (the header's refresh, a write, another week). */
export function useLoad<T>(load: () => Promise<T>, version: number | string): Loaded<T> {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let live = true;
    setLoading(true);
    load().then(
      (d) => {
        if (!live) return;
        setData(d);
        setError(null);
        setLoading(false);
      },
      (e: unknown) => {
        if (!live) return;
        setError(message(e));
        setLoading(false);
      },
    );
    return () => {
      live = false;
    };
    // `load` is a fresh closure each render; only the version and a manual reload count.
  }, [version, tick]);
  const reload = useCallback(() => {
    setTick((t) => t + 1);
  }, []);
  return { data, error, loading, reload };
}

export function message(e: unknown): string {
  if (e instanceof ApiFailure) return e.message;
  return e instanceof Error ? e.message : 'Something went wrong.';
}

/**
 * HTML the server rendered from markdown and sanitized (src/server/markdown.ts): no raw HTML
 * from the text, links checked. Only ever given a field ending in `Html`.
 */
export function Html({ html, class: cls }: { html: string; class?: string }) {
  return <div class={`md ${cls ?? ''}`} dangerouslySetInnerHTML={{ __html: html }} />;
}

const dateFmt = new Intl.DateTimeFormat(undefined, {
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
});

export function when(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : dateFmt.format(d);
}

/** Loading, or the error, as a one-line tablet on the ground. */
export function Status({
  loaded,
}: {
  loaded: { loading: boolean; error: string | null; data: unknown };
}) {
  if (loaded.error !== null)
    return (
      <p class="tablet note error" role="alert">
        {loaded.error}
      </p>
    );
  if (loaded.loading && loaded.data === null) return <p class="tablet note muted">Loading</p>;
  return null;
}

export function readStore(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function writeStore(key: string, value: string | null): void {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // Private mode or full: the draft just isn't kept.
  }
}
