/**
 * The basket: notes made in the Book tab that wait to be sent with David's next word
 * (docs/tasks/steering-book.md, section 4). It lives in this browser's localStorage, so it
 * survives a reload and never touches the repo until sent. Every tab that shows it reads it
 * through `useBasket`, which follows changes made elsewhere on the page or in another window.
 */
import { useEffect, useState } from 'preact/hooks';
import { NOTE_KINDS, NOTE_LIMITS, type BookNote } from '../shared/book';
import { ROLES } from '../shared/types';
import { readStore, writeStore } from './util';

const KEY = 'steering.basket';
const CHANGED = 'steering:basket';

const isNote = (v: unknown): v is BookNote => {
  if (typeof v !== 'object' || v === null) return false;
  const n = v as Partial<BookNote>;
  const s = n.source as Partial<BookNote['source']> | undefined;
  return (
    typeof n.id === 'string' &&
    typeof n.text === 'string' &&
    typeof n.quote === 'string' &&
    (NOTE_KINDS as readonly unknown[]).includes(n.kind) &&
    (ROLES as readonly unknown[]).includes(n.role) &&
    typeof s === 'object' &&
    typeof s.sha === 'string' &&
    typeof s.path === 'string' &&
    Array.isArray(s.heading)
  );
};

export function readBasket(): BookNote[] {
  try {
    const list = JSON.parse(readStore(KEY) ?? '[]') as unknown;
    return Array.isArray(list) ? list.filter(isNote).slice(0, NOTE_LIMITS.notes) : [];
  } catch {
    return [];
  }
}

export function writeBasket(notes: readonly BookNote[]): void {
  writeStore(KEY, notes.length === 0 ? null : JSON.stringify(notes.slice(0, NOTE_LIMITS.notes)));
  dispatchEvent(new Event(CHANGED));
}

export const noteId = (): string =>
  `${Date.now().toString(36)}-${Math.floor(Math.random() * 1e9).toString(36)}`;

export const addNote = (note: BookNote): void => {
  writeBasket([...readBasket(), note]);
};
export const removeNotes = (ids: readonly string[]): void => {
  writeBasket(readBasket().filter((n) => !ids.includes(n.id)));
};

/** The basket, kept current. */
export function useBasket(): BookNote[] {
  const [notes, setNotes] = useState<BookNote[]>(readBasket);
  useEffect(() => {
    const read = () => {
      setNotes(readBasket());
    };
    addEventListener(CHANGED, read);
    addEventListener('storage', read);
    return () => {
      removeEventListener(CHANGED, read);
      removeEventListener('storage', read);
    };
  }, []);
  return notes;
}

/** A note's source in a line: `lore-and-setting.md → The Unwritten → Husk`. */
export function sourceLabel(note: BookNote): string {
  return [
    note.source.path.split('/').pop() ?? note.source.path,
    ...note.source.heading.slice(1),
  ].join(' → ');
}
