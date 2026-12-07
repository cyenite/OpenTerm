import { useState } from 'react';
import { formatChartTime } from '../../lib/agent/chart-tools-model';
import { signedR } from '../../lib/agent/run-report-model';
import { strategyStore } from '../../lib/agent/strategy';
import { symbolDigits } from '../../lib/feed-symbols';
import { agentStore } from '../../lib/agent/agent';
import { runStore } from '../../lib/agent/run';
import { cancelExam, examStore, isExamRunning, proposeExam, startExam } from '../../lib/playbook/exam';
import { examLines, MIN_ENTRIES } from '../../lib/playbook/exam-model';
import { caseCounts, examModes, isBeside, rewardToRisk, sideLabel, type CaseCounts, type PlaybookCase, type TradingPlaybook } from '../../lib/playbook/model';
import { playbookOf, playbookStore } from '../../lib/playbook/store';
import { forgetTaughtCase, isTeaching, sayTaughtCase, startTeaching, stopTeaching, teachStore } from '../../lib/playbook/teach';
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
        <span>{sideLabel(item.side)} {item.symbol} · {formatChartTime(item.time)}</span>
        {item.result !== null && <span className={`agent-card-tag${item.result >= 0 ? ' is-up' : ' is-down'}`}>{signedR(item.result)}</span>}
      </div>
      {levels && <p className="agent-card-note">{levels}</p>}
      {!isAsking ? (
        <p className="agent-case-said">{item.said}</p>
      ) : (
        <form onSubmit={(event) => { event.preventDefault(); save(); }}>
          <label className="agent-card-cap" htmlFor={fieldId}>What made this the entry?</label>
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
      {isLive && <p className="agent-card-note">Trade the replay as you would. Each order you place is saved here as a case, with the chart as it read at that bar and your drawings.</p>}
      {shown.length > 0 && <ol className="agent-card-rules">{shown.map((item) => <CaseRow key={item.id} item={item} playbookId={playbook.id} />)}</ol>}
      {(newest.length > SHOWN_CASES || isLive) && (
        <div className="agent-card-actions">
          {newest.length > SHOWN_CASES && <button type="button" onClick={() => setAllShown(!isAllShown)}>{isAllShown ? 'Show the latest' : `Show all ${newest.length}`}</button>}
          {isLive && <button type="button" onClick={stopTeaching}>Stop teaching</button>}
        </div>
      )}
      <ExamBlock playbook={playbook} />
      {error && <p className="agent-card-error" role="alert">{error}</p>}
    </section>
  );
}
