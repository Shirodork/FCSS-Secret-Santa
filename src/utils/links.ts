import { encryptText } from "./crypto";
import { ReceiverData } from "../types";
import type { Participants } from '../types';
import type { FcssImportData } from './fcss';
import { GeneratedPairs, validateGeneratedPairs } from './generatePairs';
import { isFcssImportCurrent } from './plannerStorage';

export async function generateAssignmentLink(giver: string, receiver: string, receiverHint?: string, instructions?: string) {
  const baseUrl = new URL(import.meta.env.BASE_URL, window.location.origin);
  const pairingUrl = new URL('pairing/', baseUrl);
  
  // If there's a hint, encrypt a JSON object
  const dataToEncrypt = receiverHint
    ? JSON.stringify({ name: receiver, hint: receiverHint } as ReceiverData)
    : receiver;
    
  const encryptedReceiver = await encryptText(dataToEncrypt);
  const params = new URLSearchParams({
    from: giver,
    to: encryptedReceiver,
  });
  
  if (instructions?.trim()) {
    params.set('info', instructions.trim());
  }

  pairingUrl.search = params.toString();
  return pairingUrl.toString();
}

export interface AssignmentExportRow {
  giverId: string;
  santa: string;
  recipient: string;
  revealLink: string;
}

export function canExportAssignments(participants: Participants, assignments: unknown, imported?: FcssImportData): boolean {
  return validateGeneratedPairs(participants, assignments) && (imported === undefined || isFcssImportCurrent(participants, imported));
}

export async function buildAssignmentExport(participants: Participants, assignments: GeneratedPairs,
  instructions?: string, imported?: FcssImportData): Promise<AssignmentExportRow[]> {
  const assertCurrent = () => {
    if (!canExportAssignments(participants, assignments, imported)) throw new Error('Assignments or imported rows changed. Regenerate or reimport before exporting.');
  };
  assertCurrent();
  const rows = await Promise.all(assignments.pairings.map(async ({ giver, receiver }) => ({
    giverId: giver.id, santa: participants[giver.id].name, recipient: participants[receiver.id].name,
    // FCSS imports contain no references or private hints. Generic planner hints remain supported.
    revealLink: await generateAssignmentLink(participants[giver.id].name, participants[receiver.id].name,
      imported ? undefined : participants[receiver.id].hint, instructions),
  })));
  assertCurrent();
  return rows;
}

function spreadsheetText(value: string): string {
  return /^[\s\u0000-\u001f]*[=+\-@]/.test(value) || /^[\t\r\n]/.test(value) ? "'" + value : value;
}

function delimitedCell(value: string, delimiter: ',' | '\t', alwaysQuote = false): string {
  const safe = spreadsheetText(value);
  return alwaysQuote || safe.includes(delimiter) || /["\r\n]/.test(safe) ? '"' + safe.replace(/"/g, '""') + '"' : safe;
}

/** Genuine RFC-style comma-separated records, including personalized reveal links. */
export function generateCSV(rows: AssignmentExportRow[]): string {
  return [['Santa', 'Recipient', 'Reveal link'], ...rows.map(row => [row.santa, row.recipient, row.revealLink])]
    .map(row => row.map(value => delimitedCell(value, ',', true)).join(',')).join('\r\n');
}

/** No headers: row 1 of the clipboard goes to sheet row 2, including blank slots. */
export function generateFcssColumns(participants: Participants, assignments: GeneratedPairs, imported: FcssImportData,
  exports: AssignmentExportRow[], orderConfirmed: boolean): string {
  if (!orderConfirmed || !canExportAssignments(participants, assignments, imported)) throw new Error('Confirm the unchanged sheet order and current assignments before copying.');
  const byGiver = new Map(exports.map(row => [row.giverId, row]));
  if (exports.length !== imported.rows.length || byGiver.size !== exports.length) throw new Error('Incomplete export mapping.');
  const pairs = new Map(assignments.pairings.map(pair => [pair.giver.id, pair.receiver.id]));
  const rows = Array.from({ length: Math.max(...imported.rows.map(row => row.sourceRow)) - 1 }, () => ['', '']);
  for (const source of imported.rows) {
    const item = byGiver.get(source.participantId);
    if (!item || item.santa !== source.name || item.recipient !== participants[pairs.get(source.participantId)!]?.name
        || typeof item.revealLink !== 'string' || !/^https?:\/\//.test(item.revealLink)) throw new Error('Export no longer matches the imported sheet rows.');
    rows[source.sourceRow - 2] = [item.recipient, item.revealLink];
  }
  return rows.map(row => row.map(value => delimitedCell(value, '\t')).join('\t')).join('\n');
}
