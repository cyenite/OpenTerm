import { useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react';
import { feedSymbol } from '../../../shared/feeds';
import { confirmAction } from '../../lib/confirm';
import { indentAfter, newPineSource, offsetOf, PINE_INDENT } from '../../lib/pine/pine-editing';
import type { PineFinding } from '../../lib/pine/pine-lint';
import { lintPine } from '../../lib/pine/pine-runtime';
import { pineScripts, pineScriptSource, pineStudyType, saveOwnPineScript } from '../../lib/pine/pine-scripts';
import { useStore } from '../../lib/store';
import { activeChart, addIndicator, closeDialog, openDialog, workspace } from '../../lib/workspace';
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
  findings: await lintPine(source).catch((error: unknown): PineFinding[] => [{ severity: 'warning', text: messageOf(error), line: null, column: null }]),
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

interface CodeTarget {
  readonly line: number;
  readonly column: number;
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

interface ProblemListProps {
  findings: readonly PineFinding[];
  onGoTo: (target: CodeTarget) => void;
}

function ProblemList({ findings, onGoTo }: ProblemListProps) {
  return (
    <ul id={PROBLEMS_ID} className="pine-problems scroll" aria-label="Problems">
      {findings.map((finding, index) => (
        <li key={index}>
          <button type="button" className="row tap" disabled={!finding.line} onClick={() => { if (finding.line) onGoTo({ line: finding.line, column: finding.column ?? 1 }); }}>
            <span className={`tag ${finding.severity === 'error' ? 'is-down' : 'is-warn'}`}>{finding.severity === 'error' ? 'Error' : 'Warning'}</span>
            <span className="pine-problem">{finding.text}</span>
            {finding.line && <span className="is-muted">Line {finding.line}</span>}
          </button>
        </li>
      ))}
    </ul>
  );
}

interface CodeFieldProps {
  value: string;
  // Where to put the caret; a new object goes there again.
  target: CodeTarget | null;
  findings: readonly PineFinding[];
  isBusy: boolean;
  onSave: () => void;
  onLeave: () => void;
  onChange: (value: string) => void;
}

// A plain textarea with line numbers. Lines do not wrap, so a number always sits by its line.
function CodeField({ value, target, findings, isBusy, onSave, onLeave, onChange }: CodeFieldProps) {
  const field = useRef<HTMLTextAreaElement>(null);
  const gutter = useRef<HTMLDivElement>(null);
  const lineCount = useMemo(() => value.split('\n').length, [value]);
  const numbers = useMemo(() => Array.from({ length: lineCount }, (_, index) => index + 1).join('\n'), [lineCount]);

  useEffect(() => {
    const element = field.current;
    if (!element || !target) return;
    const offset = offsetOf(element.value, target.line, target.column);
    element.focus();
    element.setSelectionRange(offset, offset);
    element.scrollTop = (target.line - 1) * parseFloat(getComputedStyle(element).lineHeight) - element.clientHeight / 2;
  }, [target]);

  // `insertText` keeps the field's own undo, which setting the value would throw away.
  const insert = (text: string) => field.current?.ownerDocument.execCommand('insertText', false, text);

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    const { value: text, selectionStart, selectionEnd } = event.currentTarget;
    const lineStart = text.lastIndexOf('\n', selectionStart - 1) + 1;
    if (event.nativeEvent.isComposing) return;
    if ((event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === 's') {
      event.preventDefault();
      onSave();
    } else if (event.key === 'Escape') {
      event.stopPropagation();
      onLeave();
    } else if (event.ctrlKey || event.metaKey || event.altKey || isBusy) {
      return;
    } else if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      insert(`\n${indentAfter(text.slice(lineStart, selectionStart))}`);
    } else if (event.key === 'Tab') {
      event.preventDefault();
      const isBlock = text.slice(selectionStart, selectionEnd).includes('\n');
      if (!isBlock && !event.shiftKey) {
        insert(PINE_INDENT);
        return;
      }
      const block = text.slice(lineStart, selectionEnd);
      const moved = block.split('\n').map((line) => (event.shiftKey ? line.replace(/^(?: {1,4}|\t)/, '') : line && PINE_INDENT + line)).join('\n');
      if (moved === block) return;
      event.currentTarget.setSelectionRange(lineStart, selectionEnd);
      insert(moved);
      if (isBlock) event.currentTarget.setSelectionRange(lineStart, lineStart + moved.length);
    }
  };

  return (
    <div className="pine-code">
      <div className="pine-lines" ref={gutter} aria-hidden="true">
        {findings.map((finding, index) => finding.line && <span key={index} className={`pine-mark is-${finding.severity}`} style={{ '--line': finding.line - 1 } as CSSProperties} />)}
        <span className="pine-numbers">{numbers}</span>
      </div>
      <textarea
        ref={field}
        className="plain scroll"
        wrap="off"
        value={value}
        readOnly={isBusy}
        autoFocus
        spellCheck={false}
        autoCapitalize="off"
        aria-label="Pine Script code"
        aria-invalid={findings.some((finding) => finding.severity === 'error')}
        aria-describedby={findings.length ? `${HINT_ID} ${PROBLEMS_ID}` : HINT_ID}
        onScroll={(event) => { if (gutter.current) gutter.current.scrollTop = event.currentTarget.scrollTop; }}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={onKeyDown}
      />
    </div>
  );
}

interface PineEditorDialogProps {
  // The script to open on; without one the dialog starts a new script.
  scriptId?: string;
}

export function PineEditorDialog({ scriptId }: PineEditorDialogProps) {
  const [id, setId] = useState(scriptId ?? null);
  const [saved, setSaved] = useState(scriptId ? null : newPineSource);
  const [source, setSource] = useState(scriptId ? '' : newPineSource);
  const [notice, setNotice] = useState('');
  const [loadError, setLoadError] = useState('');
  const [saveError, setSaveError] = useState('');
  const [isBusy, setIsBusy] = useState(false);
  const [hasSaved, setHasSaved] = useState(false);
  const [target, setTarget] = useState<CodeTarget | null>(null);
  const [lint, setLint] = usePineLint(saved === null ? null : source);
  const back = useRef<HTMLButtonElement>(null);
  const chart = useStore(workspace, (state) => activeChart(state));
  const script = useStore(pineScripts, (state) => state.scripts.find((candidate) => candidate.id === id));
  const isCopy = script?.origin.kind === 'tradingview';
  const isChanged = saved !== null && source !== saved;
  const isSavable = !isBusy && saved !== null && (!script || isChanged);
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

  const leave = async (go: () => void) => {
    const isLeaving = !isChanged || await confirmAction({
      title: 'Discard your changes?',
      body: `What you wrote in ${script?.name ?? 'the new script'} since the last save will be lost.`,
      keepLabel: 'Keep editing',
      goLabel: 'Discard changes',
      isDanger: true,
    });
    if (isLeaving) go();
  };

  const save = async (isAdding: boolean) => {
    if (isBusy) return;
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
    setNotice('');
    setSaveError('');
  };

  const hint = isOnChart ? 'Charts that show this script update when you save it.' : 'The script is listed under the name in its indicator() line.';
  const findings = lint?.findings ?? [];
  const isAddShown = !!chart && !isOnChart;

  return (
    <Dialog title={script ? 'Edit Pine script' : 'New Pine script'} width={880} onClose={() => void leave(closeDialog)}>
      <div className="pine-editor">
        <div className="pine-head">
          <button ref={back} type="button" className="tbtn tap" onClick={() => void leave(() => openDialog({ kind: 'indicators', ...(hasSaved ? { section: 'scripts' as const } : {}) }))}><Glyph name="chevronLeft" /> Indicators</button>
          <h3 className="h3">{script?.name}</h3>
          {saved !== null && <LintTag lint={lint} isBehind={lint?.source !== source} />}
          <span id={HINT_ID} className="is-muted">Tab indents. Esc leaves the code.</span>
        </div>
        {isCopy && <p className="callout is-plain" role="status"><span><b>This script comes from TradingView.</b> Saving makes a copy of your own in My scripts. The original and the charts that show it stay as they are.</span></p>}
        {loadError
          ? <p className="callout is-bad" role="alert"><span><b>The script's code could not be loaded.</b> {loadError}</span></p>
          : saved === null
            ? <p className="is-muted pine-loading" role="status">Loading the code.</p>
            : <CodeField value={source} target={target} findings={findings} isBusy={isBusy} onSave={() => { if (isSavable) void save(false); }} onLeave={() => back.current?.focus()} onChange={change} />}
        {findings.length > 0 && <ProblemList findings={findings} onGoTo={setTarget} />}
        {saveError && <p className="callout is-bad" role="alert"><span><b>Not saved.</b> {saveError}</span></p>}
        <div className="dialog-actions pine-actions">
          <span className="is-muted" role="status">{isBusy ? 'Checking the script.' : notice || hint}</span>
          <button type="button" className={isAddShown ? undefined : 'is-primary'} title="Save (Ctrl+S)" disabled={!isSavable} onClick={() => void save(false)}>{isCopy ? 'Save copy' : 'Save'}</button>
          {isAddShown && <button type="button" className="is-primary" disabled={isBusy || saved === null} onClick={() => void save(true)}>{isSavable ? 'Save and add to chart' : 'Add to chart'}</button>}
        </div>
      </div>
    </Dialog>
  );
}
