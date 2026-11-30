import { describe, expect, it } from 'vitest';
import { ACTIVE_YEAR_KEY, DEFAULT_EVENT_YEAR, emptyPlannerData, importLegacyPlanner,
  plannerHasData, plannerStorageKey, readLegacyPlanner, validEventYear } from './plannerStorage';
import { applyFcssImport, clearFcssImport, isFcssImportCurrent } from './plannerStorage';
import { parseFcssImport } from './fcss';

function storage(initial: Record<string, string> = {}) {
  const values = new Map(Object.entries(initial));
  return { values, getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value); } };
}
const participants = {
  a: { id: 'a', name: 'Maple', hint: 'Original hint', rules: [{ type: 'mustNot', targetParticipantId: 'b' }] },
  b: { id: 'b', name: 'Rudolph', rules: [] },
};
const assignments = { hash: 'reviewed-generation', pairings: [{ giver: { id: 'a', name: 'Maple' }, receiver: { id: 'b', name: 'Rudolph' } }] };
const legacy = { secretSantaParticipants: JSON.stringify(participants), secretSantaAssignments: JSON.stringify(assignments),
  secretSantaInstructions: JSON.stringify('Old event instructions') };

describe('year-scoped planner storage', () => {
  it('starts in 2026 and accepts only supported integer years', () => {
    expect(DEFAULT_EVENT_YEAR).toBe(2026);
    expect(validEventYear(2025)).toBe(2025);
    for (const invalid of [undefined, null, '2025', 2026.5, 1999, 2100]) expect(validEventYear(invalid)).toBe(2026);
    expect(() => plannerStorageKey(2100)).toThrow();
  });

  it('opening a new year never loads or rewrites legacy data', () => {
    const saved = storage(legacy), before = [...saved.values];
    expect(saved.getItem(plannerStorageKey(2026))).toBeNull();
    expect(plannerHasData(emptyPlannerData())).toBe(false);
    const candidate = readLegacyPlanner(saved);
    expect(candidate).toEqual({ status: 'ready', data: { participants, assignments, instructions: 'Old event instructions' } });
    expect([...saved.values]).toEqual(before);
  });

  it('explicit import preserves rules, assignments, hints, instructions, legacy data, and another year', () => {
    const current = { ...emptyPlannerData(), instructions: '2026 instructions' };
    const saved = storage({ ...legacy, [plannerStorageKey(2026)]: JSON.stringify(current), [ACTIVE_YEAR_KEY]: '2026' });
    const imported = importLegacyPlanner(saved, 2025);
    expect(imported).toEqual({ participants, assignments, instructions: 'Old event instructions' });
    expect(JSON.parse(saved.getItem(plannerStorageKey(2025))!)).toEqual(imported);
    expect(JSON.parse(saved.getItem(plannerStorageKey(2026))!)).toEqual(current);
    for (const [key, value] of Object.entries(legacy)) expect(saved.getItem(key)).toBe(value);
    expect(saved.getItem(ACTIVE_YEAR_KEY)).toBe('2026');
  });

  it('rejects replacing any existing yearly roster, assignment, or instruction data', () => {
    for (const existing of [{ ...emptyPlannerData(), participants }, { ...emptyPlannerData(), assignments },
      { ...emptyPlannerData(), instructions: 'Do not replace' }]) {
      const saved = storage({ ...legacy, [plannerStorageKey(2026)]: JSON.stringify(existing) });
      const before = [...saved.values];
      expect(() => importLegacyPlanner(saved, 2026)).toThrow(/already contains/);
      expect([...saved.values]).toEqual(before);
    }
    const empty = storage({ ...legacy, [plannerStorageKey(2026)]: JSON.stringify(emptyPlannerData()) });
    expect(importLegacyPlanner(empty, 2026).participants).toEqual(participants);
  });

  it('migrates the original array format while retaining rule targets and pairing identities', () => {
    const saved = storage({ secretSantaParticipants: JSON.stringify([
      { name: 'Maple', hint: 'Original hint', rules: [{ type: 'mustNot', targetParticipant: 'Rudolph' }] },
      { name: 'Rudolph', rules: [] },
    ]), secretSantaAssignments: JSON.stringify([['Maple', 'Rudolph']]) });
    const imported = importLegacyPlanner(saved, 2025), people = Object.values(imported.participants);
    const maple = people.find(person => person.name === 'Maple')!, rudolph = people.find(person => person.name === 'Rudolph')!;
    expect(maple.rules).toEqual([{ type: 'mustNot', targetParticipantId: rudolph.id }]);
    expect(maple.hint).toBe('Original hint');
    expect(imported.assignments?.pairings[0]).toEqual({ giver: { id: maple.id, name: 'Maple' }, receiver: { id: rudolph.id, name: 'Rudolph' } });
    expect(imported.assignments?.hash).toBe(''); // Existing changed-data warning requests review.
  });

  it('preserves unreadable saved data and refuses a destructive partial migration', () => {
    for (const invalid of ['{broken', JSON.stringify([{ name: 'Maple', rules: [{ type: 'must', targetParticipant: 'Missing' }] }])]) {
      const saved = storage({ ...legacy, secretSantaParticipants: invalid }), before = [...saved.values];
      expect(readLegacyPlanner(saved)).toEqual({ status: 'invalid' });
      expect(() => importLegacyPlanner(saved, 2026)).toThrow();
      expect([...saved.values]).toEqual(before);
    }
  });

  it('keeps complete year records independent when moving between years', () => {
    const saved = storage();
    saved.setItem(plannerStorageKey(2025), JSON.stringify({ participants, assignments, instructions: '2025' }));
    saved.setItem(plannerStorageKey(2026), JSON.stringify(emptyPlannerData()));
    saved.setItem(plannerStorageKey(2026), JSON.stringify({ ...emptyPlannerData(), instructions: '2026' }));
    expect(JSON.parse(saved.getItem(plannerStorageKey(2025))!)).toEqual({ participants, assignments, instructions: '2025' });
    expect(JSON.parse(saved.getItem(plannerStorageKey(2026))!).participants).toEqual({});
  });
});

describe('reviewed FCSS year imports', () => {
  const fixture = () => parseFcssImport([
    'Santa,Blocklist,Blocklist set,Has Humans OCs?,Can Draw Humans?,Recipient,IO Link',
    'Maple,,FALSE,No,Yes,,', ',,,,,,', 'Rudolph,,FALSE,No,Yes,,',
  ].join('\n'));

  it('explicit apply replaces only the roster and assignments while retaining instructions and original sheet rows', () => {
    const current = { ...emptyPlannerData(), participants, assignments, instructions: 'Keep these instructions' } as any;
    const original = structuredClone(current), imported = fixture();
    const result = applyFcssImport(current, imported);
    expect(result.instructions).toBe(current.instructions);
    expect(result.assignments).toBeNull();
    expect(result.fcssImport?.rows.map(row => row.sourceRow)).toEqual([2, 4]);
    expect(result.participants).toEqual(imported.participants);
    expect(current).toEqual(original);
    expect(isFcssImportCurrent(result.participants, result.fcssImport)).toBe(true);
    const saved = storage({ [plannerStorageKey(2025)]: JSON.stringify(current) });
    saved.setItem(plannerStorageKey(2026), JSON.stringify(result));
    expect(JSON.parse(saved.getItem(plannerStorageKey(2025))!)).toEqual(original);
    const restored = JSON.parse(saved.getItem(plannerStorageKey(2026))!);
    expect(isFcssImportCurrent(restored.participants, restored.fcssImport)).toBe(true);
    imported.importData.rows[0].name = 'Changed outside planner';
    expect(result.fcssImport?.rows[0].name).toBe('Maple');
  });

  it('rejects stale or malformed mappings rather than trusting saved row positions', () => {
    for (const mutate of [
      (data: any) => { data.sourceHash = 'stale'; },
      (data: any) => { data.rows[0].name = 'Wrong Santa'; },
      (data: any) => { data.rows[0].participantId = 'unknown'; },
      (data: any) => { data.rows[0].sourceRow = 1; },
      (data: any) => { data.rows[0].sourceRow = 2.5; },
      (data: any) => { data.rows[0].sourceRow = 100001; },
      (data: any) => { data.rows[1].sourceRow = data.rows[0].sourceRow; },
      (data: any) => { data.rows[1].participantId = data.rows[0].participantId; },
      (data: any) => { data.rows.pop(); },
    ]) {
      const imported = fixture(); mutate(imported.importData);
      expect(isFcssImportCurrent(imported.participants, imported.importData)).toBe(false);
      expect(() => applyFcssImport(emptyPlannerData(), imported)).toThrow(/mapping/);
    }
    const imported = fixture();
    imported.participants[imported.importData.rows[0].participantId].rules.push({ type: 'mustNot', targetParticipantId: imported.importData.rows[1].participantId });
    expect(isFcssImportCurrent(imported.participants, imported.importData)).toBe(false);
    const malformed = fixture();
    (malformed.participants[malformed.importData.rows[0].participantId] as any).rules = null;
    expect(isFcssImportCurrent(malformed.participants, malformed.importData)).toBe(false);
  });

  it('clearing imported mode also clears its roster and assignments while keeping instructions', () => {
    const planner = applyFcssImport({ ...emptyPlannerData(), instructions: 'Keep me' }, fixture());
    const cleared = clearFcssImport(planner);
    expect(cleared).toEqual({ participants: {}, assignments: null, instructions: 'Keep me' });
    expect(planner.fcssImport?.rows).toHaveLength(2);
  });
});
