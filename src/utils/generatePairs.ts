import { Participant, Rule } from "../types";

export function checkRules(rules: Rule[]): string | null {
  if (!Array.isArray(rules) || rules.some(rule => !rule
      || !['must', 'mustNot'].includes(rule.type)
      || typeof rule.targetParticipantId !== 'string' || !rule.targetParticipantId)) {
    return 'errors.invalidPairs';
  }
  const mustRules = rules.filter(r => r.type === 'must');
  if (mustRules.length > 1) {
    return 'errors.multipleMustRules';
  } else if (mustRules.length === 1) {
    if (rules.some(r => r.type === 'mustNot' && r.targetParticipantId === mustRules[0].targetParticipantId)) {
      return 'errors.conflictingRules';
    }
  }

  return null;
}

export function generateGenerationHash(participants: Record<string, Participant>): string {
  // A deterministic change fingerprint, not a security signature.
  return JSON.stringify(Object.keys(participants).sort().map(id => {
    const participant = participants[id];
    return {
      id, participantId: participant.id, name: participant.name, hint: participant.hint ?? null,
      rules: participant.rules.map(rule => ({ type: rule.type, targetParticipantId: rule.targetParticipantId }))
        .sort((a, b) => a.type.localeCompare(b.type) || a.targetParticipantId.localeCompare(b.targetParticipantId)),
    };
  }));
}

export type GeneratedPairs = {
  hash: string;
  pairings: {
    giver: {id: string; name: string};
    receiver: {id: string; name: string};
  }[];
};

function candidatesFor(participants: Record<string, Participant>): Map<string, string[]> | null {
  if (!participants || typeof participants !== 'object' || Array.isArray(participants)) return null;
  const ids = Object.keys(participants);
  if (ids.length < 2) return null;
  const knownIds = new Set(ids);
  for (const id of ids) {
    const participant = participants[id];
    if (!id || !participant || participant.id !== id || typeof participant.name !== 'string'
        || !participant.name.trim() || (participant.hint != null && typeof participant.hint !== 'string')
        || checkRules(participant.rules)) return null;
    if (participant.rules.some(rule => !knownIds.has(rule.targetParticipantId)
        || (rule.type === 'must' && rule.targetParticipantId === id))) return null;
  }
  return new Map(ids.map(id => {
    const rules = participants[id].rules;
    const forced = rules.find(rule => rule.type === 'must');
    const excluded = new Set(rules.filter(rule => rule.type === 'mustNot').map(rule => rule.targetParticipantId));
    return [id, ids.filter(target => target !== id && !excluded.has(target)
      && (!forced || target === forced.targetParticipantId))];
  }));
}

function shuffled<T>(values: T[]): T[] {
  const result = values.slice();
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

/** Exact bipartite matching: move earlier choices along augmenting paths, never relax rules. */
export function generatePairs(participants: Record<string, Participant>): GeneratedPairs | null {
  const candidates = candidatesFor(participants);
  if (!candidates) return null;
  const ids = Array.from(candidates.keys());
  for (const [id, options] of candidates) candidates.set(id, shuffled(options));
  const owners = new Map<string, string>();
  const augment = (giver: string, visited: Set<string>): boolean => {
    for (const receiver of candidates.get(giver)!) {
      if (visited.has(receiver)) continue;
      visited.add(receiver);
      const owner = owners.get(receiver);
      if (owner === undefined || augment(owner, visited)) {
        owners.set(receiver, giver);
        return true;
      }
    }
    return false;
  };
  const order = shuffled(ids).sort((a, b) => candidates.get(a)!.length - candidates.get(b)!.length);
  for (const giver of order) if (!augment(giver, new Set())) return null;
  const receivers = new Map(Array.from(owners, ([receiver, giver]) => [giver, receiver]));
  return {
    hash: generateGenerationHash(participants),
    pairings: ids.map(id => {
      const receiver = receivers.get(id)!;
      return { giver: { id, name: participants[id].name },
        receiver: { id: receiver, name: participants[receiver].name } };
    }),
  };
}

/** Validate stored/exported results against the current roster and every hard constraint. */
export function validateGeneratedPairs(participants: Record<string, Participant>, assignments: unknown): boolean {
  try {
    const candidates = candidatesFor(participants);
    if (!candidates || !assignments || typeof assignments !== 'object') return false;
    const result = assignments as GeneratedPairs;
    if (result.hash !== generateGenerationHash(participants) || !Array.isArray(result.pairings)
        || result.pairings.length !== candidates.size) return false;
    const givers = new Set<string>(), receivers = new Set<string>();
    for (const pair of result.pairings) {
      if (!pair?.giver || !pair.receiver || typeof pair.giver.id !== 'string'
          || typeof pair.receiver.id !== 'string') return false;
      const giver = pair.giver.id, receiver = pair.receiver.id;
      if (!candidates.get(giver)?.includes(receiver) || givers.has(giver) || receivers.has(receiver)
          || pair.giver.name !== participants[giver].name
          || pair.receiver.name !== participants[receiver].name) return false;
      givers.add(giver); receivers.add(receiver);
    }
    return true;
  } catch {
    return false;
  }
}
