import { describe, expect, it } from 'vitest';
import { parseFcssImport } from './fcss';
import { generateGenerationHash, generatePairs, validateGeneratedPairs } from './generatePairs';

const header = ['Santa', 'Blocklist', 'Blocklist set', 'Has Humans OCs?', 'Can Draw Humans?', 'Recipient', 'IO Link'];
const row = (name: string, blocks = '', humans = 'No', comfort = 'Yes') => [name, blocks, 'FALSE', humans, comfort, '', ''];
function table(rows: string[][], delimiter = ',', columns = header): string {
  const cell = (value: string) => /[",\t\r\n]/.test(value) ? '"' + value.replace(/"/g, '""') + '"' : value;
  return [columns, ...rows].map(record => record.map(cell).join(delimiter)).join('\r\n');
}

describe('parseFcssImport', () => {
  it('reads a real quoted CSV with directional exclusions and deterministic identities', () => {
    const input = table([row(' Alice ', 'BOB, Charlie, bob'), row('Bob'), row('Charlie'), row('Delta')]);
    const result = parseFcssImport('\uFEFF' + input + '\r\n');
    expect(Object.keys(result.participants)).toEqual(['fcss:alice', 'fcss:bob', 'fcss:charlie', 'fcss:delta']);
    expect(result.participants['fcss:alice'].name).toBe('Alice');
    expect(result.participants['fcss:alice'].rules).toEqual([
      { type: 'mustNot', targetParticipantId: 'fcss:bob' },
      { type: 'mustNot', targetParticipantId: 'fcss:charlie' },
    ]);
    expect(result.participants['fcss:bob'].rules).toEqual([]); // A block is not silently made mutual.
    expect(result.blockedPairs).toBe(2);
    expect(result.humanRestrictedPairs).toBe(0);
    expect(result.warnings).toEqual([]);
    expect(result.importData.rows.map(r => r.sourceRow)).toEqual([2, 3, 4, 5]);
    expect(result.importData.sourceHash).toBe(generateGenerationHash(result.participants));
    expect(parseFcssImport(input)).toEqual(result);
    const assignment = generatePairs(result.participants);
    expect(assignment).not.toBeNull();
    expect(validateGeneratedPairs(result.participants, assignment)).toBe(true);
  });

  it.each([',', '\t'])('keeps logical source rows across quoted newlines and blank templates (%j)', delimiter => {
    const alice = row('Alice', 'Bob\r\n"Old Name"');
    const blank = ['', '', 'FALSE', '', '', '', ''];
    const result = parseFcssImport(table([alice, blank, row('Bob'), ['', '', '', '', '', '', ''], row('Charlie')], delimiter) + '\r\n\r\n');
    expect(result.importData.rows.map(r => [r.name, r.sourceRow])).toEqual([['Alice', 2], ['Bob', 4], ['Charlie', 6]]);
    expect(result.blockedPairs).toBe(1);
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0]).toMatch(/Row 2.*"old name".*Review for typos or historical/);
  });

  it('only excludes All Human recipients for No Humans givers and deduplicates overlapping rules', () => {
    const result = parseFcssImport(table([
      row('Alice', 'Bob', 'No', 'No Humans'), row('Bob', '', 'All Human'),
      row('Charlie', '', 'Some Human'), row('Delta'),
    ]));
    expect(result.participants['fcss:alice'].rules).toEqual([{ type: 'mustNot', targetParticipantId: 'fcss:bob' }]);
    expect(result.participants['fcss:bob'].rules).toEqual([]);
    expect(result.blockedPairs).toBe(1);
    expect(result.humanRestrictedPairs).toBe(1);
    const noHumans = parseFcssImport(table([row('Alice', '', 'All Human', 'No Humans'), row('Bob', '', 'Some Human')]));
    expect(noHumans.participants['fcss:alice'].rules).toEqual([]); // No synthetic self restriction counted.
    expect(noHumans.humanRestrictedPairs).toBe(0);
  });

  it('recognizes the no-history placeholder and warns for unmatched names without inventing participants', () => {
    const result = parseFcssImport(table([row('Alice', 'No previous recipients!'), row('Bob', 'Old Name, typo, Old Name'), row('Charlie')]));
    expect(Object.keys(result.participants)).toHaveLength(3);
    expect(result.blockedPairs).toBe(0);
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0]).toContain('old name, typo');
    expect(result.warnings[0]).toContain('Review for typos or historical participants');
  });

  it('ignores C/F/G when compiling rules and warns that existing assignments are not preserved', () => {
    const a = row('Alice'); a[2] = 'TRUE'; a[5] = 'Bob'; a[6] = 'https://example.invalid/?x=1,2';
    const input = [a, row('Bob'), row('Charlie')];
    const result = parseFcssImport(table(input));
    const baseline = parseFcssImport(table([row('Alice'), row('Bob'), row('Charlie')]));
    expect(result.participants).toEqual(baseline.participants);
    expect(result.importData.sourceHash).toBe(baseline.importData.sourceHash);
    expect(result.warnings[0]).toMatch(/Existing F:G assignments on 1 row.*ignored/);
  });

  it('requires exact reviewed headers and complete columns', () => {
    const rows = [row('Alice'), row('Bob')];
    expect(() => parseFcssImport(rows.map(r => r.join(',')).join('\n'))).toThrow(/headers/);
    for (const columns of [header.slice(0, 5), ['Santa', 'Blocklist', 'Blocklist set', 'Can Draw Humans?', 'Has Humans OCs?', 'Recipient', 'IO Link'], [...header.slice(0, 6), 'URL']]) {
      expect(() => parseFcssImport(table(rows, ',', columns))).toThrow(/headers/);
    }
    expect(() => parseFcssImport(table([row('Alice').slice(0, 6), row('Bob')]))).toThrow(/Row 2.*seven columns/);
    expect(() => parseFcssImport(table([[...row('Alice'), 'extra'], row('Bob')]))).toThrow(/Row 2.*after column G/);
  });

  it('accepts a full A:J CSV with blank trailing columns but rejects populated extras', () => {
    const base = [row('Alice'), ['', '', 'FALSE', '', '', '', ''], row('Bob')];
    const wide = base.map(record => [...record, '', '', '']);
    const columns = [...header, '', '', ''];
    expect(parseFcssImport(table(wide, ',', columns))).toEqual(parseFcssImport(table(base)));
    expect(() => parseFcssImport(table(wide, ',', [...header, 'Unexpected', '', '']))).toThrow(/headers/);
    for (const index of [0, 1]) {
      const changed = structuredClone(wide); changed[index][9] = 'saved data';
      expect(() => parseFcssImport(table(changed, ',', columns))).toThrow(/after column G/);
    }
  });

  it('rejects malformed quoting instead of interpreting shifted restrictions', () => {
    const start = header.join(',') + '\n';
    for (const record of ['Alice,"Bob,FALSE,No,Yes,,', 'Alice,"Bob"oops,FALSE,No,Yes,,', 'Al"ice,,FALSE,No,Yes,,']) {
      expect(() => parseFcssImport(start + record + '\nBob,,FALSE,No,Yes,,')).toThrow(/quoted/);
    }
  });

  it('rejects duplicate normalized usernames, missing roster, and invalid names', () => {
    expect(() => parseFcssImport(table([row('ALICE'), row(' alice ')]))).toThrow(/duplicate Santa/);
    expect(() => parseFcssImport(table([row('Alice\nWrong'), row('Bob')]))).toThrow(/invalid Santa/);
    expect(() => parseFcssImport(table([row('Alice')]))).toThrow(/at least two/);
    expect(() => parseFcssImport('')).toThrow(/Import Temporary/);
  });

  it.each(['', 'N/A', '#N/A', 'TRUE', 'All are human'])('rejects unknown or absent human metadata %j', value => {
    expect(() => parseFcssImport(table([row('Alice', '', value), row('Bob')]))).toThrow(/Has Humans OCs/);
    expect(() => parseFcssImport(table([row('Alice', '', 'No', value), row('Bob')]))).toThrow(/Can Draw Humans/);
  });

  it('rejects blocklist formula errors and orphaned populated rows', () => {
    expect(() => parseFcssImport(table([row('Alice', '#REF!'), row('Bob')]))).toThrow(/blocklist formula error/);
    for (const column of [1, 3, 4, 5, 6]) {
      const blank = ['', '', 'FALSE', '', '', '', '']; blank[column] = 'saved data';
      expect(() => parseFcssImport(table([row('Alice'), blank, row('Bob')]))).toThrow(/Row 3.*no Santa/);
    }
  });

  it.each(['#REF!', '#N/A', '#VALUE!', '#NAME?', '#NUM!', '#DIV/0!', '#ERROR!', '#CALC!', '#NULL!', '#SPILL!'])('rejects a spreadsheet error as a Santa name: %s', name => {
    expect(() => parseFcssImport(table([row(name), row('Bob')]))).toThrow(/Santa name formula error/);
  });

  it('retains leading and interior blank logical records for safe export alignment', () => {
    const result = parseFcssImport(header.join(',') + '\n\n' + row('Alice').join(',') + '\n\n' + row('Bob').join(','));
    expect(result.importData.rows.map(r => r.sourceRow)).toEqual([3, 5]);
  });

  it('changes the source fingerprint when effective restrictions or identity change', () => {
    const base = parseFcssImport(table([row('Alice'), row('Bob', '', 'All Human'), row('Charlie')]));
    const restricted = parseFcssImport(table([row('Alice', '', 'No', 'No Humans'), row('Bob', '', 'All Human'), row('Charlie')]));
    const renamed = parseFcssImport(table([row('Alice2'), row('Bob', '', 'All Human'), row('Charlie')]));
    expect(restricted.importData.sourceHash).not.toBe(base.importData.sourceHash);
    expect(renamed.importData.sourceHash).not.toBe(base.importData.sourceHash);
  });
});
