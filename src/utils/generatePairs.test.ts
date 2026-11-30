import { describe, it, expect, vi } from 'vitest';
import * as fc from 'fast-check';
import { GeneratedPairs, generatePairs, generateGenerationHash, validateGeneratedPairs } from './generatePairs';
import { Participant, Rule } from '../types';
import { parseParticipantsText, ParseSuccess } from './parseParticipants';

describe('generatePairs', () => {
  // Arbitrary to generate valid participant names (non-empty strings)
  const nameArb = fc.string({ minLength: 1 }).map(s => s.trim()).filter(s => s.length > 0);

  // Arbitrary to generate a valid participant
  const participantArb = fc.record({
    id: fc.string(),
    name: nameArb,
    rules: fc.array(
      fc.record({
        type: fc.constantFrom<'must' | 'mustNot'>('must', 'mustNot'),
        targetParticipantId: fc.integer({ min: 0 })
      }),
      { maxLength: 3 }
    )
  });

  // Updated participantsArb to generate valid rule combinations
  const participantsArb = fc.dictionary(
    fc.string(),
    participantArb,
    { minKeys: 2, maxKeys: 10 }
  ).map(participants => {
    // Fix rule IDs and ensure rule consistency
    return Object.fromEntries(
      Object.entries(participants).map(([id, participant]) => {
        const rules = participant.rules
          // Remove duplicate rules for the same target
          .filter((rule, index, self) => 
            index === self.findIndex(r => r.targetParticipantId === rule.targetParticipantId)
          )
          // Ensure valid IDs
          .map(r => ({
            ...r,
            targetParticipantId: Object.keys(participants)[
              r.targetParticipantId % Object.keys(participants).length
            ]
          }));

        // Ensure no more than one MUST rule
        const mustRules = rules.filter(r => r.type === 'must');
        const validRules = mustRules.length > 1 
          ? [mustRules[0], ...rules.filter(r => r.type === 'mustNot')]
          : rules;

        // Remove conflicting MUST/MUST NOT rules
        const mustRule = validRules.find(r => r.type === 'must');
        const finalRules = mustRule
          ? validRules.filter(r => 
              r.type === 'must' || 
              r.targetParticipantId !== mustRule.targetParticipantId
            )
          : validRules;

        return [id, {
          ...participant,
          id,
          rules: finalRules
        }];
      })
    );
  });

  it('should always return valid pairings or null', () => {
    fc.assert(
      fc.property(participantsArb, (participants) => {
        const result = generatePairs(participants);
        
        if (result === null) {
          return true; // Null is a valid result
        }

        // Properties that must hold for valid pairings:
        expect(result.pairings).toHaveLength(Object.keys(participants).length);
        
        const givers = new Set(result.pairings.map(({giver}) => giver.id));
        const receivers = new Set(result.pairings.map(({receiver}) => receiver.id));
        
        // Everyone gives exactly once
        expect(givers.size).toBe(Object.keys(participants).length);
        // Everyone receives exactly once
        expect(receivers.size).toBe(Object.keys(participants).length);
        
        // All MUST rules are respected
        result.pairings.forEach(({giver, receiver}) => {
          const mustRules = participants[giver.id].rules.filter(r => r.type === 'must');
          
          mustRules.forEach(rule => {
            expect(receiver.id).toBe(rule.targetParticipantId);
          });
        });

        // All MUST NOT rules are respected
        result.pairings.forEach(({giver, receiver}) => {
          const mustNotRules = participants[giver.id].rules.filter(r => r.type === 'mustNot');
          
          mustNotRules.forEach(rule => {
            expect(receiver.id).not.toBe(rule.targetParticipantId);
          });
        });

        // Self-assignments are never valid, including explicit self MUST rules.
        result.pairings.forEach(({giver, receiver}) => {
          expect(giver.id).not.toBe(receiver.id);
        });
      })
    );
  });

  it('should return null for impossible configurations', () => {
    // Test case: everyone MUST NOT give to everyone else
    fc.assert(
      fc.property(fc.integer({ min: 2, max: 5 }), (size) => {
        const participants: Record<string, Participant> = {};
        for (let i = 0; i < size; i++) {
          const id = `person${i}`;
          participants[id] = {
            id,
            name: `Person${i}`,
            rules: Object.keys(participants).map(targetId => ({
              type: 'mustNot' as const,
              targetParticipantId: targetId
            }))
          };
        }

        const result = generatePairs(participants);
        expect(result).toBeNull();
      })
    );
  });

  it('should handle circular MUST rules correctly', () => {
    const participants: Record<string, Participant> = {
      'A': { id: 'A', name: 'A', rules: [{ type: 'must', targetParticipantId: 'B' }] },
      'B': { id: 'B', name: 'B', rules: [{ type: 'must', targetParticipantId: 'C' }] },
      'C': { id: 'C', name: 'C', rules: [{ type: 'must', targetParticipantId: 'A' }] },
    };

    const result = generatePairs(participants);
    expect(result?.pairings.map(({giver, receiver}) => [
      participants[giver.id],
      participants[receiver.id],
    ])).toEqual([
      [participants['A'], participants['B']],
      [participants['B'], participants['C']],
      [participants['C'], participants['A']],
    ]);
  });

  it('should return null for invalid rule configurations', () => {
    // Test multiple MUST rules
    const multiMustParticipants: Record<string, Participant> = {
      'A': { 
        id: 'A',
        name: 'A', 
        rules: [
          { type: 'must', targetParticipantId: 'B' },
          { type: 'must', targetParticipantId: 'C' }
        ] 
      },
      'B': { id: 'B', name: 'B', rules: [] },
      'C': { id: 'C', name: 'C', rules: [] },
    };

    expect(generatePairs(multiMustParticipants)).toBeNull();

    // Test conflicting MUST/MUST NOT rules
    const conflictingRulesParticipants: Record<string, Participant> = {
      'A': { 
        id: 'A',
        name: 'A', 
        rules: [
          { type: 'must', targetParticipantId: 'B' },
          { type: 'mustNot', targetParticipantId: 'B' }
        ] 
      },
      'B': { id: 'B', name: 'B', rules: [] },
    };

    expect(generatePairs(conflictingRulesParticipants)).toBeNull();
  });

  it('should support generating complex configurations', () => {
    const parseResult = parseParticipantsText(`
      Alice !Brian !Claire
      Brian !Alice !Claire
      Claire !Brian !Alice
      Ethan !Fiona !Grace !Hannah !Ivy !Jack !Kyle
      Fiona !Ethan !Grace !Hannah !Ivy !Jack !Kyle
      Grace !Fiona !Ethan !Hannah !Ivy !Jack !Kyle
      Hannah !Fiona !Grace !Ethan !Ivy !Jack !Kyle
      Ivy !Fiona !Grace !Hannah !Ethan !Jack !Kyle
      Kyle !Fiona !Grace !Hannah !Ethan !Jack !Ivy
      Logan !Sophie
      Sophie !Logan
      Matthew !Nina !Olivia !Paige !Quinn !Ryan
      Nina !Matthew !Olivia !Paige !Quinn !Ryan
      Olivia !Nina !Matthew !Paige !Quinn !Ryan
      Paige !Nina !Olivia !Matthew !Quinn !Ryan
      Jack !Fiona !Grace !Hannah !Ethan !Ivy !Kyle
      Quinn !Matthew !Nina !Olivia !Paige !Ryan
      Ryan !Quinn !Matthew !Nina !Olivia !Paige
    `);

    expect(parseResult.ok).toBe(true);
    const parseOk = parseResult as ParseSuccess;

    const result = generatePairs(parseOk.participants);
    expect(result).not.toBeNull();
  });

  it('should generate valid pairings for a given complex configuration', () => {
    const parseResult = parseParticipantsText(`
      Alice !Brian !Claire
      Brian !Alice !Claire
      Claire !Brian !Alice
      Ethan !Fiona !Grace !Hannah !Ivy !Jack !Kyle
      Fiona !Ethan !Grace !Hannah !Ivy !Jack !Kyle
      Grace !Fiona !Ethan !Hannah !Ivy !Jack !Kyle
      Hannah !Fiona !Grace !Ethan !Ivy !Jack !Kyle
      Ivy !Fiona !Grace !Hannah !Ethan !Jack !Kyle
      Kyle !Fiona !Grace !Hannah !Ethan !Jack !Ivy
      Logan !Sophie
      Sophie !Logan
      Matthew !Nina !Olivia !Paige !Quinn !Ryan
      Nina !Matthew !Olivia !Paige !Quinn !Ryan
      Olivia !Nina !Matthew !Paige !Quinn !Ryan
      Paige !Nina !Olivia !Matthew !Quinn !Ryan
      Jack !Fiona !Grace !Hannah !Ethan !Ivy !Kyle
      Quinn !Matthew !Nina !Olivia !Paige !Ryan
      Ryan !Quinn !Matthew !Nina !Olivia !Paige
    `);

    expect(parseResult.ok).toBe(true);
    const parseOk = parseResult as ParseSuccess;

    for (let t = 0; t < 100; t++) {
      const generationResult = generatePairs(parseOk.participants);

      expect(generationResult).not.toBeNull();
      const {pairings} = generationResult as GeneratedPairs;

      // Verify each participant gives and receives exactly once
      const givers = new Set(pairings.map(p => p.giver.id));
      const receivers = new Set(pairings.map(p => p.receiver.id));
      expect(givers.size).toBe(Object.keys(parseOk.participants).length);
      expect(receivers.size).toBe(Object.keys(parseOk.participants).length);

      // Verify no self-assignments
      for (const {giver, receiver} of pairings) {
        expect(giver.id).not.toBe(receiver.id);
      }

      // Verify all MUST NOT rules are respected
      for (const {giver, receiver} of pairings) {
        const participant = parseOk.participants[giver.id];
        const mustNotRules = participant.rules.filter(r => r.type === 'mustNot');
        
        for (const rule of mustNotRules) {
          expect(receiver.id).not.toBe(rule.targetParticipantId);
        }
      }

      // Verify all MUST rules are respected
      for (const {giver, receiver} of pairings) {
        const participant = parseOk.participants[giver.id];
        const mustRules = participant.rules.filter(r => r.type === 'must');

        for (const rule of mustRules) {
          expect(receiver.id).toBe(rule.targetParticipantId);
        }
      }
    }
  });
});

const roster = (ids = ['A', 'B', 'C', 'D']): Record<string, Participant> =>
  Object.fromEntries(ids.map(id => [id, { id, name: id, rules: [] }]));

describe('exact matching and export validation', () => {
  it('agrees with an independent permutation oracle for every directed graph of 2–4 participants', () => {
    const permutations = (values: string[]): string[][] => values.length === 0 ? [[]]
      : values.flatMap((value, index) => permutations(values.filter((_, j) => j !== index)).map(rest => [value, ...rest]));
    for (const random of [0, 0.999999]) {
      const spy = vi.spyOn(Math, 'random').mockReturnValue(random);
      try {
        for (const size of [2, 3, 4]) {
          const ids = Array.from({ length: size }, (_, i) => String(i));
          const edges = ids.flatMap(giver => ids.filter(receiver => receiver !== giver).map(receiver => [giver, receiver]));
          const possible = permutations(ids).filter(receivers => receivers.every((receiver, i) => receiver !== ids[i]));
          for (let mask = 0; mask < 2 ** edges.length; mask++) {
            const allowed = new Set(edges.filter((_, i) => mask & (1 << i)).map(edge => edge.join(':')));
            const participants = roster(ids);
            for (const [giver, receiver] of edges) if (!allowed.has(`${giver}:${receiver}`)) {
              participants[giver].rules.push({ type: 'mustNot', targetParticipantId: receiver });
            }
            const feasible = possible.some(receivers => receivers.every((receiver, i) => allowed.has(`${ids[i]}:${receiver}`)));
            const result = generatePairs(participants);
            expect(result !== null, `size=${size} mask=${mask} random=${random}`).toBe(feasible);
            if (result) expect(validateGeneratedPairs(participants, result)).toBe(true);
          }
        }
      } finally { spy.mockRestore(); }
    }
  });

  it('rejects missing targets, self MUST, invalid IDs, and malformed rules without relaxing them', () => {
    const mutations: ((p: Record<string, Participant>) => void)[] = [
      p => { p.A.rules = [{ type: 'must', targetParticipantId: 'A' }]; },
      p => { p.A.rules = [{ type: 'must', targetParticipantId: 'missing' }]; },
      p => { p.A.rules = [{ type: 'mustNot', targetParticipantId: 'missing' }]; },
      p => { p.A.rules = [{ type: 'must', targetParticipantId: '' }]; },
      p => { p.A.id = 'wrong'; },
      p => { p.A.rules = [{ type: 'soft' as Rule['type'], targetParticipantId: 'B' }]; },
      p => { p.A.rules = null as unknown as Rule[]; },
      p => { p.A.name = ' '; },
    ];
    for (const mutate of mutations) {
      const participants = roster(); mutate(participants);
      expect(generatePairs(participants)).toBeNull();
      expect(validateGeneratedPairs(participants, { hash: '', pairings: [] })).toBe(false);
    }
    expect(generatePairs({})).toBeNull();
    expect(generatePairs(roster(['A']))).toBeNull();
  });

  it('does not mutate participants and accepts only a complete, current valid assignment', () => {
    const participants = roster(), before = structuredClone(participants);
    participants.A.rules = [{ type: 'must', targetParticipantId: 'B' }];
    before.A.rules = structuredClone(participants.A.rules);
    const result = generatePairs(participants)!;
    expect(participants).toEqual(before);
    expect(validateGeneratedPairs(participants, result)).toBe(true);
    expect(result.pairings.find(pair => pair.giver.id === 'A')?.receiver.id).toBe('B');
    const invalid: unknown[] = [null, {}, { ...result, hash: 'old' }, { ...result, pairings: result.pairings.slice(1) },
      { ...result, pairings: [...result.pairings, result.pairings[0]] }, { ...result, pairings: [null, ...result.pairings.slice(1)] }];
    const duplicateGiver = structuredClone(result); duplicateGiver.pairings[1].giver = duplicateGiver.pairings[0].giver;
    const duplicateReceiver = structuredClone(result); duplicateReceiver.pairings[1].receiver = duplicateReceiver.pairings[0].receiver;
    const wrongName = structuredClone(result); wrongName.pairings[0].receiver.name = 'Other';
    const unknown = structuredClone(result); unknown.pairings[0].giver.id = 'missing';
    const self = structuredClone(result); self.pairings[0].receiver = self.pairings[0].giver;
    invalid.push(duplicateGiver, duplicateReceiver, wrongName, unknown, self);
    for (const value of invalid) expect(validateGeneratedPairs(participants, value)).toBe(false);
    const brokenMust = structuredClone(result);
    [brokenMust.pairings[0].receiver, brokenMust.pairings[1].receiver] = [brokenMust.pairings[1].receiver, brokenMust.pairings[0].receiver];
    expect(validateGeneratedPairs(participants, brokenMust)).toBe(false);
  });

  it('invalidates assignments when IDs, names, hints, or rules change', () => {
    const participants = roster(), result = generatePairs(participants)!;
    for (const mutate of [
      (p: Record<string, Participant>) => { p.A.name = 'Renamed'; },
      (p: Record<string, Participant>) => { p.A.id = 'another'; },
      (p: Record<string, Participant>) => { p.A.hint = 'new hint'; },
      (p: Record<string, Participant>) => { p.A.rules = [{ type: 'mustNot', targetParticipantId: 'B' }]; },
      (p: Record<string, Participant>) => { p.E = { id: 'E', name: 'E', rules: [] }; },
    ]) {
      const changed = structuredClone(participants); mutate(changed);
      expect(generateGenerationHash(changed)).not.toBe(result.hash);
      expect(validateGeneratedPairs(changed, result)).toBe(false);
    }
    const reordered = Object.fromEntries(Object.entries(participants).reverse());
    expect(generateGenerationHash(reordered)).toBe(result.hash);
    expect(validateGeneratedPairs(reordered, result)).toBe(true);
  });
});
