import { useMemo, useRef, useState } from 'react';
import { formatChartTime } from '../../lib/agent/chart-tools-model';
import { signedR } from '../../lib/agent/run-report-model';
import { strategyStore } from '../../lib/agent/strategy';
import { symbolDigits } from '../../lib/feed-symbols';
import { agentStore } from '../../lib/agent/agent';
import { runStore } from '../../lib/agent/run';
import { addOwnJudgment, approveJudgment, distilStore, distilTokens, dropJudgment, rejectJudgment, rewordJudgment, startDistil } from '../../lib/playbook/distil';
import { cancelExam, examStore, isExamRunning, proposeExam, startExam } from '../../lib/playbook/exam';
import { examLines, MIN_ENTRIES } from '../../lib/playbook/exam-model';
import { importEntries, importStore } from '../../lib/playbook/import';
import { MIN_DISTIL_ENTRIES } from '../../lib/playbook/judgment';
import { caseCounts, caseSides, examModes, isBeside, judgmentStates, rewardToRisk, sideLabel, type CaseCounts, type CaseSide, type JudgmentItem, type PlaybookCase, type ReviewItem, type TradingPlaybook } from '../../lib/playbook/model';
import { playbookOf, playbookStore } from '../../lib/playbook/store';
import type { PassedSetup } from '../../lib/playbook/passed';
import { reviewTally } from '../../lib/playbook/review';
import { addMissedEntry, agreeWithEntry, isShadowing, passOverEntry, refuseEntry, reviewStore } from '../../lib/playbook/shadow';
import { dismissPassed, forgetTaughtCase, isTeaching, savePassed, sayTaughtCase, startTeaching, stopTeaching, teachStore } from '../../lib/playbook/teach';
import { backtest } from '../../lib/backtest/runtime';
import { useStore } from '../../lib/store';

const SHOWN_CASES = 6;

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`;

function countsLine(counts: CaseCounts): string {
  const total = counts.takes + counts.skips;
  const beside = counts.beside ? `; ${plural(counts.beside, 'bar')} beside your entries kept for the exam` : '';
  return `${plural(counts.takes, 'take')}, ${plural(counts.skips, 'skip')}, ${counts.withWords} of ${total} with your words${beside}`;
}

interface TeachStartProps {
  isBlocked: boolean;
}

// Teach on the setup card: the user trades the replay and each order is saved as a case.
export function TeachStart({ isBlocked }: TeachStartProps) {
  return <button type="button" disabled={isBlocked} title="Trade this period yourself on replay; each order you place is saved as a case" onClick={() => void startTeaching()}>Teach</button>;
}

// Import entries on the setup card: a journal's trades from a file, read from the bar archive.
export function ImportEntries({ isBlocked }: TeachStartProps) {
  const input = useRef<HTMLInputElement>(null);
  const read = async (file: File | undefined) => {
    if (file) await importEntries(await file.text());
    if (input.current) input.current.value = '';
  };
  return (
    <>
      <button type="button" disabled={isBlocked} title="Add trades you took before, from a JSON file of entries: time, side, entry, stop and target" onClick={() => input.current?.click()}>Import entries</button>
      <input ref={input} type="file" accept=".json,application/json" hidden aria-label="Entries file" onChange={(event) => void read(event.target.files?.[0])} />
    </>
  );
}

// The cases taught from this conversation's card, as a row on the strategy card.
export function CasesRow() {
  const conversationId = useStore(strategyStore, (state) => state.conversationId);
  const playbook = useStore(playbookStore, (state) => playbookOf(state, conversationId));
  if (!playbook?.cases.length) return null;
  return (
    <div className="agent-card-check">
      <div className="agent-card-check-head"><span className="agent-card-cap">Cases</span></div>
      <p>{countsLine(caseCounts(playbook.cases))}.</p>
    </div>
  );
}

interface CaseRowProps {
  item: PlaybookCase;
  playbookId: string;
}

function CaseRow({ item, playbookId }: CaseRowProps) {
  const [draft, setDraft] = useState(item.said ?? '');
  const [isEditing, setEditing] = useState(false);
  // Asked until answered, whoever saved the answer; afterwards only while the trader edits it.
  const isAsking = item.said === null || isEditing;
  const digits = symbolDigits(item.symbol);
  const planned = item.levels && rewardToRisk(item.side, item.levels);
  const level = (label: string, value: number | null) => (value === null ? null : `${label} ${value.toFixed(digits)}`);
  const levels = item.levels && [level('Entry', item.levels.entry), level('Stop', item.levels.stop), level('Target', item.levels.target), planned ? `${planned.toFixed(1)}R planned` : null].filter(Boolean).join(' · ');
  const fieldId = `case-${playbookId}-${item.id}`;
  const save = () => {
    sayTaughtCase(playbookId, item.id, draft);
    setEditing(false);
  };
  const edit = () => {
    setDraft(item.said ?? '');
    setEditing(true);
  };
  return (
    <li className="agent-case">
      <div className="agent-case-head">
        <b>{item.id}</b>
        <span>{item.decision === 'skip' && 'Passed · '}{sideLabel(item.side)} {item.symbol} · {formatChartTime(item.time)}</span>
        {item.result !== null && <span className={`agent-card-tag${item.result >= 0 ? ' is-up' : ' is-down'}`}>{signedR(item.result)}</span>}
      </div>
      {levels && <p className="agent-card-note">{levels}</p>}
      {!isAsking ? (
        <p className="agent-case-said">{item.said}</p>
      ) : (
        <form onSubmit={(event) => { event.preventDefault(); save(); }}>
          <label className="agent-card-cap" htmlFor={fieldId}>{item.decision === 'take' ? 'What made this the entry?' : 'Why did you pass?'}</label>
          <textarea id={fieldId} value={draft} rows={2} placeholder="In your own words; one line is enough" onChange={(event) => setDraft(event.target.value)} />
          <div className="agent-card-actions">
            <button type="submit" className="is-primary" disabled={!draft.trim()}>Save</button>
            {item.said !== null && <button type="button" onClick={() => setEditing(false)}>Cancel</button>}
          </div>
        </form>
      )}
      {!isAsking && (
        <div className="agent-card-actions">
          <button type="button" className="agent-card-edit" onClick={edit}>Edit</button>
          <button type="button" className="agent-card-edit" aria-label={`Remove case ${item.id}`} onClick={() => forgetTaughtCase(playbookId, item.id)}>Remove</button>
        </div>
      )}
    </li>
  );
}

interface PassedRowProps {
  setup: PassedSetup;
}

// A setup the card's conditions found and the trader placed no order on.
function PassedRow({ setup }: PassedRowProps) {
  const [said, setSaid] = useState('');
  const fieldId = `passed-${setup.id}`;
  return (
    <li className="agent-case is-proposed">
      <div className="agent-case-head"><span>{sideLabel(setup.side)} {setup.symbol} · {formatChartTime(setup.time)}</span></div>
      <p className="agent-card-note">Your rules' condition was met here and you placed no order.</p>
      <form onSubmit={(event) => { event.preventDefault(); savePassed(setup.id, said); }}>
        <label className="agent-card-cap" htmlFor={fieldId}>Why did you pass?</label>
        <textarea id={fieldId} value={said} rows={2} placeholder="In your own words; you can leave it empty" onChange={(event) => setSaid(event.target.value)} />
        <div className="agent-card-actions">
          <button type="submit" className="is-primary">Save as a skip</button>
          <button type="button" title="The condition fired, but this is not a setup you trade" onClick={() => dismissPassed(setup.id)}>Not a setup</button>
          <button type="button" title="You were not at the chart for this one" onClick={() => dismissPassed(setup.id)}>Was not watching</button>
        </div>
      </form>
    </li>
  );
}

interface ReviewRowProps {
  item: ReviewItem;
  playbookId: string;
}

// An entry the agent took in a run from this playbook, for the trader to rule on.
function ReviewRow({ item, playbookId }: ReviewRowProps) {
  const [said, setSaid] = useState('');
  const { draft } = item;
  const digits = symbolDigits(draft.symbol);
  const planned = draft.levels && rewardToRisk(draft.side, draft.levels);
  const level = (label: string, value: number | null) => (value === null ? null : `${label} ${value.toFixed(digits)}`);
  const levels = draft.levels && [level('Entry', draft.levels.entry), level('Stop', draft.levels.stop), level('Target', draft.levels.target), planned ? `${planned.toFixed(1)}R planned` : null].filter(Boolean).join(' · ');
  const fieldId = `review-${playbookId}-${item.id}`;
  return (
    <li className="agent-case is-proposed">
      <div className="agent-case-head"><span>The agent went {sideLabel(draft.side).toLowerCase()} {draft.symbol} · {formatChartTime(draft.time)}</span></div>
      {levels && <p className="agent-card-note">{levels}</p>}
      <label className="agent-card-cap" htmlFor={fieldId}>Would you have taken it? Say why if you like</label>
      <textarea id={fieldId} value={said} rows={2} placeholder="In your own words; you can leave it empty" onChange={(event) => setSaid(event.target.value)} />
      <div className="agent-card-actions">
        <button type="button" className="is-primary" onClick={() => agreeWithEntry(playbookId, item.id, said)}>I would take it</button>
        <button type="button" onClick={() => refuseEntry(playbookId, item.id, said)}>I would not</button>
        <button type="button" title="Leave this one out: it teaches nothing either way" onClick={() => passOverEntry(playbookId, item.id)}>No opinion</button>
      </div>
    </li>
  );
}

interface ReviewBlockProps {
  playbook: TradingPlaybook;
  conversationId: string;
}

// Shadow and correct: the agent's entries waiting for a verdict, an entry it missed, and the tally.
function ReviewBlock({ playbook, conversationId }: ReviewBlockProps) {
  const [when, setWhen] = useState('');
  const [said, setSaid] = useState('');
  const [side, setSide] = useState<CaseSide>('long');
  const error = useStore(reviewStore, (state) => (state.playbookId === playbook.id ? state.error : null));
  const isRunOpen = useStore(backtest, () => isShadowing(conversationId));
  const tally = reviewTally(playbook.cases);
  const ruled = tally.agreed + tally.rejected;
  if (!playbook.review.length && !ruled && !tally.missed && !isRunOpen) return null;
  const fieldId = `missed-${playbook.id}`;
  const add = async () => {
    if (await addMissedEntry(playbook.id, side, when, said)) {
      setWhen('');
      setSaid('');
    }
  };
  return (
    <div className="agent-card-check">
      <div className="agent-card-check-head">
        <span className="agent-card-cap">The agent's entries</span>
        {playbook.review.length > 0 && <span className="agent-card-tag is-warn">{playbook.review.length} to review</span>}
      </div>
      {(ruled > 0 || tally.missed > 0) && <p>You agreed with {tally.agreed} of {ruled} of its entries; it missed {tally.missed} of yours.</p>}
      {playbook.review.length > 0 && <ol className="agent-card-rules">{playbook.review.map((item) => <ReviewRow key={item.id} item={item} playbookId={playbook.id} />)}</ol>}
      {isRunOpen && (
        <form onSubmit={(event) => { event.preventDefault(); void add(); }}>
          <label className="agent-card-cap" htmlFor={fieldId}>An entry of yours it missed</label>
          <div className="agent-card-actions">
            <select aria-label="Side" value={side} onChange={(event) => setSide(event.target.value as CaseSide)}>{caseSides.map((option) => <option key={option.key} value={option.key}>{option.label}</option>)}</select>
            <input id={fieldId} type="text" value={when} placeholder="2025-04-17 18:15" aria-describedby={`${fieldId}-hint`} onChange={(event) => setWhen(event.target.value)} />
          </div>
          <p id={`${fieldId}-hint`} className="agent-card-note">The time on the chart of the bar you would have entered on.</p>
          <textarea aria-label="Why you would have entered" value={said} rows={2} placeholder="Why; you can leave it empty" onChange={(event) => setSaid(event.target.value)} />
          <div className="agent-card-actions"><button type="submit" disabled={!when.trim()}>Add my entry</button></div>
        </form>
      )}
      {error && <p className="agent-card-error" role="alert">{error}</p>}
    </div>
  );
}

interface JudgmentRowProps {
  item: JudgmentItem;
  playbookId: string;
}

function JudgmentRow({ item, playbookId }: JudgmentRowProps) {
  const [draft, setDraft] = useState<string | null>(null);
  const isProposed = item.state === 'proposed';
  const fieldId = `judgment-${playbookId}-${item.id}`;
  const save = () => {
    if (draft?.trim()) rewordJudgment(playbookId, item.id, draft);
    setDraft(null);
  };
  return (
    <li className={`agent-case${isProposed ? ' is-proposed' : ''}`}>
      {draft === null ? (
        <>
          <p className="agent-case-said"><b>{item.id}</b> {item.text}</p>
          <p className="agent-card-note">{isProposed ? 'Proposed by the agent' : item.author === 'agent' ? (item.isEdited ? 'From the agent, reworded by you' : 'From the agent, approved by you') : 'Yours'}{item.caseIds.length > 0 && ` · rests on ${item.caseIds.join(', ')}`}</p>
          <div className="agent-card-actions">
            {isProposed && <button type="button" className="is-primary" onClick={() => approveJudgment(playbookId, item.id)}>Approve</button>}
            <button type="button" className="agent-card-edit" onClick={() => setDraft(item.text)}>Edit</button>
            {isProposed
              ? <button type="button" className="agent-card-edit" onClick={() => rejectJudgment(playbookId, item.id)}>Reject</button>
              : <button type="button" className="agent-card-edit" aria-label={`Remove judgment item ${item.id}`} onClick={() => dropJudgment(playbookId, item.id)}>Remove</button>}
          </div>
        </>
      ) : (
        <form onSubmit={(event) => { event.preventDefault(); save(); }}>
          <label className="agent-card-cap" htmlFor={fieldId}>{item.id} in your words</label>
          <textarea id={fieldId} value={draft} rows={3} autoFocus onChange={(event) => setDraft(event.target.value)} onKeyDown={(event) => { if (event.key === 'Escape') setDraft(null); }} />
          <div className="agent-card-actions">
            <button type="submit" className="is-primary" disabled={!draft.trim()}>{isProposed ? 'Save and approve' : 'Save'}</button>
            <button type="button" onClick={() => setDraft(null)}>Cancel</button>
          </div>
        </form>
      )}
    </li>
  );
}

interface JudgmentBlockProps {
  playbook: TradingPlaybook;
}

// The playbook's judgment: what waits on the trader first, then what they hold; their own to add,
// and Distil to have the agent propose from the cases.
function JudgmentBlock({ playbook }: JudgmentBlockProps) {
  const [own, setOwn] = useState('');
  const error = useStore(distilStore, (state) => (state.playbookId === playbook.id ? state.error : null));
  const isAgentBusy = useStore(agentStore, (state) => !!state.conversation?.isRunning);
  const isRunGoing = useStore(runStore, (state) => state.state !== 'off' && state.state !== 'finished');
  const isExamGoing = useStore(examStore, isExamRunning);
  const tokens = useMemo(() => distilTokens(playbook), [playbook]);
  const shown = judgmentStates.filter((state) => state.key !== 'rejected').flatMap((state) => playbook.judgment.filter((item) => item.state === state.key));
  const fieldId = `judgment-own-${playbook.id}`;
  const add = () => {
    addOwnJudgment(playbook.id, own);
    setOwn('');
  };
  return (
    <div className="agent-card-check">
      <div className="agent-card-check-head"><span className="agent-card-cap">Judgment</span></div>
      <p className="agent-card-note">Rules of thumb your written rules do not state. The agent decides by the ones you hold.</p>
      {shown.length > 0 && <ol className="agent-card-rules">{shown.map((item) => <JudgmentRow key={item.id} item={item} playbookId={playbook.id} />)}</ol>}
      <form onSubmit={(event) => { event.preventDefault(); add(); }}>
        <label className="agent-card-cap" htmlFor={fieldId}>Add one in your own words</label>
        <textarea id={fieldId} value={own} rows={2} placeholder="For example: I wait for a 15m close back inside the range before I enter" onChange={(event) => setOwn(event.target.value)} />
        <div className="agent-card-actions">
          <button type="submit" disabled={!own.trim()}>Add</button>
          <button type="button" disabled={tokens === null || isAgentBusy || isRunGoing || isExamGoing} title="The agent reads your cases and proposes items for you to approve, edit or reject" onClick={() => void startDistil(playbook.id)}>
            {tokens === null ? `Distil needs ${MIN_DISTIL_ENTRIES} entries` : `Distil from my cases · about ${Math.max(1, Math.round(tokens / 1000))}k tokens`}
          </button>
        </div>
      </form>
      {error && <p className="agent-card-error" role="alert">{error}</p>}
    </div>
  );
}

interface ExamBlockProps {
  playbook: TradingPlaybook;
}

// The exam: what it would send before it is sent, where it stands while it runs, and the last score.
function ExamBlock({ playbook }: ExamBlockProps) {
  const exam = useStore(examStore, (state) => state);
  const isAgentBusy = useStore(agentStore, (state) => !!state.conversation?.isRunning);
  const isRunGoing = useStore(runStore, (state) => state.state !== 'off' && state.state !== 'finished');
  const isMine = exam.playbookId === playbook.id;
  const isRunning = isMine && isExamRunning(exam);
  const takes = caseCounts(playbook.cases).takes;
  const last = playbook.exams[playbook.exams.length - 1];
  const modeLabel = (key: string) => examModes.find((mode) => mode.key === key)!.label;
  if (takes < MIN_ENTRIES && !last) return <p className="agent-card-note">An exam needs {MIN_ENTRIES} taught entries; you have {takes}.</p>;
  return (
    <div className="agent-card-check">
      <div className="agent-card-check-head">
        <span className="agent-card-cap">Exam</span>
        {isRunning && <span className="agent-card-tag is-warn">Message {exam.message} of {exam.messages}</span>}
      </div>
      {last && !isRunning && (
        <>
          <p className="agent-card-note">{last.model} · {new Date(last.at).toISOString().slice(0, 10)} · {modeLabel(last.mode).toLowerCase()} · later half examined from {last.library} earlier cases</p>
          {examLines(last).map((line) => <p key={line}>{line}</p>)}
        </>
      )}
      {isRunning && <p className="agent-card-note">The agent is deciding held-out bars from your earlier cases. Its answers are scored when it finishes.</p>}
      {isMine && exam.estimates.length > 0 && (
        <>
          <p className="agent-card-note">{exam.estimates[0].moments} bars in {plural(exam.estimates[0].messages, 'message')} to your agent. Choose what it decides from:</p>
          <div className="agent-card-actions">
            {exam.estimates.map((estimate, index) => (
              <button key={estimate.mode} type="button" className={index === 0 ? 'is-primary' : undefined} disabled={isAgentBusy || isRunGoing} onClick={() => void startExam(estimate.mode)}>
                {modeLabel(estimate.mode)} · about {Math.max(1, Math.round(estimate.tokens / 1000))}k tokens
              </button>
            ))}
            <button type="button" onClick={cancelExam}>Cancel</button>
          </div>
        </>
      )}
      {!isRunning && !(isMine && exam.estimates.length) && takes >= MIN_ENTRIES && (
        <div className="agent-card-actions">
          <button type="button" disabled={isAgentBusy || isRunGoing} onClick={() => proposeExam(playbook.id)}>{last ? 'Exam again' : 'Exam'}</button>
        </div>
      )}
      {isRunning && <div className="agent-card-actions"><button type="button" onClick={cancelExam}>Cancel exam</button></div>}
      {isMine && exam.error && <p className="agent-card-error" role="alert">{exam.error}</p>}
    </div>
  );
}

interface PlaybookCardProps {
  conversationId: string;
}

// The playbook taught from this conversation's card: newest case first, each with the trader's line.
export function PlaybookCard({ conversationId }: PlaybookCardProps) {
  const playbook = useStore(playbookStore, (state) => playbookOf(state, conversationId));
  const saveError = useStore(playbookStore, (state) => state.error);
  const teachError = useStore(teachStore, (state) => state.error);
  const isLive = useStore(teachStore, (state) => isTeaching(state, playbook?.id));
  const passed = useStore(teachStore, (state) => state.passed);
  const detectors = useStore(teachStore, (state) => state.detectors);
  const imported = useStore(importStore, (state) => (state.playbookId === playbook?.id ? state.summary : null));
  const [isAllShown, setAllShown] = useState(false);
  if (!playbook) return null;
  const newest = playbook.cases.filter((item) => !isBeside(item)).reverse();
  const shown = isAllShown ? newest : newest.slice(0, SHOWN_CASES);
  const error = teachError ?? saveError;
  return (
    <section className="agent-card" aria-label="Playbook">
      <header className="agent-card-head">
        <strong>{playbook.name} playbook</strong>
        {isLive && <span className="agent-card-tag is-up">Teaching</span>}
      </header>
      <p className="agent-card-source">{playbook.cases.length ? countsLine(caseCounts(playbook.cases)) : 'No cases yet'}</p>
      {imported && <p className="agent-card-note">From the file: {imported}</p>}
      {isLive && <p className="agent-card-note">Trade the replay as you would. Each order you place is saved here as a case, with the chart as it read at that bar and your drawings.</p>}
      {isLive && detectors === 0 && <p className="agent-card-note">Setups you pass on are not being caught: the card has no tested condition for this market. Ask the agent to test the rules (its honesty check), then start teaching again.</p>}
      {isLive && passed.length > 0 && <ol className="agent-card-rules">{passed.map((setup) => <PassedRow key={setup.id} setup={setup} />)}</ol>}
      {shown.length > 0 && <ol className="agent-card-rules">{shown.map((item) => <CaseRow key={item.id} item={item} playbookId={playbook.id} />)}</ol>}
      {(newest.length > SHOWN_CASES || isLive) && (
        <div className="agent-card-actions">
          {newest.length > SHOWN_CASES && <button type="button" onClick={() => setAllShown(!isAllShown)}>{isAllShown ? 'Show the latest' : `Show all ${newest.length}`}</button>}
          {isLive && <button type="button" onClick={stopTeaching}>Stop teaching</button>}
        </div>
      )}
      <ReviewBlock playbook={playbook} conversationId={conversationId} />
      <JudgmentBlock playbook={playbook} />
      <ExamBlock playbook={playbook} />
      {error && <p className="agent-card-error" role="alert">{error}</p>}
    </section>
  );
}
