import { Participant, Rule } from '../types';
import { GeneratedPairs, generateGenerationHash } from './generatePairs';
import type { FcssImportData, FcssImportResult } from './fcss';

export const DEFAULT_EVENT_YEAR = 2026;
export const ACTIVE_YEAR_KEY = 'secretSantaActiveYear';
export const EVENT_YEARS = Array.from({ length: 100 }, (_, index) => 2000 + index);
const legacyKeys = ['secretSantaParticipants', 'secretSantaAssignments', 'secretSantaInstructions'] as const;

export interface PlannerData {
  participants: Record<string, Participant>;
  assignments: GeneratedPairs | null;
  instructions: string;
  fcssImport?: FcssImportData;
}

type StorageReader = Pick<Storage, 'getItem'>;
type PlannerStorage = Pick<Storage, 'getItem' | 'setItem'>;
export type LegacyPlanner = { status: 'none' } | { status: 'invalid' } | { status: 'ready'; data: PlannerData };

export function validEventYear(value: unknown): number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 2000 && value <= 2099
    ? value : DEFAULT_EVENT_YEAR;
}

export function plannerStorageKey(year: number): string {
  if (validEventYear(year) !== year) throw new Error('Invalid event year.');
  return `secretSantaPlanner:${year}`;
}

export function emptyPlannerData(): PlannerData {
  return { participants: {}, assignments: null, instructions: '' };
}

export function plannerHasData(data: PlannerData): boolean {
  return Object.keys(data.participants).length > 0 || data.assignments !== null || data.instructions.length > 0 || Boolean(data.fcssImport);
}

/** A saved import must still cover the exact roster and original sheet rows. */
export function isFcssImportCurrent(participants: Record<string, Participant>, value: unknown): value is FcssImportData {
  try {
    if (!object(value) || typeof value.sourceHash !== 'string' || value.sourceHash !== generateGenerationHash(participants)
        || !Array.isArray(value.rows) || value.rows.length !== Object.keys(participants).length || !value.rows.length) return false;
    const ids = new Set<string>(), sourceRows = new Set<number>();
    for (const row of value.rows) {
      if (!object(row) || typeof row.participantId !== 'string' || typeof row.name !== 'string'
          || !Number.isSafeInteger(row.sourceRow) || row.sourceRow < 2 || row.sourceRow > 100000
          || ids.has(row.participantId) || sourceRows.has(row.sourceRow)
          || participants[row.participantId]?.id !== row.participantId || participants[row.participantId]?.name !== row.name) return false;
      ids.add(row.participantId); sourceRows.add(row.sourceRow);
    }
    return true;
  } catch { return false; }
}

export function applyFcssImport(current: PlannerData, imported: Pick<FcssImportResult, 'participants' | 'importData'>): PlannerData {
  if (!isFcssImportCurrent(imported.participants, imported.importData)) throw new Error('Invalid FCSS import mapping.');
  return { participants: structuredClone(imported.participants), assignments: null, instructions: current.instructions,
    fcssImport: structuredClone(imported.importData) };
}

/** Explicitly start over rather than silently dropping imported restrictions. */
export function clearFcssImport(current: PlannerData): PlannerData {
  return { ...emptyPlannerData(), instructions: current.instructions };
}

function object(value: unknown): value is Record<string, any> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function legacyParticipants(value: unknown): Record<string, Participant> {
  if (Array.isArray(value)) {
    const ids = new Map<string, string>();
    for (const participant of value) {
      if (!object(participant) || typeof participant.name !== 'string' || !participant.name.trim()
          || ids.has(participant.name) || !Array.isArray(participant.rules)) throw new Error('Invalid saved participants.');
      ids.set(participant.name, crypto.randomUUID());
    }
    return Object.fromEntries(value.map(participant => {
      const id = ids.get(participant.name)!;
      const rules: Rule[] = participant.rules.map((rule: Record<string, unknown>) => {
        const target = typeof rule?.targetParticipant === 'string' ? ids.get(rule.targetParticipant) : undefined;
        if (!target || !['must', 'mustNot'].includes(String(rule.type))) throw new Error('Invalid saved rule.');
        return { type: rule.type as Rule['type'], targetParticipantId: target };
      });
      return [id, { id, name: participant.name, rules, ...(typeof participant.hint === 'string' ? { hint: participant.hint } : {}) }];
    }));
  }
  if (!object(value)) throw new Error('Invalid saved participants.');
  for (const [id, participant] of Object.entries(value)) {
    if (!object(participant) || participant.id !== id || typeof participant.name !== 'string'
        || !Array.isArray(participant.rules) || (participant.hint != null && typeof participant.hint !== 'string')
        || participant.rules.some((rule: unknown) => !object(rule) || !['must', 'mustNot'].includes(rule.type)
          || typeof rule.targetParticipantId !== 'string')) throw new Error('Invalid saved participant.');
  }
  return value as Record<string, Participant>;
}

function legacyAssignments(value: unknown, participants: Record<string, Participant>): GeneratedPairs | null {
  if (value === null) return null;
  if (Array.isArray(value)) {
    if (!value.length) return null;
    const ids = new Map(Object.values(participants).map(participant => [participant.name, participant.id]));
    return { hash: '', pairings: value.map(pair => {
      if (!Array.isArray(pair) || pair.length !== 2 || pair.some(name => typeof name !== 'string')) {
        throw new Error('Invalid saved assignment.');
      }
      return { giver: { id: ids.get(pair[0]) || '', name: pair[0] }, receiver: { id: ids.get(pair[1]) || '', name: pair[1] } };
    }) };
  }
  if (!object(value) || typeof value.hash !== 'string' || !Array.isArray(value.pairings)
      || value.pairings.some(pair => !object(pair) || [pair.giver, pair.receiver].some(person =>
        !object(person) || typeof person.id !== 'string' || typeof person.name !== 'string'))) {
    throw new Error('Invalid saved assignments.');
  }
  return value as GeneratedPairs;
}

/** Yearless storage is read only as a review candidate, never as the current roster. */
export function readLegacyPlanner(storage: StorageReader): LegacyPlanner {
  try {
    const values = legacyKeys.map(key => storage.getItem(key));
    if (values.every(value => value === null)) return { status: 'none' };
    const participants = legacyParticipants(values[0] === null ? {} : JSON.parse(values[0]));
    const assignments = legacyAssignments(values[1] === null ? null : JSON.parse(values[1]), participants);
    const instructions = values[2] === null ? '' : JSON.parse(values[2]);
    if (typeof instructions !== 'string') throw new Error('Invalid saved instructions.');
    const data = { participants, assignments, instructions };
    return plannerHasData(data) ? { status: 'ready', data } : { status: 'none' };
  } catch { return { status: 'invalid' }; }
}

/** One atomic year-scoped write; preserve every original legacy key and other year. */
export function importLegacyPlanner(storage: PlannerStorage, year: number): PlannerData {
  const key = plannerStorageKey(year), existing = storage.getItem(key);
  if (existing !== null && plannerHasData(JSON.parse(existing))) throw new Error('This year already contains data.');
  const legacy = readLegacyPlanner(storage);
  if (legacy.status !== 'ready') throw new Error('Saved data cannot be imported.');
  storage.setItem(key, JSON.stringify(legacy.data));
  return legacy.data;
}
