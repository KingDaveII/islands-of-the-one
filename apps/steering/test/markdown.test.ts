import { describe, expect, it } from 'vitest';
import { renderComment, renderFile, safeHref } from '../src/server/markdown.js';

/** A hostile sample: everything a comment could try. */
const HOSTILE = [
  '<script>alert(1)</script>',
  '<img src=x onerror=alert(1)>',
  '<iframe src="https://evil.example"></iframe>',
  '<a href="javascript:alert(1)">raw link</a>',
  '<style>body{display:none}</style>',
  '<svg onload=alert(1)>',
  '[js](javascript:alert(1)) [JS](JaVaScRiPt:alert(1)) [ws]( javascript:alert(1))',
  '[ent](&#x6A;avascript:alert(1)) [ent2](&#106;avascript:alert(1))',
  '[data](data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==) [vb](vbscript:msgbox(1))',
  '[file](file:///etc/passwd) [rel](../../secret) [anchor](#top)',
  '<javascript:alert(1)> <https://ok.example/auto>',
  '[title](https://ok.example/ "x\\" onmouseover=\\"alert(1)")',
  '![tracker](https://evil.example/pixel.png) ![js](javascript:alert(1))',
  '```html" onclick="alert(1)',
  '<b onclick=alert(1)>code</b>',
  '```',
  '| a | b |',
  '|---|---|',
  '| <i onmouseover=x>i</i> | [y](https://y.example/) |',
  '<!-- a comment --> &lt;already escaped&gt;',
].join('\n');

/** Every tag the renderer may emit, and the attributes allowed on each. */
const ALLOWED: Record<string, string[]> = {
  p: [],
  br: [],
  em: [],
  strong: [],
  s: [],
  code: ['class'],
  pre: [],
  blockquote: [],
  hr: [],
  ul: [],
  ol: ['start'],
  li: [],
  h1: [],
  h2: [],
  h3: [],
  h4: [],
  h5: [],
  h6: [],
  table: [],
  thead: [],
  tbody: [],
  tr: [],
  th: ['style'],
  td: ['style'],
  a: ['href', 'target', 'rel'],
};

function checkTags(html: string): void {
  for (const m of html.matchAll(/<\/?([a-zA-Z][a-zA-Z0-9]*)([^>]*)>/g)) {
    const [whole, tag = '', rest = ''] = m;
    const lower = tag.toLowerCase();
    expect(Object.keys(ALLOWED), whole).toContain(lower);
    for (const a of rest.matchAll(/\s([a-zA-Z-]+)=/g)) {
      expect(ALLOWED[lower], `${whole}: ${a[1] ?? ''}`).toContain(a[1]);
    }
  }
}

describe('the markdown sanitizer', () => {
  for (const [name, render] of [
    ['comments', renderComment],
    ['files', renderFile],
  ] as const) {
    it(`emits no raw HTML, script or unsafe link from a hostile sample (${name})`, () => {
      const html = render(HOSTILE);
      checkTags(html);
      expect(html).not.toMatch(/<script|<iframe|<img|<svg|<style|<!--/i);
      // `onerror=` may appear as escaped text, never as an attribute: checkTags allows none.
      // No href or src but http(s), mailto or the board's own routes.
      for (const m of html.matchAll(/\s(?:href|src)="([^"]*)"/g)) {
        expect(m[1], m[0]).toMatch(/^(https?:\/\/|mailto:|#\/board\/\d+$)/);
      }
      expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    });
  }

  it('opens external links in a new tab with noopener noreferrer, internal ones in place', () => {
    const html = renderComment('[GitHub](https://github.com/) and #170');
    expect(html).toContain(
      '<a href="https://github.com/" target="_blank" rel="noopener noreferrer">GitHub</a>',
    );
    expect(html).toContain('<a href="#/board/170">#170</a>');
  });

  it('turns images into links, never loads them', () => {
    const html = renderComment('![a tree](https://example.com/tree.png)');
    expect(html).not.toContain('<img');
    expect(html).toContain(
      '<a href="https://example.com/tree.png" target="_blank" rel="noopener noreferrer">[image: a tree]</a>',
    );
  });

  it('links issue numbers to the Board, but not inside words, links, code or entities', () => {
    expect(renderComment('see #12, (#13) and #14.')).toMatch(
      /#\/board\/12.*#\/board\/13.*#\/board\/14/s,
    );
    const html = renderComment('a#15 `#16` [x #17](https://a.example/) &#35;18 #19abc');
    expect(html).not.toMatch(/board\/(15|16|17|18|19)/);
    expect(renderComment('#20', { issueLinks: false })).not.toContain('board');
  });

  it('resolves relative links against a base when given (the report), else drops them', () => {
    const base = 'https://github.com/o/r/blob/main/docs/reports/';
    expect(renderFile('[shot](media/a.png)', { linkBase: base })).toContain(
      `href="${base}media/a.png"`,
    );
    expect(renderFile('[shot](media/a.png)')).not.toContain('href');
    expect(renderFile('[up](../../x)', { linkBase: base })).toContain(
      'href="https://github.com/o/r/blob/main/x"',
    );
  });

  it('keeps line breaks in comments as GitHub does', () => {
    expect(renderComment('one\ntwo')).toBe('<p>one<br>\ntwo</p>\n');
    expect(renderFile('one\ntwo')).toBe('<p>one\ntwo</p>\n');
  });

  it('safeHref allows only http(s), mailto and board routes', () => {
    expect(safeHref('https://a.example/x')).toBe('https://a.example/x');
    expect(safeHref('mailto:a@b.example')).toBe('mailto:a@b.example');
    expect(safeHref('#/board/5')).toBe('#/board/5');
    expect(safeHref('#/board/5/x')).toBeNull();
    expect(safeHref('#top')).toBeNull();
    expect(safeHref('javascript:alert(1)')).toBeNull();
    expect(safeHref('  JAVASCRIPT:alert(1)')).toBeNull();
    expect(safeHref('data:text/html,x')).toBeNull();
    expect(safeHref('//evil.example/x')).toBeNull();
    expect(safeHref('relative/path')).toBeNull();
  });
});

describe('references into the Book', () => {
  const LORE = 'docs/design-book/lore-and-setting.md';

  it('links a source marker to its page, at its line', () => {
    const html = renderComment(`See [[${LORE} → The Unwritten → Husk:11-12]] for it.`);
    expect(html).toContain(`<a href="#book/${LORE}/husk?l=11">`);
    expect(html).not.toContain('target="_blank"');
  });

  it('links a written path → Heading, with or without code marks; a book file by its name alone', () => {
    expect(renderComment(`Read ${LORE} → 2.1 The Fountain of Bowls.`)).toContain(
      `<a href="#book/${LORE}/2-1-the-fountain-of-bowls">`,
    );
    expect(renderComment('Read `game-design.md` → Combat, then come back.')).toContain(
      '<a href="#book/docs/design-book/game-design.md/combat">',
    );
    expect(renderComment('docs/design/combat.md → Rooms')).toContain(
      '<a href="#book/docs/design/combat.md/rooms">',
    );
  });

  it('builds the address itself: nothing of the text reaches the href but a path it knows and a slug', () => {
    const html = renderComment(`[[${LORE} → "><script>alert(1)</script>:3]]`);
    expect(html).not.toMatch(/<script/i);
    expect(/href="([^"]*)"/.exec(html)?.[1] ?? '').toMatch(/^#book\/[a-z0-9./-]+(\?l=\d+)?$/);
    // A path the Book does not show is no reference.
    expect(renderComment('apps/server/src/app.ts → main')).not.toContain('#book');
    expect(renderComment('[[../../.env → x]]')).not.toContain('#book');
  });

  it('leaves a reference alone inside code and inside a link', () => {
    expect(renderComment(`\`\`\`\n${LORE} → Husk\n\`\`\``)).not.toContain('#book');
    expect(renderComment(`[the ${LORE} → Husk part](https://ok.example/)`)).not.toContain('#book');
  });
});
