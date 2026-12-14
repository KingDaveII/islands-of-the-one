/**
 * The source sheet: one section of a document, rendered by the server (sanitized), in a sheet
 * beside what David is reading. The chat opens it from a source chip; it takes only a source
 * (a commit, a path, a heading), so the Book tab can use it as it is.
 */
import { useEffect } from 'preact/hooks';
import type { SourceView } from '../shared/chat';
import { api } from './api';
import { Html, Status, useLoad } from './util';

/** A picture's URL on this server: only the library's picture folders are served. */
export const pictureUrl = (ref: string, path: string): string =>
  `api/chat/picture?ref=${ref}&path=${encodeURIComponent(path)}`;

export function SourceSheet({ source, onClose }: { source: SourceView; onClose: () => void }) {
  const sheet = useLoad(() => api.source(source), `${source.ref}:${source.path}:${source.label}`);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    addEventListener('keydown', onKey);
    return () => {
      removeEventListener('keydown', onKey);
    };
  }, [onClose]);
  const d = sheet.data;
  return (
    <aside class="tablet rim sheet stack" aria-label={`Source: ${source.label}`} data-sheet>
      <div class="detail-head">
        <h2>
          {d === null ? source.label : [source.path.split('/').pop(), ...d.heading].join(' → ')}
        </h2>
        <button type="button" class="key" onClick={onClose}>
          Close
        </button>
      </div>
      <p class="muted sheet-path">
        {source.path}
        {d !== null && `, lines ${String(d.from)} to ${String(d.to)}`}
        {!source.read && '. The chat did not read this file in this chat.'}
      </p>
      <Status loaded={sheet} />
      {d !== null && <Html class="sheet-text" html={d.html} />}
      {d?.cut === true && <p class="muted">Cut here for its length.</p>}
    </aside>
  );
}

/** Whole multiples only: the largest that fits, at least 1 (then the frame scrolls). */
export function wholeScale(width: number, height: number, maxW: number, maxH: number): number {
  if (width <= 0 || height <= 0) return 1;
  return Math.max(1, Math.min(8, Math.floor(Math.min(maxW / width, maxH / height))));
}
