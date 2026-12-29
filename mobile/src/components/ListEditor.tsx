import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { feedSymbol } from '../../../shared/feeds';
import { removeSection, renameSection, type WatchEntry, type Watchlist } from '../../../src/lib/watchlist-model';
import { moveRow, stepRow } from '../watchlist-view';
import { changeOpenWatchlist } from '../watchlists';
import { Icon } from './Icon';
import { NameField } from './NameField';

interface ListEditorProps {
  readonly list: Watchlist;
  readonly onMoved: () => void;
}

interface Drag {
  readonly to: number;
  readonly from: number;
  readonly offset: number;
}

interface Hold {
  y: number;
  frame: number;
  readonly startY: number;
  readonly startScroll: number;
  readonly from: number;
  readonly scroller: HTMLElement | null;
}

// Rows are one height, so where a dragged one lands is counted rather than measured.
const ROW_PX = 52;
const EDGE_PX = 64;
const SCROLL_PX = 9;

const shiftOf = (index: number, { from, to }: Drag): number => {
  if (index > from && index <= to) return -ROW_PX;
  return index < from && index >= to ? ROW_PX : 0;
};

// Every row of the open list in its own order, markets the phone cannot show included: they are the
// computer's. A row is dragged by its grip, which scrolls the list at either end.
export function ListEditor({ list, onMoved }: ListEditorProps) {
  const [drag, setDrag] = useState<Drag | null>(null);
  const [renamedId, setRenamedId] = useState<string | null>(null);
  const hold = useRef<Hold | null>(null);
  const { entries } = list;

  useEffect(() => () => cancelAnimationFrame(hold.current?.frame ?? 0), []);

  const place = (held: Hold): Drag => {
    const offset = held.y - held.startY + (held.scroller?.scrollTop ?? 0) - held.startScroll;
    return { offset, from: held.from, to: Math.min(entries.length - 1, Math.max(0, held.from + Math.round(offset / ROW_PX))) };
  };

  const follow = () => {
    const held = hold.current;
    if (!held) return;
    const box = held.scroller?.getBoundingClientRect();
    if (box && held.y < box.top + EDGE_PX) held.scroller!.scrollTop -= SCROLL_PX;
    if (box && held.y > box.bottom - EDGE_PX) held.scroller!.scrollTop += SCROLL_PX;
    setDrag(place(held));
    held.frame = requestAnimationFrame(follow);
  };

  const onPointerDown = (event: PointerEvent<HTMLButtonElement>, from: number) => {
    if (hold.current) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    const scroller = event.currentTarget.closest<HTMLElement>('.sheet-body');
    hold.current = { from, scroller, frame: 0, y: event.clientY, startY: event.clientY, startScroll: scroller?.scrollTop ?? 0 };
    follow();
  };

  const onPointerMove = (event: PointerEvent) => {
    if (hold.current) hold.current.y = event.clientY;
  };

  const release = (isDropped: boolean) => {
    const held = hold.current;
    if (!held) return;
    cancelAnimationFrame(held.frame);
    hold.current = null;
    setDrag(null);
    const { from, to } = place(held);
    if (!isDropped || from === to) return;
    changeOpenWatchlist((open) => moveRow(open, from, to > from ? to + 1 : to));
    onMoved();
  };

  const onKeyDown = (event: KeyboardEvent, index: number) => {
    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
    event.preventDefault();
    changeOpenWatchlist((open) => stepRow(open, index, event.key === 'ArrowUp' ? -1 : 1));
    onMoved();
  };

  const remove = (entry: WatchEntry, index: number) => changeOpenWatchlist((open) =>
    entry.kind === 'section' ? removeSection(open, entry.id, false) : { ...open, entries: open.entries.filter((_, at) => at !== index) });

  return (
    <ul className={drag ? 'list-editor is-dragging' : 'list-editor'}>
      {entries.map((entry, index) => {
        const isHeld = drag?.from === index;
        const name = entry.kind === 'section' ? entry.name : feedSymbol(entry.name);
        const offset = !drag ? 0 : isHeld ? drag.offset : shiftOf(index, drag);
        const key = entry.kind === 'section' ? entry.id : `${entry.name} ${entries.findIndex((other) => other.name === entry.name) === index ? '' : index}`;
        return (
          <li key={key} className={['editor-row', entry.kind === 'section' ? 'is-section' : '', isHeld ? 'is-held' : ''].filter(Boolean).join(' ')} style={offset ? { transform: `translate3d(0, ${offset}px, 0)` } : undefined}>
            {entry.kind === 'section' && renamedId === entry.id ? (
              <NameField label="Section name" value={entry.name} button="Save" onSave={(next) => { changeOpenWatchlist((open) => renameSection(open, entry.id, next)); setRenamedId(null); }} onCancel={() => setRenamedId(null)} />
            ) : (
              <>
                <button className="editor-grip" aria-label={`Move ${name}. Use the up and down arrow keys`} onPointerDown={(event) => onPointerDown(event, index)} onPointerMove={onPointerMove} onPointerUp={() => release(true)} onPointerCancel={() => release(false)} onKeyDown={(event) => onKeyDown(event, index)}><Icon name="grip" size={18} /></button>
                {entry.kind === 'section'
                  ? <button className="editor-name tap" aria-label={`Rename ${name}`} onClick={() => setRenamedId(entry.id)}>{name}<Icon name="pencil" size={14} /></button>
                  : <span className="editor-name">{name}</span>}
                <button className="icon-button tap" aria-label={entry.kind === 'section' ? `Remove the ${name} heading` : `Remove ${name}`} onClick={() => remove(entry, index)}><Icon name="trash" size={17} /></button>
              </>
            )}
          </li>
        );
      })}
    </ul>
  );
}
