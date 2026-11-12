import { describe, expect, it } from 'vitest';
import { ACTIVE_YEAR_KEY, DEFAULT_EVENT_YEAR, emptyPlannerData, importLegacyPlanner,
  plannerHasData, plannerStorageKey, readLegacyPlanner, validEventYear } from './plannerStorage';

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
