import { useMemo } from 'react';
import { diffHunks, diffLines, type DiffLine } from '../../lib/pine/pine-edits';
import type { CheckedDraft } from '../../lib/pine/pine-draft';
import { pineSpans } from '../../lib/pine/pine-syntax';

const signs: Record<DiffLine['kind'], string> = { same: ' ', added: '+', removed: '-' };

const spoken: Record<DiffLine['kind'], string> = { same: '', added: 'Added: ', removed: 'Removed: ' };

interface DiffRowProps {
  line: DiffLine;
}

function DiffRow({ line }: DiffRowProps) {
  return (
    <div className={`pine-diff-row is-${line.kind}`}>
      <span className="pine-diff-number" aria-hidden="true">{line.line}</span>
      <span aria-hidden="true">{signs[line.kind]}</span>
      <code>{spoken[line.kind] && <span className="sr-only">{spoken[line.kind]}</span>}{pineSpans(line.text).map((span, index) => <span key={index} className={`is-${span.kind}`}>{span.text}</span>)}</code>
    </div>
  );
}

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`;

function verdictOf({ findings }: CheckedDraft): { tone: string; text: string } {
  const errors = findings.filter((finding) => finding.severity === 'error').length;
  if (errors) return { tone: 'is-down', text: `${plural(errors, 'error')} left` };
  return findings.length ? { tone: 'is-warn', text: `${plural(findings.length, 'warning')} left` } : { tone: 'is-up', text: 'No problems' };
}

interface DraftReviewProps {
  source: string;
  proposal: CheckedDraft;
  onUse: () => void;
  onDiscard: () => void;
}

// What the AI agent wrote or would change, checked by the Pine engine, before the editor's text is
// touched. A new script is shown whole: next to the template every line would read as a change.
export function DraftReview({ source, proposal, onUse, onDiscard }: DraftReviewProps) {
  const isNew = proposal.task === 'write';
  const hunks = useMemo(() => (isNew
    ? [{ skipped: 0, lines: proposal.source.trimEnd().split('\n').map((text, index): DiffLine => ({ text, line: index + 1, kind: 'same' })) }]
    : diffHunks(diffLines(source, proposal.source))), [isNew, source, proposal]);
  const { tone, text } = verdictOf(proposal);
  return (
    <section className="pine-review" aria-label={isNew ? 'New script' : 'Suggested changes'}>
      <div className="pine-review-head">
        <b>{isNew ? 'Written' : 'Suggested'} by {proposal.agent}</b>
        <span className={`tag ${tone}`}>{text}</span>
        <button type="button" onClick={onDiscard}>{isNew ? 'Back' : 'Discard'}</button>
        <button type="button" className="is-primary" autoFocus disabled={!hunks.length} onClick={onUse}>{isNew ? 'Use this script' : 'Use this version'}</button>
      </div>
      {proposal.changes.length > 0 && <ul className="pine-changes scroll">{proposal.changes.map((change, index) => <li key={index}>{change}</li>)}</ul>}
      {proposal.findings.length > 0 && <ul className="pine-changes scroll" aria-label="Still wrong">{proposal.findings.map((finding, index) => <li key={index}><b>Still there:</b> {finding.line && `Line ${finding.line}: `}{finding.text}</li>)}</ul>}
      <div className="pine-diff scroll" tabIndex={0} role="group" aria-label={isNew ? 'The code' : 'Changes to the code'}>
        {hunks.length ? hunks.map((hunk, index) => (
          <div key={index}>
            {hunk.skipped > 0 && <div className="pine-diff-gap">{plural(hunk.skipped, 'line')} unchanged</div>}
            {hunk.lines.map((line, row) => <DiffRow key={row} line={line} />)}
          </div>
        )) : <p className="is-muted">The agent changed nothing.</p>}
      </div>
    </section>
  );
}
