import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  buildRemarkBody,
  buildTicketBody,
  hasSignature,
  NO_RESPONSE,
  parseRemark,
  parseSections,
  parseTicket,
  PRODUCER_SIGNATURE,
  remarkTitle,
  type Remark,
} from '../src/server/bodies.js';

const README = readFileSync(new URL('../../../steering/README.md', import.meta.url), 'utf8');

/** The first ```markdown block after a heading of steering/README.md. */
function example(heading: string): string {
  const at = README.indexOf(heading);
  expect(at, heading).toBeGreaterThan(-1);
  const m = /```markdown\n([\s\S]*?)```/.exec(README.slice(at));
  if (m?.[1] === undefined) throw new Error(`no markdown example under ${heading}`);
  return m[1];
}

const remark = (r: Partial<Remark> = {}): Remark => ({
  build: 'a1b2c3d',
  remark: 'The basket jumps.',
  areas: [],
  kind: 'auto',
  howBad: 'auto',
  scope: 'auto',
  where: null,
  ...r,
});

describe('the examples in steering/README.md', () => {
  it('parses the remark example as the README says', () => {
    const body = example('## Playtest remarks: the issue body');
    expect(parseRemark(body)).toEqual({
      build: 'a1b2c3d',
      remark:
        'Free text, any number of lines and of things. "About the art, …" routes that part to art.',
      areas: ['art', 'lore'],
      kind: 'auto',
      howBad: 'auto',
      scope: 'auto',
      where: "holding, the field's basket",
    });
  });

  it('builds the remark example byte for byte from what it parses to', () => {
    const body = example('## Playtest remarks: the issue body');
    expect(buildRemarkBody(parseRemark(body))).toBe(body);
  });

  it('parses the ticket example and builds it back byte for byte', () => {
    const body = example('## Tickets for David: the issue body');
    const t = parseTicket(body);
    expect(t.needs).toBe('answer');
    expect(t.ask).toBe('Should the room banner stay up while the first Husk is on screen?');
    expect(t.context).toMatch(/^Two or three lines: where it came from \(remark #181/);
    expect(t.blocks).toEqual([166, 170]);
    expect(buildTicketBody(t)).toBe(body);
  });

  it('uses the section labels and the dropdown texts of the README', () => {
    const body = buildRemarkBody(
      remark({
        areas: ['dev'],
        kind: 'bug',
        howBad: 'p1',
        scope: 'standing',
        where: 'start screen',
      }),
    );
    for (const label of ['Build', 'Remark', 'Areas', 'Kind', 'How bad', 'Scope', 'Where']) {
      expect(README).toContain(`### ${label}`);
      expect(body).toContain(`### ${label}\n\n`);
    }
    // Each dropdown value the app writes is one the README's table lists (by its first word).
    expect(README).toMatch(/\| Kind \| `auto`, `bug`/);
    expect(README).toMatch(/\| How bad \| `auto`, `p1`/);
    expect(README).toMatch(/\| Scope \| `auto`, `one-off`, `standing`/);
  });
});

describe('the remark body', () => {
  it('round-trips every combination of options', () => {
    const cases: Remark[] = [
      remark(),
      remark({ areas: ['art', 'lore'], where: 'holding' }),
      remark({
        areas: ['ops', 'dev', 'design'],
        kind: 'direction',
        howBad: 'p3',
        scope: 'one-off',
      }),
      remark({
        remark: 'Line one.\n\nLine two, with **markdown**.\n- a list',
        kind: 'feel',
        howBad: 'p2',
      }),
      remark({
        build: 'efc1f31bb2c3d4e5f60718293a4b5c6d7e8f9012',
        kind: 'decision',
        scope: 'standing',
      }),
    ];
    for (const r of cases) {
      const parsed = parseRemark(buildRemarkBody(r));
      expect(parsed).toEqual({
        ...r,
        areas: ['dev', 'art', 'design', 'lore', 'ops'].filter((a) => r.areas.includes(a as never)),
      });
    }
  });

  it('writes the exact shape: sections in order, blank lines, _No response_ for empty fields', () => {
    expect(buildRemarkBody(remark({ remark: '  Hello\r\nthere  ' }))).toBe(
      [
        '### Build',
        '',
        'a1b2c3d',
        '',
        '### Remark',
        '',
        'Hello\nthere',
        '',
        '### Areas',
        '',
        NO_RESPONSE,
        '',
        '### Kind',
        '',
        'auto (the producer decides)',
        '',
        '### How bad',
        '',
        'auto (the producer decides)',
        '',
        '### Scope',
        '',
        'auto (the producer decides)',
        '',
        '### Where',
        '',
        NO_RESPONSE,
        '',
      ].join('\n'),
    );
  });

  it('keeps a heading in the free text from splitting the body', () => {
    const body = buildRemarkBody(remark({ remark: 'Intro\n### Kind\nbug', where: '### Scope' }));
    const parsed = parseRemark(body);
    expect(parsed.kind).toBe('auto');
    expect(parsed.scope).toBe('auto');
    expect(parsed.remark).toBe('Intro\n#### Kind\nbug');
    expect(parsed.where).toBe('#### Scope');
  });

  it('refuses a missing build or remark', () => {
    expect(() => buildRemarkBody(remark({ build: '' }))).toThrow(/Build/);
    expect(() => buildRemarkBody(remark({ build: 'main' }))).toThrow(/Build/);
    expect(() => buildRemarkBody(remark({ remark: '  \n ' }))).toThrow(/Remark/);
  });

  it('reads the older form: For as Areas, the long dropdown texts, unknown values as auto', () => {
    const old =
      '### Build\n\na1b2c3d\n\n### For\n\nart\n\n### Kind\n\nbug\n\n### How bad\n\np1 blocks play\n\n### Scope\n\nstanding (a rule from now on)\n\n### Where\n\n_No response_\n\n### Remark\n\nText.';
    expect(parseRemark(old)).toEqual(
      remark({ areas: ['art'], kind: 'bug', howBad: 'p1', scope: 'standing', remark: 'Text.' }),
    );
    const odd =
      '### Build\n\na1b2c3d\n\n### Remark\n\nX\n\n### For\n\nproducer\n\n### Kind\n\nwhatever';
    expect(parseRemark(odd)).toEqual(remark({ remark: 'X' }));
  });

  it('gives a short title from the first words', () => {
    expect(remarkTitle('The basket jumps')).toBe('Remark: The basket jumps');
    expect(remarkTitle('one two three four five six seven eight nine ten')).toBe(
      'Remark: one two three four five six seven eight…',
    );
    expect(remarkTitle('Line\n\nbreaks   collapse')).toBe('Remark: Line breaks collapse');
  });
});

describe('the ticket body', () => {
  it('round-trips both kinds and an empty Blocks', () => {
    for (const t of [
      {
        needs: 'answer' as const,
        ask: 'Yes or no?',
        context: 'From #12.\nTwo lines.',
        blocks: [12, 13],
      },
      { needs: 'action' as const, ask: 'Add the key.', context: '', blocks: [] },
    ]) {
      expect(parseTicket(buildTicketBody(t))).toEqual(t);
    }
    expect(buildTicketBody({ needs: 'action', ask: 'x', context: 'y', blocks: [] })).toContain(
      '### Blocks\n\nnone\n',
    );
  });

  it('reads what a person might write: full links, unknown Needs as answer', () => {
    const t = parseTicket(
      '### Needs\n\nhmm\n\n### Ask\n\nQ?\n\n### Blocks\n\nhttps://github.com/o/r/issues/7, #8 and #8',
    );
    expect(t).toEqual({ needs: 'answer', ask: 'Q?', context: '', blocks: [7, 8] });
  });
});

describe('sections and the signature', () => {
  it('splits only on lines that are exactly ### <label>', () => {
    const s = parseSections('intro\n### A\n\none\n#### B\n ### C\n### D\r\ntwo\r\n');
    expect([...s.entries()]).toEqual([
      ['A', 'one\n#### B\n ### C'],
      ['D', 'two'],
    ]);
  });

  it('knows the producer’s signature line in any case', () => {
    expect(hasSignature(`Done.\n\n---\n${PRODUCER_SIGNATURE} (Claude Code)_`)).toBe(true);
    expect(hasSignature('generated BY the Nightly Producer')).toBe(true);
    expect(hasSignature('Generated by Claude Code')).toBe(false);
  });
});
