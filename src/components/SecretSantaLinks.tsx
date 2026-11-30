import React, { useEffect, useRef, useState } from 'react';
import { DownloadSimple } from '@phosphor-icons/react';
import { useTranslation } from 'react-i18next';
import { CopyButton } from './CopyButton';
import { buildAssignmentExport, canExportAssignments, generateCSV, generateFcssColumns } from '../utils/links';
import { Participant } from '../types';
import { GeneratedPairs } from '../utils/generatePairs';
import type { FcssImportData } from '../utils/fcss';

interface SecretSantaLinksProps {
  assignments: GeneratedPairs;
  instructions?: string;
  participants: Record<string, Participant>;
  imported?: FcssImportData;
  year: number;
  onGeneratePairs: () => void;
}

export function SecretSantaLinks({ assignments, instructions, participants, imported, year, onGeneratePairs }: SecretSantaLinksProps) {
  const { t } = useTranslation();
  const [preparing, setPreparing] = useState(false), [error, setError] = useState('');
  const [confirmation, setConfirmation] = useState({ version: '', checked: false });
  const busy = useRef(false), mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const valid = canExportAssignments(participants, assignments, imported);
  const version = JSON.stringify({ participants, assignments, instructions, imported, year });
  const orderConfirmed = confirmation.version === version && confirmation.checked;
  const current = useRef({ version, valid, orderConfirmed });
  current.current = { version, valid, orderConfirmed };
  const prepare = async () => {
    if (busy.current || !current.current.valid) throw new Error('Export unavailable.');
    const started = version;
    busy.current = true; setPreparing(true); setError('');
    try {
      const rows = await buildAssignmentExport(participants, assignments, instructions, imported);
      if (!mounted.current || current.current.version !== started || !current.current.valid) throw new Error('Export changed while preparing.');
      return rows;
    } finally { busy.current = false; if (mounted.current) setPreparing(false); }
  };
  const handleExportCSV = async () => {
    try {
      const rows = await prepare();
      const blob = new Blob(['\uFEFF', generateCSV(rows)], { type: 'text/csv;charset=utf-8' });
      const url = window.URL.createObjectURL(blob), link = document.createElement('a');
      try {
        link.href = url; link.download = `secret-santa-${year}-assignments.csv`;
        document.body.appendChild(link); link.click(); link.remove();
      } finally { window.URL.revokeObjectURL(url); }
    } catch { if (mounted.current) setError(t('links.exportFailed')); }
  };
  const copyError = () => { if (mounted.current) setError(t('links.copyFailed')); };
  const pairings = valid ? assignments.pairings.slice().sort((a, b) => a.giver.name.localeCompare(b.giver.name)) : [];

  return <div className="space-y-3">
    {!valid && <div role="alert" className="space-y-2 rounded border border-amber-400 bg-amber-50 p-3 text-amber-950">
      <p>{t('links.invalidAssignments')}</p>
      <button type="button" className="rounded border border-amber-600 px-3 py-2 font-semibold" onClick={onGeneratePairs}>
        {t('links.resetAssignments')}
      </button>
    </div>}
    <div className="space-y-3 rounded bg-gray-50 p-4">
      <p className="text-sm text-gray-700">{t('links.shareInstructions')}</p>
      <p className="text-sm text-gray-600">{t('links.csvDescription')}</p>
      <button type="button" disabled={!valid || preparing} onClick={() => { void handleExportCSV(); }}
        className="flex items-center gap-2 rounded bg-green-700 px-3 py-2 text-white hover:bg-green-800 disabled:cursor-not-allowed disabled:opacity-50">
        <DownloadSimple size={20} weight="bold" />{t('links.exportCSV')}
      </button>
      {preparing && <p role="status" className="text-sm text-gray-600">{t('links.preparing')}</p>}
      {error && <p role="alert" className="rounded bg-red-50 p-2 text-sm text-red-800">{error}</p>}
      {imported && <div className="space-y-2 rounded border border-blue-300 bg-blue-50 p-3">
        <p className="text-sm text-gray-800">{t('fcss.copyColumnsHelp')}</p>
        <label className="flex items-start gap-2 text-sm text-gray-800">
          <input type="checkbox" checked={orderConfirmed} disabled={!valid || preparing}
            onChange={event => setConfirmation({ version, checked: event.target.checked })} className="mt-1" />
          <span>{t('fcss.unchangedAck')}</span>
        </label>
        <CopyButton disabled={!valid || preparing || !orderConfirmed} onError={copyError}
          textToCopy={async () => {
            const rows = await prepare();
            return generateFcssColumns(participants, assignments, imported, rows, current.current.orderConfirmed);
          }} className="rounded bg-blue-700 px-3 py-2 text-white hover:bg-blue-800">
          {t('fcss.copyColumns')}
        </CopyButton>
        <p className="text-sm font-semibold text-gray-800">{t('fcss.pasteInstructions')}</p>
      </div>}
      {valid && <p className="text-sm font-semibold text-gray-800">{t('links.reviewAssignments')}</p>}
      <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-3">
        {pairings.map(({ giver, receiver }) => <React.Fragment key={giver.id}>
          <div className="self-center break-words text-gray-800"><span className="font-semibold">{giver.name}</span>{' → '}{receiver.name}</div>
          <CopyButton disabled={!valid || preparing} onError={copyError} textToCopy={async () => {
            const row = (await prepare()).find(item => item.giverId === giver.id);
            if (!row) throw new Error('Missing assignment.');
            return row.revealLink;
          }} className="rounded bg-blue-700 p-2 text-white hover:bg-blue-800">
            {t('links.copySecretLink')}
          </CopyButton>
        </React.Fragment>)}
      </div>
    </div>
  </div>;
}
