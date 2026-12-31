import { memo, useMemo, type RefObject } from 'react';
import type { PineFinding, PineSeverity } from '../../lib/pine/pine-lint';
import { markedLength, pineSpans, type PineSpan } from '../../lib/pine/pine-syntax';

interface PaintedSpan extends PineSpan {
  readonly mark: PineSeverity | null;
}

// The line's pieces, cut where a problem starts and ends.
function paintedSpans(line: string, column: number, severity: PineSeverity | null): PaintedSpan[] {
  const spans = pineSpans(line);
  if (!severity) return spans.map((span) => ({ ...span, mark: null }));
  const from = column - 1;
  const to = from + markedLength(line, column);
  let start = 0;
  return spans.flatMap((span) => {
    const cuts = [0, from - start, to - start, span.text.length].map((cut) => Math.max(0, Math.min(span.text.length, cut)));
    start += span.text.length;
    return [0, 1, 2].flatMap((index): PaintedSpan[] => {
      const text = span.text.slice(cuts[index], cuts[index + 1]);
      return text ? [{ text, kind: span.kind, mark: index === 1 ? severity : null }] : [];
    });
  });
}

interface CodeLineProps {
  text: string;
  // Where a problem starts, from 1.
  column: number;
  severity: PineSeverity | null;
}

const CodeLine = memo(function CodeLine({ text, column, severity }: CodeLineProps) {
  return (
    <div className="pine-line">
      {paintedSpans(text, column, severity).map((span, index) => (
        <span key={index} className={`is-${span.kind}${span.mark ? ` has-${span.mark}` : ''}`} style={span.kind === 'color' ? { boxShadow: `inset 0 -3px ${span.text}` } : undefined}>{span.text}</span>
      ))}
    </div>
  );
});

interface CodePaintProps {
  code: string;
  layer?: RefObject<HTMLDivElement | null>;
  findings: readonly PineFinding[];
}

// The code in its colours, drawn under a text field whose own letters are clear.
export function CodePaint({ code, layer, findings }: CodePaintProps) {
  const lines = useMemo(() => code.split('\n'), [code]);
  const marks = useMemo(() => {
    const byLine = new Map<number, PineFinding>();
    for (const finding of findings) if (finding.line && (finding.severity === 'error' || !byLine.has(finding.line))) byLine.set(finding.line, finding);
    return byLine;
  }, [findings]);
  return (
    <div className="pine-paint" ref={layer} aria-hidden="true">
      {lines.map((line, index) => {
        const mark = marks.get(index + 1);
        return <CodeLine key={index} text={line} column={mark?.column ?? 1} severity={mark?.severity ?? null} />;
      })}
    </div>
  );
}
