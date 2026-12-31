import type { PineFinding, PineFix } from '../../lib/pine/pine-lint';
import type { CodeTarget } from './CodeField';

interface ProblemListProps {
  id: string;
  findings: readonly PineFinding[];
  // Whether the fixes still fit the text on screen.
  isFixable: boolean;
  onFix: (fixes: readonly PineFix[]) => void;
  onGoTo: (target: CodeTarget) => void;
}

export function ProblemList({ id, findings, isFixable, onFix, onGoTo }: ProblemListProps) {
  return (
    <ul id={id} className="pine-problems scroll" aria-label="Problems">
      {findings.map((finding, index) => {
        const { fix, help, line, text, column, severity } = finding;
        return (
          <li key={index}>
            <button type="button" className="row tap" disabled={!line} onClick={() => { if (line) onGoTo({ line, column: column ?? 1 }); }}>
              <span className={`tag ${severity === 'error' ? 'is-down' : 'is-warn'}`}>{severity === 'error' ? 'Error' : 'Warning'}</span>
              <span className="pine-problem">
                <span>{text}</span>
                {help && <span className="is-muted">{help}</span>}
              </span>
              {line && <span className="is-muted">Line {line}</span>}
            </button>
            {fix && <button type="button" className="tbtn tap" disabled={!isFixable} onClick={() => onFix([fix])}>{fix.label}</button>}
          </li>
        );
      })}
    </ul>
  );
}
