import { Participants } from '../types';
import { generateGenerationHash } from './generatePairs';

export interface FcssImportData {
  rows: { participantId: string; name: string; sourceRow: number }[];
  sourceHash: string;
}

export interface FcssImportResult {
  participants: Participants;
  importData: FcssImportData;
  warnings: string[];
  blockedPairs: number;
  humanRestrictedPairs: number;
}

const headers = ['Santa', 'Blocklist', 'Blocklist set', 'Has Humans OCs?', 'Can Draw Humans?', 'Recipient', 'IO Link'];
const normalize = (value: string) => value.trim().toLowerCase();
const sheetError = /^#(?:REF!|N\/A|VALUE!|NAME\?|NUM!|DIV\/0!|ERROR!|CALC!|NULL!|SPILL!)/i;

/** CSV and Sheets clipboard TSV: quoted cells, embedded newlines, and doubled quotes. */
function readTable(text: string, delimiter: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], cell = '', quoted = false, closed = false;
  const finishCell = () => { row.push(cell); cell = ''; closed = false; };
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (quoted) {
      if (char === '"') {
        if (text[i + 1] === '"') { cell += '"'; i++; }
        else { quoted = false; closed = true; }
      } else if (char === '\r') {
        cell += '\n';
        if (text[i + 1] === '\n') i++;
      } else cell += char;
    } else if (char === delimiter) finishCell();
    else if (char === '\n' || char === '\r') {
      finishCell(); rows.push(row); row = [];
      if (char === '\r' && text[i + 1] === '\n') i++;
    } else if (char === '"' && cell === '' && !closed) quoted = true;
    else {
      if (closed || char === '"') throw new Error('Malformed quoted cell. Export CSV or copy the complete range directly from Google Sheets.');
      cell += char;
    }
  }
  if (quoted) throw new Error('Unclosed quoted cell. Export or copy the complete range from Google Sheets.');
  finishCell(); rows.push(row);
  return rows;
}

/** Import the complete Temporary Sorting Data A:G snapshot; never guess missing metadata. */
export function parseFcssImport(text: string): FcssImportResult {
  if (typeof text !== 'string' || !text.trim()) throw new Error('Import Temporary Sorting Data columns A:G with their header row and complete roster.');
  const clean = text.replace(/^\uFEFF/, '');
  const delimiter = clean.split(/\r?\n/, 1)[0].includes('\t') ? '\t' : ',';
  const table = readTable(clean, delimiter);
  if (table[0].length < headers.length || !headers.every((header, index) => table[0][index].trim() === header)
      || table[0].slice(headers.length).some(value => value.trim())) {
    throw new Error('Expected Temporary Sorting Data headers in A:G: ' + headers.join(', ') + '. Include row 1 and keep the original column order.');
  }
  const records: { participantId: string; name: string; sourceRow: number; blocks: string[]; humans: string; comfort: string }[] = [];
  const byName = new Map<string, string>();
  let existingAssignments = 0;
  for (let index = 1; index < table.length; index++) {
    const cells = table[index], sourceRow = index + 1;
    if (cells.slice(headers.length).some(value => value.trim())) {
      throw new Error(`Row ${sourceRow} has data after column G. Import the reviewed A:G columns only.`);
    }
    const name = (cells[0] ?? '').trim();
    if (!name) {
      if ([cells[1], cells[3], cells[4], cells[5], cells[6]].some(value => value?.trim())) {
        throw new Error(`Row ${sourceRow} has restrictions, metadata, or assignments but no Santa name.`);
      }
      continue; // Unchecked C templates and blank records keep their logical sheet-row offsets.
    }
    if (cells.length < headers.length) throw new Error(`Row ${sourceRow}: expected seven columns A:G. Check CSV quoting and include empty cells.`);
    if (sheetError.test(name)) throw new Error(`Row ${sourceRow} has a Santa name formula error. Fix it in Sheets before importing.`);
    if (/[\u0000-\u001f\u007f]/.test(name)) throw new Error(`Row ${sourceRow} has an invalid Santa name.`);
    const key = normalize(name);
    if (byName.has(key)) throw new Error(`Row ${sourceRow}: duplicate Santa name "${name}" (names ignore case and surrounding spaces).`);
    const humans = normalize(cells[3]), comfort = normalize(cells[4]);
    if (!['all human', 'some human', 'no'].includes(humans)) {
      throw new Error(`Row ${sourceRow}: Has Humans OCs? must be All Human, Some Human, or No.`);
    }
    if (!['yes', 'no humans'].includes(comfort)) {
      throw new Error(`Row ${sourceRow}: Can Draw Humans? must be Yes or No Humans.`);
    }
    const blockText = cells[1].trim();
    if (sheetError.test(blockText)) {
      throw new Error(`Row ${sourceRow} has a blocklist formula error. Fix it in Sheets before importing.`);
    }
    const blocks = normalize(blockText) === 'no previous recipients!' ? []
      : Array.from(new Set(blockText.split(/[,\r\n]+/).map(normalize).filter(Boolean)));
    const participantId = `fcss:${key}`;
    byName.set(key, participantId);
    if (cells[5].trim() || cells[6].trim()) existingAssignments++;
    records.push({ participantId, name, sourceRow, blocks, humans, comfort });
  }
  if (records.length < 2) throw new Error('Import at least two participants from the complete Temporary Sorting Data roster.');
  const participants: Participants = {};
  const warnings: string[] = [];
  if (existingAssignments) warnings.push(`Existing F:G assignments on ${existingAssignments} row${existingAssignments === 1 ? '' : 's'} are ignored; generating creates a new proposal.`);
  let blockedPairs = 0, humanRestrictedPairs = 0;
  for (const record of records) {
    const excluded = new Set<string>(), absent: string[] = [];
    for (const name of record.blocks) {
      const target = byName.get(name);
      if (!target) absent.push(name);
      else if (target !== record.participantId) excluded.add(target);
    }
    blockedPairs += excluded.size;
    if (absent.length) warnings.push(`Row ${record.sourceRow}: blocklist names absent from this roster: ${absent.join(', ')}. Review for typos or historical participants; these names cannot be matched.`);
    if (record.comfort === 'no humans') {
      for (const target of records) {
        if (target.participantId !== record.participantId && target.humans === 'all human') {
          humanRestrictedPairs++;
          excluded.add(target.participantId);
        }
      }
    }
    participants[record.participantId] = { id: record.participantId, name: record.name,
      rules: Array.from(excluded).sort().map(targetParticipantId => ({ type: 'mustNot', targetParticipantId })) };
  }
  return { participants,
    importData: { rows: records.map(({ participantId, name, sourceRow }) => ({ participantId, name, sourceRow })),
      sourceHash: generateGenerationHash(participants) },
    warnings, blockedPairs, humanRestrictedPairs };
}
