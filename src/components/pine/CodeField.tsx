import { useEffect, useMemo, useRef, type CSSProperties, type KeyboardEvent } from 'react';
import { changedStretch } from '../../lib/pine/pine-edits';
import { indentAfter, offsetOf, PINE_INDENT } from '../../lib/pine/pine-editing';
import type { PineFinding } from '../../lib/pine/pine-lint';
import { CodePaint } from './CodePaint';

export interface CodeTarget {
  readonly line: number;
  readonly column: number;
}

export interface CodeChange {
  readonly text: string;
}

interface CodeFieldProps {
  value: string;
  // Where to put the caret; a new object goes there again.
  target: CodeTarget | null;
  // Text to type over the code, so Undo takes it back; a new object does it again.
  change: CodeChange | null;
  findings: readonly PineFinding[];
  isBusy: boolean;
  isHidden: boolean;
  describedBy: string;
  onSave: () => void;
  onLeave: () => void;
  onChange: (value: string) => void;
}

// A textarea with line numbers over the coloured code. Lines do not wrap, so a number always sits
// by its line and each letter over its painted twin.
export function CodeField({ value, target, change, findings, isBusy, isHidden, describedBy, onSave, onLeave, onChange }: CodeFieldProps) {
  const field = useRef<HTMLTextAreaElement>(null);
  const paint = useRef<HTMLDivElement>(null);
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
  const insert = (text: string) => field.current?.ownerDocument.execCommand(text ? 'insertText' : 'delete', false, text);

  // Typed after the effect, not in it: React cannot take the change in there, so it would set the old
  // value back into the field, and the undo history would go with it.
  useEffect(() => {
    if (!change) return;
    queueMicrotask(() => {
      const element = field.current;
      if (!element || change.text === element.value) return;
      const { start, end, text } = changedStretch(element.value, change.text);
      const { scrollTop } = element;
      element.focus();
      element.setSelectionRange(start, end);
      if (!insert(text)) onChange(change.text);
      element.scrollTop = scrollTop;
    });
    // Only a new change is typed, not every new onChange.
  }, [change]);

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

  const follow = ({ scrollTop, scrollLeft }: HTMLTextAreaElement) => {
    if (gutter.current) gutter.current.scrollTop = scrollTop;
    if (paint.current) paint.current.style.transform = `translate(${-scrollLeft}px, ${-scrollTop}px)`;
  };

  return (
    <div className="pine-code" hidden={isHidden}>
      <div className="pine-lines" ref={gutter} aria-hidden="true">
        {findings.map((finding, index) => finding.line && <span key={index} className={`pine-mark is-${finding.severity}`} style={{ '--line': finding.line - 1 } as CSSProperties} />)}
        <span className="pine-numbers">{numbers}</span>
      </div>
      <div className="pine-text">
        <CodePaint code={value} layer={paint} findings={findings} />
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
          aria-describedby={describedBy}
          onScroll={(event) => follow(event.currentTarget)}
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={onKeyDown}
        />
      </div>
    </div>
  );
}
