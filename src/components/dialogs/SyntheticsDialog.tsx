import { useEffect, useMemo, useState } from 'react';
import { feedOf, feeds, feedSymbol, isBrokerSymbol } from '../../../shared/feeds';
import { formulaFunctions, MAX_FORMULA_LENGTH } from '../../../shared/formula';
import { builtInSynthetics, MAX_DIGITS, MAX_SYNTHETICS, syntheticNameProblem, type SyntheticDefinition } from '../../../shared/synthetics';
import { showSymbol } from '../../lib/commands';
import { confirmAction } from '../../lib/confirm';
import { loadFeedSymbols } from '../../lib/feed-symbols';
import { formatPrice } from '../../lib/format';
import { useStore } from '../../lib/store';
import { customSynthetics, dependentsOf, removeSynthetics, saveSynthetic } from '../../lib/synthetics/definitions';
import { syntheticSymbol } from '../../lib/synthetics/markets';
import { planDraft, planSynthetic, type ReadyPlan, type SyntheticPlan } from '../../lib/synthetics/plan';
import { syntheticSources } from '../../lib/synthetics/plans';
import { syntheticCharts } from '../../lib/synthetics/provider';
import { addToWatchlist, isWatched } from '../../lib/watchlists';
import { closeDialog } from '../../lib/workspace';
import { Dialog } from './Dialog';

// Long enough that a formula being typed is not called wrong at every key.
const CHECK_DELAY_MS = 500;
const DEFAULT_DIGITS = 5;

const blank = (formula = ''): SyntheticDefinition => ({ name: '', digits: DEFAULT_DIGITS, formula, description: '' });

// Five decimals for a price near 1, fewer as it grows, as brokers quote them.
const digitsFor = (value: number) => Math.max(2, DEFAULT_DIGITS - Math.max(0, Math.floor(Math.log10(Math.abs(value) || 1))));

const sourceLabel = (plan: ReadyPlan) => [...new Set(plan.symbols.map((symbol) => isBrokerSymbol(symbol) ? 'your broker' : feeds.find((feed) => feed.key === feedOf(symbol))!.label))].join(' and ');

interface PlanSummaryProps {
  plan: SyntheticPlan;
  digits: number;
  onValue?: (value: number) => void;
}

// What the formula last came to and where its prices come from, or why it has no price.
function PlanSummary({ plan, digits, onValue }: PlanSummaryProps) {
  const [value, setValue] = useState<number | null>(null);
  const [error, setError] = useState('');
  const key = plan.state === 'ready' ? plan.key : null;
  useEffect(() => {
    setValue(null);
    setError('');
    if (plan.state !== 'ready') return;
    let isCurrent = true;
    syntheticCharts.latestValue(plan).then((latest) => {
      if (!isCurrent) return;
      if (latest === null) setError('Its symbols have no prices at the same time, or the result is not a number.');
      else {
        setValue(latest);
        onValue?.(latest);
      }
    }, (reason: Error) => { if (isCurrent) setError(reason.message); });
    return () => { isCurrent = false; };
  }, [key]);
  if (plan.state === 'failed') return <p role="alert" className="is-loss">{plan.message}</p>;
  if (plan.state === 'pending') return <p className="is-muted">Waiting for the symbol lists to load.</p>;
  if (error) return <p role="alert" className="is-loss">{error}</p>;
  return (
    <p className="is-muted" aria-live="polite">
      {value === null ? 'Working out its value.' : <>Last hourly close <b className="synthetic-value">{formatPrice(value, digits)}</b>.</>} Priced from {sourceLabel(plan)}: {plan.symbols.map((symbol) => feedSymbol(symbol)).join(', ')}.
    </p>
  );
}

interface SymbolActionsProps {
  name: string;
}

function SymbolActions({ name }: SymbolActionsProps) {
  const symbol = syntheticSymbol(name);
  const [isListed, setIsListed] = useState(() => isWatched(symbol));
  return (
    <>
      <button type="button" disabled={isListed} onClick={() => { addToWatchlist([symbol]); setIsListed(true); }}>{isListed ? 'In this watchlist' : 'Add to watchlist'}</button>
      <button type="button" onClick={() => { showSymbol(symbol); closeDialog(); }}>Show on chart</button>
    </>
  );
}

interface BuiltInViewProps {
  definition: SyntheticDefinition;
  onCopy: () => void;
}

function BuiltInView({ definition, onCopy }: BuiltInViewProps) {
  const sources = useStore(syntheticSources, (state) => state.sources);
  const plan = useMemo(() => planSynthetic(definition, sources), [definition, sources]);
  return (
    <div className="synthetic-form">
      <h3 className="h3">{definition.name}</h3>
      <p>{definition.description}</p>
      <code className="synthetic-formula">{definition.formula}</code>
      <PlanSummary plan={plan} digits={definition.digits} />
      <div className="dialog-actions">
        <button type="button" onClick={onCopy}>Copy formula to a new symbol</button>
        <SymbolActions name={definition.name} />
      </div>
    </div>
  );
}

interface EditorProps {
  initial: SyntheticDefinition;
  isNew: boolean;
  onSaved: (name: string) => void;
  onDelete: () => void;
}

function Editor({ initial, isNew, onSaved, onDelete }: EditorProps) {
  const [draft, setDraft] = useState(initial);
  const [checked, setChecked] = useState(initial.formula);
  const [nameError, setNameError] = useState('');
  const [hasOwnDigits, setHasOwnDigits] = useState(!isNew);
  const sources = useStore(syntheticSources, (state) => state.sources);
  const plan = useMemo(() => (checked.trim() ? planDraft({ ...draft, formula: checked }, sources) : null), [checked, draft.name, sources]);
  const change = (patch: Partial<SyntheticDefinition>) => setDraft((current) => ({ ...current, ...patch }));
  const isChanged = isNew || draft.formula !== initial.formula || draft.digits !== initial.digits || draft.description !== initial.description;

  useEffect(() => {
    const timer = setTimeout(() => setChecked(draft.formula), CHECK_DELAY_MS);
    return () => clearTimeout(timer);
  }, [draft.formula]);

  const nameProblem = (): string => {
    if (!isNew) return '';
    if (sources.definitions.some((item) => item.name === draft.name)) return `You already have a symbol called ${draft.name}. Choose another name.`;
    if (sources.brokerNames.includes(draft.name) || sources.openTermNames.includes(draft.name)) return `${draft.name} is already a market symbol. Choose another name.`;
    return syntheticNameProblem(draft.name) ?? '';
  };

  // A symbol another account offers may be missing here, so only a formula that can never work is
  // kept from being saved.
  const save = () => {
    const problem = nameProblem();
    const current = planDraft(draft, sources);
    setNameError(problem);
    setChecked(draft.formula);
    if (problem || (current.state === 'failed' && current.at !== null)) return;
    saveSynthetic({ ...draft, formula: draft.formula.trim(), description: draft.description.trim() });
    onSaved(draft.name);
  };

  return (
    <form className="synthetic-form" onSubmit={(event) => { event.preventDefault(); save(); }}>
      {isNew ? (
        <label className="synthetic-field">
          <span>Name</span>
          <input autoFocus={!initial.formula} maxLength={24} spellCheck={false} autoComplete="off" value={draft.name} aria-invalid={!!nameError} onBlur={() => setNameError(draft.name ? nameProblem() : '')} onChange={(event) => { change({ name: event.target.value.toUpperCase() }); setNameError(''); }} />
          {nameError ? <small role="alert" className="is-loss">{nameError}</small> : <small className="is-muted">Shown in search, watchlists and on the chart. It cannot be changed later.</small>}
        </label>
      ) : <h3 className="h3">{initial.name}</h3>}
      <label className="synthetic-field">
        <span>Formula</span>
        <textarea rows={3} maxLength={MAX_FORMULA_LENGTH} spellCheck={false} value={draft.formula} aria-invalid={plan?.state === 'failed'} placeholder="XAUUSD / XAGUSD" onChange={(event) => change({ formula: event.target.value })} />
        <small className="is-muted">Symbols and numbers with + - * / ^ and brackets, and {formulaFunctions.map((item) => item.name).join(', ')}. Put names with spaces or dashes in quotes.</small>
      </label>
      {plan && draft.formula === checked && <PlanSummary plan={plan} digits={draft.digits} onValue={(value) => { if (!hasOwnDigits) change({ digits: digitsFor(value) }); }} />}
      <div className="synthetic-pair">
        <label className="synthetic-field">
          <span>Description</span>
          <input maxLength={80} value={draft.description} onChange={(event) => change({ description: event.target.value })} />
        </label>
        <label className="synthetic-field">
          <span>Decimals</span>
          <select value={draft.digits} onChange={(event) => { setHasOwnDigits(true); change({ digits: Number(event.target.value) }); }}>
            {Array.from({ length: MAX_DIGITS + 1 }, (_, digits) => <option key={digits}>{digits}</option>)}
          </select>
        </label>
      </div>
      <div className="dialog-actions">
        {!isNew && <button type="button" onClick={onDelete}>Delete</button>}
        {!isNew && <SymbolActions name={initial.name} />}
        <button type="submit" className="is-primary" disabled={!isChanged || !draft.name || !draft.formula.trim()}>Save symbol</button>
      </div>
    </form>
  );
}

interface NameListProps {
  title: string;
  names: readonly string[];
  selected: string | null;
  onSelect: (name: string) => void;
}

function NameList({ title, names, selected, onSelect }: NameListProps) {
  return (
    <div role="group" aria-label={title}>
      <div className="cap synthetic-cap">{title}</div>
      {names.map((name) => <button key={name} type="button" className={`row tap synthetic-name${name === selected ? ' is-sel' : ''}`} aria-pressed={name === selected} onClick={() => onSelect(name)}>{name}</button>)}
    </div>
  );
}

interface SyntheticsDialogProps {
  // The symbol to open on; without one the dialog starts a new symbol.
  name?: string;
  formula?: string;
}

export function SyntheticsDialog({ name, formula }: SyntheticsDialogProps) {
  const definitions = useStore(customSynthetics, (state) => state.definitions);
  const [selected, setSelected] = useState<string | null>(name ?? null);
  const [start, setStart] = useState(() => blank(formula));
  const own = definitions.find((item) => item.name === selected);
  const builtIn = builtInSynthetics.find((item) => item.name === selected);
  const groups = [...new Set(builtInSynthetics.map((item) => item.group))];

  useEffect(() => void loadFeedSymbols(), []);

  const startNew = (from = '') => {
    setStart(blank(from));
    setSelected(null);
  };

  const remove = async (item: SyntheticDefinition) => {
    const dependents = dependentsOf(item.name);
    const isConfirmed = await confirmAction({
      title: `Delete the symbol ${item.name}?`,
      body: `Charts and watchlists that show it will have no prices.${dependents.length ? ` ${dependents.join(', ')} ${dependents.length > 1 ? 'use' : 'uses'} it and will stop working.` : ''} The symbols in its formula stay as they are.`,
      keepLabel: 'Keep it',
      goLabel: 'Delete symbol',
      isDanger: true,
    });
    if (!isConfirmed) return;
    removeSynthetics([item.name]);
    startNew();
  };

  return (
    <Dialog title="Synthetic symbols" width={720}>
      <p className="is-muted">Symbols worked out from other symbols' prices. They can be charted, watched and given alerts, but not traded.</p>
      <div className="synthetic-body">
        <div className="synthetic-list scroll">
          <button type="button" className={`row tap synthetic-name${selected === null ? ' is-sel' : ''}`} disabled={definitions.length >= MAX_SYNTHETICS} onClick={() => startNew()}>New symbol</button>
          {definitions.length > 0 && <NameList title="Yours" names={definitions.map((item) => item.name)} selected={selected} onSelect={setSelected} />}
          {groups.map((group) => <NameList key={group} title={group} names={builtInSynthetics.filter((item) => item.group === group).map((item) => item.name)} selected={selected} onSelect={setSelected} />)}
        </div>
        {builtIn
          ? <BuiltInView key={builtIn.name} definition={builtIn} onCopy={() => startNew(builtIn.formula)} />
          : <Editor key={own ? `${own.name} ${own.formula}` : `new ${start.formula}`} initial={own ?? start} isNew={!own} onSaved={setSelected} onDelete={() => { if (own) void remove(own); }} />}
      </div>
    </Dialog>
  );
}
