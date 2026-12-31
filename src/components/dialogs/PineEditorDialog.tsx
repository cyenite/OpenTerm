import { useEffect, useRef, useState } from 'react';
import { feedSymbol } from '../../../shared/feeds';
import { agentLabel, agentStore, isAgentConnected, setAgentSettingsOpen } from '../../lib/agent/agent';
import { confirmAction } from '../../lib/confirm';
import { applyEdits } from '../../lib/pine/pine-edits';
import { newPineSource } from '../../lib/pine/pine-editing';
import { finding, type PineFinding, type PineFix } from '../../lib/pine/pine-lint';
import { draftPine, type CheckedDraft, type PineJob } from '../../lib/pine/pine-draft';
import { lintPine, pineNames } from '../../lib/pine/pine-runtime';
import { pineScripts, pineScriptSource, pineStudyType, saveOwnPineScript } from '../../lib/pine/pine-scripts';
import { isWeb } from '../../lib/platform';
import { useStore } from '../../lib/store';
import { activeChart, addIndicator, closeDialog, openDialog, workspace } from '../../lib/workspace';
import { AskBar } from '../pine/AskBar';
import { BriefPanel } from '../pine/BriefPanel';
import { CodeField, type CodeChange, type CodeTarget } from '../pine/CodeField';
import { DraftReview } from '../pine/DraftReview';
import { ProblemList } from '../pine/ProblemList';
import { Glyph } from '../ui/Glyph';
import { Dialog } from './Dialog';

const HINT_ID = 'pine-editor-hint';

const PROBLEMS_ID = 'pine-editor-problems';

// Long enough that a line being typed is not called wrong at every key.
const LINT_DELAY_MS = 600;

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

interface PineLint {
  // The text the findings are about, which may be behind what is typed.
  readonly source: string;
  readonly findings: readonly PineFinding[];
}

const lintOf = async (source: string): Promise<PineLint> => ({
  source,
  findings: await lintPine(source).catch((error: unknown) => [finding('warning', messageOf(error))]),
});

// Checks the script after each pause in typing, one check at a time: a slow script must not fill
// the workers the charts use.
function usePineLint(source: string | null): [PineLint | null, (lint: PineLint) => void] {
  const [lint, setLint] = useState<PineLint | null>(null);
  const running = useRef<Promise<void>>(Promise.resolve());
  useEffect(() => {
    if (source === null) return;
    let isCurrent = true;
    const timer = setTimeout(() => {
      running.current = running.current.then(async () => {
        if (!isCurrent) return;
        const next = await lintOf(source);
        if (isCurrent) setLint(next);
      });
    }, LINT_DELAY_MS);
    return () => {
      isCurrent = false;
      clearTimeout(timer);
    };
  }, [source]);
  return [lint, setLint];
}

interface LintTagProps {
  lint: PineLint | null;
  isBehind: boolean;
}

function LintTag({ lint, isBehind }: LintTagProps) {
  const count = lint?.findings.length ?? 0;
  const tone = lint?.findings.some((finding) => finding.severity === 'error') ? ' is-down' : ' is-warn';
  const text = !lint || (isBehind && !count) ? 'Checking' : count ? `${count} ${count > 1 ? 'problems' : 'problem'}` : 'No problems';
  return <span className={`tag${count ? tone : ''}`} role="status">{text}</span>;
}

interface PineEditorDialogProps {
  // The script to open on; without one the dialog starts a new script.
  scriptId?: string;
  // Whether a new script starts from a description for the AI agent.
  isDescribed?: boolean;
}

export function PineEditorDialog({ scriptId, isDescribed = false }: PineEditorDialogProps) {
  const [id, setId] = useState(scriptId ?? null);
  const [saved, setSaved] = useState(scriptId ? null : newPineSource);
  const [source, setSource] = useState(scriptId ? '' : newPineSource);
  const [brief, setBrief] = useState('');
  const [notice, setNotice] = useState('');
  const [loadError, setLoadError] = useState('');
  const [saveError, setSaveError] = useState('');
  const [agentStep, setAgentStep] = useState('');
  const [agentError, setAgentError] = useState('');
  const [isBusy, setIsBusy] = useState(false);
  const [isDescribing, setIsDescribing] = useState(isDescribed);
  const [hasSaved, setHasSaved] = useState(false);
  const [target, setTarget] = useState<CodeTarget | null>(null);
  const [typed, setTyped] = useState<CodeChange | null>(null);
  const [proposal, setProposal] = useState<CheckedDraft | null>(null);
  const [lint, setLint] = usePineLint(saved === null ? null : source);
  const back = useRef<HTMLButtonElement>(null);
  // The agent and script last allowed to go together.
  const allowedShare = useRef('');
  // The agent's job whose answer is still wanted.
  const job = useRef<object | null>(null);
  const agentView = useStore(agentStore, (state) => state.view);
  const chart = useStore(workspace, (state) => activeChart(state));
  const script = useStore(pineScripts, (state) => state.scripts.find((candidate) => candidate.id === id));
  const isCopy = script?.origin.kind === 'tradingview';
  const isChanged = saved !== null && source !== saved;
  const isAgentBusy = !!agentStep;
  const isLocked = isBusy || isAgentBusy || isDescribing || !!proposal;
  const isBlank = !script && !isChanged;
  const isSavable = !isLocked && saved !== null && (!script || isChanged);
  const isOnChart = !!script && !!chart?.indicators.some((indicator) => indicator.kind === pineStudyType(script.id));

  useEffect(() => {
    if (!scriptId) return;
    let isCurrent = true;
    pineScriptSource(scriptId).then((loaded) => {
      if (!isCurrent) return;
      // A textarea turns every line ending into \n, which would read as a change.
      const text = loaded.replace(/\r\n?/g, '\n');
      setSaved(text);
      setSource(text);
    }, (error: unknown) => { if (isCurrent) setLoadError(messageOf(error)); });
    return () => { isCurrent = false; };
  }, [scriptId]);

  const stopAgent = () => {
    if (!job.current) return;
    job.current = null;
    setAgentStep('');
    void window.agent?.request('agent.stopPine', {}).catch(() => undefined);
  };

  useEffect(() => stopAgent, []);

  const leave = async (go: () => void) => {
    const isLeaving = !(isChanged || (isDescribing && brief.trim())) || await confirmAction({
      title: 'Discard your changes?',
      body: `What you wrote in ${script?.name ?? 'the new script'} since the last save will be lost.`,
      keepLabel: 'Keep editing',
      goLabel: 'Discard changes',
      isDanger: true,
    });
    if (isLeaving) go();
  };

  const save = async (isAdding: boolean) => {
    if (isLocked) return;
    setIsBusy(true);
    setNotice('');
    setSaveError('');
    try {
      const stored = isSavable ? await saveOwnPineScript(source, id) : script!;
      if (isAdding && chart) addIndicator(chart.id, pineStudyType(stored.id));
      if (isSavable) {
        setId(stored.id);
        setSaved(source);
        setHasSaved(true);
      }
      const done = [isSavable && 'saved', isAdding && chart && `added to ${feedSymbol(chart.symbol)}, ${chart.timeframe}`].filter(Boolean).join(' and ');
      setNotice(`${stored.name} ${done}.`);
    } catch (error) {
      const checked = await lintOf(source);
      const errors = checked.findings.filter((finding) => finding.severity === 'error');
      const place = errors.find((finding) => finding.line);
      setLint(checked);
      setSaveError(errors.length ? `Fix the ${errors.length > 1 ? `${errors.length} errors` : 'error'} above first.` : messageOf(error));
      if (place) setTarget({ line: place.line!, column: place.column ?? 1 });
    } finally {
      setIsBusy(false);
    }
  };

  const change = (value: string) => {
    setSource(value);
    // The agent's text arrives here as well, and its notice is about that text.
    if (value !== typed?.text) setNotice('');
    setSaveError('');
    setAgentError('');
  };

  const fix = (fixes: readonly PineFix[]) => setTyped({ text: applyEdits(source, fixes.flatMap((one) => one.edits)) });

  // Such an agent keeps its own tools, and a script from someone else may hold instructions for it.
  const mayShare = async () => {
    if (agentView?.settings.provider !== 'acp') return true;
    const share = `${agentView.settings.command}\n${source}`;
    if (allowedShare.current === share) return true;
    const isAllowed = await confirmAction({
      title: `Send this script to ${agentName}?`,
      body: `${agentName} keeps tools of its own, such as reading files and running commands, and OpenTerm cannot always stop it before it uses one. A script written by someone else could contain instructions for it. Send only scripts you trust.`,
      keepLabel: 'Do not send',
      goLabel: 'Send it',
    });
    if (isAllowed) allowedShare.current = share;
    return isAllowed;
  };

  const askAgent = async (task: PineJob['task'], note: string) => {
    const agent = window.agent;
    if (!agent || isBusy || isAgentBusy || proposal) return;
    if (task === 'repair' && !(await mayShare())) return;
    const mine = {};
    const isNew = task === 'write';
    const isStopped = () => job.current !== mine;
    job.current = mine;
    setNotice('');
    setSaveError('');
    setAgentError('');
    setAgentStep(isNew ? 'Getting ready.' : 'Reading the script.');
    try {
      const checked = isNew ? null : lint?.source === source ? lint : await lintOf(source);
      const suggested = await draftPine({ task, note, source: isNew ? '' : source, findings: checked?.findings ?? [] }, {
        isStopped,
        lint: async (text) => (await lintOf(text)).findings,
        names: pineNames,
        onStep: (step) => { if (!isStopped()) setAgentStep(step); },
        ask: (request) => (isStopped() ? Promise.reject(new Error('Stopped.')) : agent.request('agent.askPine', request)),
      });
      if (!isStopped()) setProposal(suggested);
    } catch (error) {
      if (!isStopped()) setAgentError(messageOf(error).replace(/^Error invoking remote method '[^']*': (?:Error: )?/, ''));
    } finally {
      if (!isStopped()) {
        job.current = null;
        setAgentStep('');
      }
    }
  };

  const acceptProposal = () => {
    if (!proposal) return;
    setTyped({ text: proposal.source });
    setProposal(null);
    setIsDescribing(false);
    setNotice(`${proposal.agent}'s ${proposal.task === 'write' ? 'script' : 'version'} is in the editor. Ctrl+Z takes it back.`);
  };

  const writeMyself = () => {
    setAgentError('');
    setIsDescribing(false);
    setTarget({ line: 1, column: 1 });
  };

  const connectAgent = () => void leave(() => {
    closeDialog();
    workspace.set({ isAgentPanelShown: true });
    setAgentSettingsOpen(true);
  });

  const hint = isOnChart ? 'Charts that show this script update when you save it.' : 'The script is listed under the name in its indicator() line.';
  const findings = lint?.findings ?? [];
  const fixes = findings.flatMap((found) => found.fix ?? []);
  const isBehind = lint?.source !== source;
  const agentName = agentView && isAgentConnected(agentView) && !agentView.isSuggested ? agentLabel(agentView) : null;
  const isAddShown = !!chart && !isOnChart;

  return (
    <Dialog title={script ? 'Edit Pine script' : 'New Pine script'} width={880} onClose={() => void leave(closeDialog)}>
      <div className="pine-editor">
        <div className="pine-head">
          <button ref={back} type="button" className="tbtn tap" onClick={() => void leave(() => openDialog({ kind: 'indicators', ...(hasSaved ? { section: 'scripts' as const } : {}) }))}><Glyph name="chevronLeft" /> Indicators</button>
          <h3 className="h3">{script?.name}</h3>
          {fixes.length > 1 && !isDescribing && !proposal && <button type="button" className="tbtn tap" disabled={isBehind || isLocked} onClick={() => fix(fixes)}>Apply {fixes.length} fixes</button>}
          {!isDescribing && saved !== null && <LintTag lint={lint} isBehind={isBehind} />}
          <span id={HINT_ID} className="is-muted" hidden={isDescribing}>Tab indents. Esc leaves the code.</span>
        </div>
        {isCopy && <p className="callout is-plain" role="status"><span><b>This script comes from TradingView.</b> Saving makes a copy of your own in My scripts. The original and the charts that show it stay as they are.</span></p>}
        {loadError
          ? <p className="callout is-bad" role="alert"><span><b>The script's code could not be loaded.</b> {loadError}</span></p>
          : saved === null
            ? <p className="is-muted pine-loading" role="status">Loading the code.</p>
            : <CodeField value={source} target={target} change={typed} findings={findings} isBusy={isLocked} isHidden={isDescribing || !!proposal} describedBy={findings.length ? `${HINT_ID} ${PROBLEMS_ID}` : HINT_ID} onSave={() => { if (isSavable) void save(false); }} onLeave={() => back.current?.focus()} onChange={change} />}
        {isDescribing && !proposal && <BriefPanel brief={brief} agent={agentName} step={agentStep} onStop={stopAgent} onWrite={() => void askAgent('write', brief.trim())} onCancel={writeMyself} onChange={(text) => { setBrief(text); setAgentError(''); }} onConnect={connectAgent} />}
        {proposal && <DraftReview source={source} proposal={proposal} onUse={acceptProposal} onDiscard={() => setProposal(null)} />}
        {!isDescribing && !proposal && findings.length > 0 && <ProblemList id={PROBLEMS_ID} findings={findings} isFixable={!isBehind && !isLocked} onFix={fix} onGoTo={setTarget} />}
        {!isDescribing && !proposal && !isWeb && saved !== null && <AskBar agent={agentName} step={agentStep} canAsk={!isLocked && !!source.trim()} isBlank={isBlank} hasFindings={findings.length > 0} onAsk={(note) => void askAgent('repair', note)} onStop={stopAgent} onDescribe={() => { setAgentError(''); setIsDescribing(true); }} onConnect={connectAgent} />}
        {agentError && <p className="callout is-bad" role="alert"><span><b>{isDescribing ? 'Not written.' : 'Not fixed.'}</b> {agentError}</span></p>}
        {saveError && <p className="callout is-bad" role="alert"><span><b>Not saved.</b> {saveError}</span></p>}
        {!isDescribing && <div className="dialog-actions pine-actions">
          <span className="is-muted" role="status">{isBusy ? 'Checking the script.' : notice || hint}</span>
          <button type="button" className={isAddShown ? undefined : 'is-primary'} title="Save (Ctrl+S)" disabled={!isSavable} onClick={() => void save(false)}>{isCopy ? 'Save copy' : 'Save'}</button>
          {isAddShown && <button type="button" className="is-primary" disabled={isLocked || saved === null} onClick={() => void save(true)}>{isSavable ? 'Save and add to chart' : 'Add to chart'}</button>}
        </div>}
      </div>
    </Dialog>
  );
}
