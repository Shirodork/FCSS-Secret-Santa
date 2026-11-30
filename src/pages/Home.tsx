import { useState } from 'react';
import { RulesModal } from '../components/RulesModal';
import { GeneratedPairs, generatePairs } from '../utils/generatePairs';
import { Accordion } from '../components/Accordion';
import { AccordionContainer } from '../components/AccordionContainer';
import { ParticipantsList } from '../components/ParticipantsList';
import { ParticipantsTextView } from '../components/ParticipantsTextView';
import { SecretSantaLinks } from '../components/SecretSantaLinks';
import { Participant } from '../types';
import { Link } from 'react-router-dom';
import { PostCard } from '../components/PostCard';
import { Trans, useTranslation } from 'react-i18next';
import { MenuItem } from '../components/SideMenu';
import { PageTransition } from '../components/PageTransition';
import { Code, Heart, Rows, Star } from '@phosphor-icons/react';
import { Settings } from '../components/Settings';
import { useLocalStorage } from '../hooks/useLocalStorage';
import { Layout } from '../components/Layout';
import { FcssImport } from '../components/FcssImport';
import { ACTIVE_YEAR_KEY, DEFAULT_EVENT_YEAR, EVENT_YEARS, emptyPlannerData, importLegacyPlanner, plannerHasData, plannerStorageKey, readLegacyPlanner, validEventYear, PlannerData, applyFcssImport, clearFcssImport, isFcssImportCurrent } from '../utils/plannerStorage';

export function Home() {
  const [year, setYear] = useLocalStorage<number>(ACTIVE_YEAR_KEY, DEFAULT_EVENT_YEAR, validEventYear);
  // Remount the planner when the year changes so an old render can never save into
  // another year's storage key or retain a participant-edit modal from that year.
  return <YearPlanner key={year} year={year} onChangeYear={setYear} />;
}

function YearPlanner({ year, onChangeYear }: { year: number; onChangeYear: (year: number) => void }) {
  const { t } = useTranslation();
  const [isTextView, setIsTextView] = useState(false);
  const [planner, setPlanner] = useLocalStorage<PlannerData>(plannerStorageKey(year), emptyPlannerData());
  const { participants, assignments, instructions, fcssImport } = planner;
  const setParticipants = (value: Record<string, Participant>) => setPlanner(previous => previous.fcssImport ? previous : ({ ...previous, participants: value }));
  const setAssignments = (value: GeneratedPairs | null) => setPlanner(previous => ({ ...previous, assignments: value }));
  const setInstructions = (value: string) => setPlanner(previous => ({ ...previous, instructions: value }));
  const [legacy] = useState(() => readLegacyPlanner(localStorage));
  const [legacyReview, setLegacyReview] = useState(false);
  const [legacyImported, setLegacyImported] = useState(false);
  const [importFailed, setImportFailed] = useState(false);
  const importSavedData = () => {
    try {
      setPlanner(importLegacyPlanner(localStorage, year));
      setLegacyImported(true);
      setImportFailed(false);
      setLegacyReview(false);
    } catch { setImportFailed(true); }
  };

  const [selectedParticipantId, setSelectedParticipantId] = useState<string | null>(null);
  const [isRulesModalOpen, setIsRulesModalOpen] = useState(false);
  const [openSection, setOpenSection] = useState<'participants' | 'links' | 'settings'>('participants');

  const handleGeneratePairs = () => {
    if (fcssImport && !isFcssImportCurrent(participants, fcssImport)) { alert(t('fcss.invalidImport')); return; }
    const assignments = generatePairs(participants);
    if (assignments === null) {
      alert(Object.keys(participants).length < 2 
        ? t('errors.needMoreParticipants')
        : t('errors.invalidPairs')
      );
      return;
    }

    setAssignments(assignments);
    setOpenSection('links');
  };

  const menuItems = [
    <div className="flex flex-col space-y-2 lg:flex-row lg:space-y-0 lg:space-x-2">
      <MenuItem key={`vanity`} to="https://bsky.app/profile/maplebork.bsky.social" icon={<Star className={`text-orange-500`} weight={`fill`}/>}>
        {t(`home.vanity`)}
      </MenuItem>
      <MenuItem key={`sponsor`} to="https://ko-fi.com/maplebork" icon={<Heart className={`text-red-700`} weight={`fill`}/>}>
        {t(`home.sponsor`)}
      </MenuItem>
    </div>,
  ];

  const toggleViewButton = (
    <button
      onClick={(e) => {
        e.stopPropagation();
        setIsTextView(!isTextView);
      }}
      className="p-2 text-gray-200 hover:bg-gray-700 rounded-full"
      title={t(isTextView ? 'participants.switchToFormView' : 'participants.switchToTextView')}
    >
      {isTextView ? <Rows size={20} weight={`bold`} /> : <Code size={20} weight={`bold`} />}
    </button>
  );

  return <>
    <PageTransition>
      <Layout menuItems={menuItems}>
        <div className="lg:flex-[6_6_0%]">
          <PostCard>
            <div className="space-y-4">
              <h1 className="text-xl sm:text-2xl font-bold mb-4 text-red-700">
                {t('home.title')}
              </h1>
              <div className="space-y-2">
                <label htmlFor="event-year" className="font-semibold text-gray-700">{t('year.label')}</label>
                <select id="event-year" value={year} onChange={event => onChangeYear(Number(event.target.value))}
                  className="ml-3 rounded border border-gray-300 bg-white px-3 py-2 text-gray-900">
                  {EVENT_YEARS.map(option => <option key={option} value={option}>{option}</option>)}
                </select>
                <p className="text-sm text-gray-600">{t('year.description', { year })}</p>
              </div>
              {legacy.status !== 'none' && (
                <div className="rounded border border-amber-300 bg-amber-50 p-3 text-sm text-gray-800 space-y-2">
                  <p className="font-semibold">{t('year.legacyTitle')}</p>
                  {legacy.status === 'invalid' ? <p>{t('year.legacyInvalid')}</p> : <>
                    <p>{t('year.legacyDescription', { participants: Object.keys(legacy.data.participants).length,
                      assignments: legacy.data.assignments?.pairings.length || 0 })}</p>
                    {legacyImported ? <p role="status">{t('year.imported', { year })}</p> : <>
                      <button type="button" onClick={() => setLegacyReview(!legacyReview)}
                        aria-expanded={legacyReview} className="text-blue-700 underline">
                        {t(legacyReview ? 'year.hideReview' : 'year.review')}
                      </button>
                      {legacyReview && <>
                        <div className="max-h-64 overflow-auto space-y-3 rounded border border-amber-200 bg-white p-3">
                          <p className="font-semibold">{t('participants.title')}</p>
                          <ul className="list-disc pl-5 space-y-1">
                            {Object.values(legacy.data.participants).map(person => <li key={person.id}>
                              <span>{person.name}</span>
                              {person.hint && <p>{person.hint}</p>}
                              {person.rules.map((rule, index) => <p key={index} className="text-gray-600">
                                {t(rule.type === 'must' ? 'rules.mustBePairedWith' : 'rules.mustNotBePairedWith')}: {' '}
                                {legacy.data.participants[rule.targetParticipantId]?.name || rule.targetParticipantId}
                              </p>)}
                            </li>)}
                          </ul>
                          <p className="font-semibold">{t('year.savedAssignments')}</p>
                          <ul className="space-y-1">{legacy.data.assignments?.pairings.map((pair, index) =>
                            <li key={index}>{pair.giver.name} → {pair.receiver.name}</li>)}</ul>
                          {legacy.data.instructions && <p className="whitespace-pre-wrap">{legacy.data.instructions}</p>}
                        </div>
                        {plannerHasData(planner) ? <p>{t('year.existingData')}</p> : <button type="button" onClick={importSavedData}
                          className="rounded bg-blue-700 px-3 py-2 font-semibold text-white hover:bg-blue-800">
                          {t('year.import', { year })}
                        </button>}
                        {importFailed && <p role="alert">{t('year.importFailed')}</p>}
                      </>}
                    </>}
                  </>}
                </div>
              )}
              <div className="space-y-4 text-gray-600">
                <Trans
                  i18nKey="home.explanation"
                  components={{
                    p: <p/>,
                    githubLink: <a className="text-blue-500 underline" href="https://github.com/Shirodork/FCSS-Secret-Santa/" target="_blank"/>,
                    exampleLink: <Link className="text-blue-500 underline" to="/pairing?from=Simba&to=c1w%2FUV9lXC12U578BHPYZhXxhsK0fPTqoQDU9CA7W581P%2BM%3D"/>,
                  }}
                />
              </div>
            </div>
          </PostCard>
        </div>

        <div className="lg:order-none lg:flex-[5_5_0%]">
          <AccordionContainer>
            <Accordion
              title={t('participants.title')}
              isOpen={openSection === 'participants'}
              onToggle={() => setOpenSection('participants')}
              action={fcssImport ? undefined : toggleViewButton}
            >
              <div className="mb-4"><FcssImport year={year} participants={participants} imported={fcssImport}
                onApply={result => {
                  setPlanner(previous => applyFcssImport(previous, result));
                  setIsRulesModalOpen(false); setSelectedParticipantId(null); setIsTextView(false);
                }}
                onClear={() => {
                  setPlanner(previous => clearFcssImport(previous));
                  setIsRulesModalOpen(false); setSelectedParticipantId(null); setIsTextView(false);
                }} onGeneratePairs={handleGeneratePairs} /></div>
              {!fcssImport && (isTextView ? (
                <ParticipantsTextView
                  participants={participants}
                  onChangeParticipants={setParticipants}
                  onGeneratePairs={handleGeneratePairs}
                />
              ) : (
                <ParticipantsList
                  participants={participants}
                  onChangeParticipants={setParticipants}
                  onOpenRules={(id) => {
                    setSelectedParticipantId(id);
                    setIsRulesModalOpen(true);
                  }}
                  onGeneratePairs={handleGeneratePairs}
                />
              ))}
            </Accordion>

            <Accordion
              title={t('settings.title')}
              isOpen={openSection === 'settings'}
              onToggle={() => setOpenSection('settings')}
            >
              <Settings
                instructions={instructions}
                onChangeInstructions={setInstructions}
              />
            </Accordion>

            {assignments && (
              <Accordion
                title={t('links.title')}
                isOpen={openSection === 'links'}
                onToggle={() => setOpenSection('links')}
              >
                <SecretSantaLinks
                  assignments={assignments}
                  instructions={instructions}
                  participants={participants}
                  imported={fcssImport}
                  year={year}
                  onGeneratePairs={handleGeneratePairs}
                />
              </Accordion>
            )}
          </AccordionContainer>
        </div>
      </Layout>
    </PageTransition>
    {!fcssImport && isRulesModalOpen && selectedParticipantId && (
      <RulesModal
        isOpen={isRulesModalOpen}
        onClose={() => setIsRulesModalOpen(false)}
        participants={participants}
        participantId={selectedParticipantId}
        onChangeParticipants={setParticipants}
      />
    )}
  </>;
}
