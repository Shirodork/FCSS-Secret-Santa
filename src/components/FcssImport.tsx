import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Participants } from '../types';
import { parseFcssImport, FcssImportData, FcssImportResult } from '../utils/fcss';
import { isFcssImportCurrent } from '../utils/plannerStorage';

interface FcssImportProps {
  year: number;
  participants: Participants;
  imported?: FcssImportData;
  onApply: (result: FcssImportResult) => void;
  onClear: () => void;
  onGeneratePairs: () => void;
}

function ImportedRoster({ participants, rows }: { participants: Participants; rows: FcssImportData['rows'] }) {
  const { t } = useTranslation();
  return <ul className="max-h-72 overflow-auto divide-y rounded border border-gray-200 bg-white px-3">
    {rows.map(row => {
      const person = participants[row.participantId];
      return <li key={row.participantId} className="py-2 text-sm">
        <span className="font-semibold text-gray-900">{row.name}</span>{' '}
        <span className="text-gray-500">{t('fcss.sourceRow', { row: row.sourceRow })}</span>
        {!!person?.rules.length && <details className="mt-1 text-gray-600">
          <summary className="cursor-pointer">{t('fcss.restrictions', { count: person.rules.length })}</summary>
          <p>{t('rules.mustNotBePairedWith')}: {person.rules.map(rule => participants[rule.targetParticipantId]?.name).filter(Boolean).join(', ')}</p>
        </details>}
      </li>;
    })}
  </ul>;
}

export function FcssImport({ year, participants, imported, onApply, onClear, onGeneratePairs }: FcssImportProps) {
  const { t } = useTranslation();
  const [text, setText] = useState(''), [showPaste, setShowPaste] = useState(false);
  const [preview, setPreview] = useState<FcssImportResult | null>(null);
  const [error, setError] = useState(''), [loading, setLoading] = useState(false), [applied, setApplied] = useState(false);
  const request = useRef(0), fileInput = useRef<HTMLInputElement>(null);
  const current = imported ? isFcssImportCurrent(participants, imported) : false;
  const review = (input: string) => {
    setPreview(null); setError(''); setApplied(false);
    try { setPreview(parseFcssImport(input)); }
    catch (reason) { setError(reason instanceof Error ? reason.message : t('fcss.readFailed')); }
  };
  const readFile = async (file?: File) => {
    const token = ++request.current;
    setPreview(null); setError(''); setApplied(false);
    if (!file) { setLoading(false); return; }
    setLoading(true);
    try {
      const contents = await file.text();
      if (request.current === token) review(contents);
    } catch { if (request.current === token) setError(t('fcss.readFailed')); }
    finally { if (request.current === token) setLoading(false); }
  };
  const cancelReview = () => {
    request.current++; setPreview(null); setError(''); setLoading(false); setText('');
    if (fileInput.current) fileInput.current.value = '';
  };
  return <section className="space-y-3 rounded border border-blue-200 bg-blue-50 p-3">
    <h2 className="font-semibold text-gray-900">{t('fcss.title')}</h2>
    <p className="text-sm text-gray-700">{t('fcss.uploadHelp')}</p>
    <label className="block text-sm font-semibold text-gray-800" htmlFor="fcss-csv-file">{t('fcss.uploadLabel')}</label>
    <input ref={fileInput} id="fcss-csv-file" type="file" accept=".csv,text/csv,text/tab-separated-values,.tsv"
      onChange={event => { void readFile(event.target.files?.[0]); }} className="block w-full text-sm text-gray-800" />
    <button type="button" className="text-sm text-blue-800 underline" aria-expanded={showPaste}
      onClick={() => setShowPaste(value => !value)}>{t('fcss.pasteToggle')}</button>
    {showPaste && <div className="space-y-2">
      <label htmlFor="fcss-paste" className="block text-sm text-gray-800">{t('fcss.pasteLabel')}</label>
      <textarea id="fcss-paste" value={text} onChange={event => {
        request.current++; setLoading(false); setText(event.target.value); setPreview(null); setError(''); setApplied(false);
      }} className="h-40 w-full rounded border border-gray-300 bg-white p-2 font-mono text-sm text-gray-900" />
      <button type="button" disabled={!text.trim() || loading} onClick={() => review(text)}
        className="rounded bg-blue-700 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50">{t('fcss.reviewPaste')}</button>
    </div>}
    {loading && <p role="status" className="text-sm text-gray-700">{t('fcss.loading')}</p>}
    {error && <p role="alert" className="whitespace-pre-wrap rounded bg-red-50 p-2 text-sm text-red-800">{error}</p>}
    {preview && <div className="space-y-3 rounded border border-blue-300 bg-white p-3">
      <h3 className="font-semibold text-gray-900">{t('fcss.previewTitle')}</h3>
      <p className="text-sm text-gray-800">{t('fcss.summary', { participants: preview.importData.rows.length,
        blocked: preview.blockedPairs, human: preview.humanRestrictedPairs })}</p>
      {!!preview.warnings.length && <div className="rounded bg-amber-50 p-2 text-sm text-amber-900">
        <p className="font-semibold">{t('fcss.warningsTitle')}</p>
        <ul className="list-disc pl-5">{preview.warnings.map((warning, index) => <li key={index}>{warning}</li>)}</ul>
      </div>}
      <ImportedRoster participants={preview.participants} rows={preview.importData.rows} />
      <p className="text-sm text-gray-700">{t('fcss.replaceNotice', { year })}</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => {
          try { onApply(preview); cancelReview(); setApplied(true); }
          catch { setError(t('fcss.invalidImport')); }
        }} className="rounded bg-blue-700 px-3 py-2 font-semibold text-white hover:bg-blue-800">{t('fcss.apply', { year })}</button>
        <button type="button" onClick={cancelReview} className="rounded border border-gray-400 px-3 py-2 text-gray-800">{t('fcss.cancel')}</button>
      </div>
    </div>}
    {applied && <p role="status" className="text-sm text-green-800">{t('fcss.importApplied')}</p>}
    {imported && <div className="space-y-3 border-t border-blue-200 pt-3">
      <h3 className="font-semibold text-gray-900">{t('fcss.importedTitle', { count: Object.keys(participants).length })}</h3>
      <p className="text-sm text-gray-700">{t('fcss.locked')}</p>
      {current ? <ImportedRoster participants={participants} rows={imported.rows} />
        : <p role="alert" className="text-sm text-red-800">{t('fcss.invalidImport')}</p>}
      <button type="button" disabled={!current} onClick={onGeneratePairs}
        className="w-full rounded bg-green-700 p-2 font-semibold text-white hover:bg-green-800 disabled:opacity-50">{t('participants.generatePairs')}</button>
      <button type="button" className="text-sm text-red-800 underline" onClick={() => {
        if (window.confirm(t('fcss.clearConfirm', { year }))) { onClear(); cancelReview(); setApplied(false); }
      }}>{t('fcss.clear')}</button>
    </div>}
  </section>;
}
