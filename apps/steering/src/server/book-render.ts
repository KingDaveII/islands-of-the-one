/**
 * A page of the Book as safe HTML (docs/tasks/steering-book.md, section 2): the app's sanitizing
 * renderer (raw HTML off, links checked), with the three things only a page of the library can
 * have. A picture the library holds is shown, served by this server at the page's commit; a link
 * to another file of the Book opens there; any other link leaves in a new tab. A remote picture
 * is never loaded.
 */
import { bookHash } from '../shared/book.js';
import { pictureRefusal, resolvePath, type Doc, type Library } from './library.js';
import { renderFile, safeHref, type BookLinks } from './markdown.js';
import { pagesOf, shelfOf, type Page } from './shelf.js';

/** A picture's URL on this server, at a commit: its bytes never change, so it is cached. */
export const pictureUrl = (sha: string, path: string): string =>
  `api/book/picture?ref=${sha}&path=${encodeURIComponent(path)}`;

function links(lib: Library, doc: Doc, repoUrl: string, firstLine: number): BookLinks {
  return {
    firstLine,
    picture(src) {
      const path = resolvePath(doc.path, src);
      if (path === null || pictureRefusal(lib, path) !== null) return null;
      return { src: pictureUrl(lib.sha, path), path };
    },
    link(href) {
      const h = href.trim();
      if (h.startsWith('#')) {
        // A link to a heading of this file.
        const slug = h.slice(1);
        return /^[\w-]{1,200}$/.test(slug)
          ? { href: bookHash({ path: doc.path, slug }), internal: true }
          : null;
      }
      const path = resolvePath(doc.path, h);
      if (path === null) {
        const out = safeHref(h);
        return out === null ? null : { href: out, internal: /^#\/board\/\d+$/.test(out) };
      }
      const frag = /#([\w-]{1,200})$/.exec(h)?.[1] ?? null;
      const target = lib.docs.get(path);
      if (target !== undefined && shelfOf(path) !== null) {
        const known = frag !== null && [...pagesOf(target).slugs.values()].includes(frag);
        return { href: bookHash({ path, slug: known ? frag : null }), internal: true };
      }
      // A file the Book does not show (code, data, a picture on its own): GitHub's copy of it.
      if (path === '' || !/^[A-Za-z0-9._/@ -]+$/.test(path)) return null;
      const out = safeHref(
        `${repoUrl}/blob/${lib.sha}/${path.split('/').map(encodeURIComponent).join('/')}`,
      );
      return out === null ? null : { href: out, internal: false };
    },
  };
}

/** One page of a file, rendered. A JSON file is shown as code. */
export function renderPage(lib: Library, doc: Doc, page: Page, repoUrl: string): string {
  const text = doc.lines.slice(page.from - 1, page.to).join('\n');
  if (!doc.path.endsWith('.md')) {
    return renderFile(`\`\`\`\`json\n${text.slice(0, 200_000)}\n\`\`\`\``, { issueLinks: false });
  }
  return renderFile(text, { book: links(lib, doc, repoUrl, page.from) });
}
