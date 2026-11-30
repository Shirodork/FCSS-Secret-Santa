import { afterEach, describe, expect, it, vi } from 'vitest';
import { decryptText } from './crypto';
import { buildAssignmentExport, canExportAssignments, generateAssignmentLink, generateCSV, generateFcssColumns } from './links';
import { parseFcssImport } from './fcss';
import { generatePairs } from './generatePairs';
import type { Participants } from '../types';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

function enableLinkEnvironment() {
  vi.stubEnv('BASE_URL', '/FCSS-Secret-Santa/');
  vi.stubGlobal('window', { location: { origin: 'https://shirodork.github.io' }, crypto: globalThis.crypto });
}

function importedFixture() {
  return parseFcssImport([
    'Santa,Blocklist,Blocklist set,Has Humans OCs?,Can Draw Humans?,Recipient,IO Link',
    'Zed,,FALSE,No,Yes,,', ',,,,,,', 'Alpha,,FALSE,No,Yes,,', 'Bea,,FALSE,No,Yes,,',
  ].join('\n'));
}

function readQuotedCsv(csv: string): string[][] {
  const expression = /"((?:[^"]|"")*)"(?:,|\r\n|$)/g, cells: RegExpExecArray[] = [];
  let cell;
  while ((cell = expression.exec(csv)) !== null) cells.push(cell);
  expect(cells.map(match => match[0]).join('')).toBe(csv);
  expect(cells.length % 3).toBe(0);
  return Array.from({ length: cells.length / 3 }, (_, index) => cells.slice(index * 3, index * 3 + 3)
    .map(match => match[1].replace(/""/g, '"')));
}

describe('validated assignment exports', () => {
  it('exports genuine three-column CSV with decryptable personal links, instructions, and no imported reference payload', async () => {
    enableLinkEnvironment();
    const imported = importedFixture(), assignments = generatePairs(imported.participants)!;
    const rows = await buildAssignmentExport(imported.participants, assignments, 'Event instructions', imported.importData);
    const csv = readQuotedCsv(generateCSV(rows));
    expect(csv[0]).toEqual(['Santa', 'Recipient', 'Reveal link']);
    expect(csv).toHaveLength(4);
    for (const [santa, recipient, link] of csv.slice(1)) {
      const url = new URL(link);
      expect(url.pathname).toBe('/FCSS-Secret-Santa/pairing/');
      expect(url.searchParams.get('from')).toBe(santa);
      expect(await decryptText(url.searchParams.get('to')!)).toBe(recipient);
      expect(url.searchParams.get('info')).toBe('Event instructions');
      expect([...url.searchParams.keys()].sort()).toEqual(['from', 'info', 'to']);
    }
  });

  it('quotes CSV names and neutralizes spreadsheet formulas without changing the original reveal payload', async () => {
    enableLinkEnvironment();
    const participants: Participants = Object.fromEntries(['=SUM(1,2)', 'A, "quoted"\nname', '  +formula'].map((name, i) => [String(i), { id: String(i), name, hint: 'Generic hint', rules: [] }]));
    const rows = await buildAssignmentExport(participants, generatePairs(participants)!);
    const csv = readQuotedCsv(generateCSV(rows));
    expect(csv.flat()).toContain("'=SUM(1,2)");
    expect(csv.flat()).toContain("'  +formula");
    expect(csv.flat()).toContain('A, "quoted"\nname');
    for (const row of rows) expect(JSON.parse(await decryptText(new URL(row.revealLink).searchParams.get('to')!)))
      .toEqual({ name: row.recipient, hint: 'Generic hint' });
  });

  it('copies only F:G in original sheet order, including blank rows, after explicit order confirmation', async () => {
    enableLinkEnvironment();
    const imported = importedFixture(), assignments = generatePairs(imported.participants)!;
    const exports = (await buildAssignmentExport(imported.participants, assignments, '', imported.importData)).reverse();
    expect(() => generateFcssColumns(imported.participants, assignments, imported.importData, exports, false)).toThrow(/Confirm/);
    const clipboard = generateFcssColumns(imported.participants, assignments, imported.importData, exports, true).split('\n').map(line => line.split('\t'));
    expect(clipboard).toHaveLength(4);
    expect(clipboard[1]).toEqual(['', '']);
    for (const original of imported.importData.rows) {
      const row = exports.find(item => item.giverId === original.participantId)!;
      expect(clipboard[original.sourceRow - 2]).toEqual([row.recipient, row.revealLink]);
    }
  });

  it('blocks stale assignments, changed rules/names, and malformed imported mappings before generating links', async () => {
    for (const mutate of [
      (p: any, a: any, i: any) => { a.hash = 'old'; },
      (p: any, a: any, i: any) => { a.pairings.pop(); },
      (p: any, a: any, i: any) => { p[i.rows[0].participantId].name = 'Renamed'; },
      (p: any, a: any, i: any) => { i.sourceHash = 'old'; },
      (p: any, a: any, i: any) => { i.rows[0].name = 'Wrong Santa'; },
      (p: any, a: any, i: any) => { i.rows[0].sourceRow = i.rows[1].sourceRow; },
    ]) {
      const { participants, importData } = importedFixture(), assignments = generatePairs(participants)!;
      mutate(participants, assignments, importData);
      expect(canExportAssignments(participants, assignments, importData)).toBe(false);
      await expect(buildAssignmentExport(participants, assignments, '', importData)).rejects.toThrow(/changed/);
    }
  });

  it('checks again after asynchronous link generation and rejects incomplete or swapped F:G export mappings', async () => {
    enableLinkEnvironment();
    const first = importedFixture(), before = generatePairs(first.participants)!;
    const pending = buildAssignmentExport(first.participants, before, '', first.importData);
    first.participants[first.importData.rows[0].participantId].name = 'Changed while generating';
    await expect(pending).rejects.toThrow(/changed/);
    const imported = importedFixture(), assignments = generatePairs(imported.participants)!;
    const rows = await buildAssignmentExport(imported.participants, assignments, '', imported.importData);
    for (const badRows of [rows.slice(1), [rows[0], rows[0], rows[2]], rows.map((row, index) => index ? row : { ...row, santa: 'Wrong name' }),
      rows.map((row, index) => index ? row : { ...row, recipient: 'Wrong recipient' })]) {
      expect(() => generateFcssColumns(imported.participants, assignments, imported.importData, badRows, true)).toThrow(/mapping|matches/);
    }
  });
});

describe('generateAssignmentLink', () => {
  it.each([
    '/FCSS-Secret-Santa/',
    '/FCSS-Secret-Santa',
    '/FCSS-Secret-Santa/pairing/',
  ])('keeps the repository path when opened at %s', async (pathname) => {
    vi.stubEnv('BASE_URL', '/FCSS-Secret-Santa/');
    vi.stubGlobal('window', {
      location: { origin: 'https://shirodork.github.io', pathname },
      crypto: globalThis.crypto,
    });

    const url = new URL(await generateAssignmentLink('Alice & Bob', 'Zoë'));

    expect(url.origin).toBe('https://shirodork.github.io');
    expect(url.pathname).toBe('/FCSS-Secret-Santa/pairing/');
    expect(url.searchParams.get('from')).toBe('Alice & Bob');
    expect(await decryptText(url.searchParams.get('to')!)).toBe('Zoë');
    expect(url.searchParams.has('info')).toBe(false);
  });

  it('supports root hosting and preserves hints and instructions', async () => {
    vi.stubEnv('BASE_URL', '/');
    vi.stubGlobal('window', {
      location: { origin: 'https://example.com', pathname: '/' },
      crypto: globalThis.crypto,
    });

    const url = new URL(await generateAssignmentLink(
      'Alice', 'Bob', 'Books & art', '  Budget: $20\nHave fun!  ',
    ));

    expect(url.pathname).toBe('/pairing/');
    expect(JSON.parse(await decryptText(url.searchParams.get('to')!))).toEqual({
      name: 'Bob', hint: 'Books & art',
    });
    expect(url.searchParams.get('info')).toBe('Budget: $20\nHave fun!');
  });
});
