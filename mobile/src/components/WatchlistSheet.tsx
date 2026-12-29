import { useState } from 'react';
import { useStore } from '../../../src/lib/store';
import { addSection, createWatchlist, deleteWatchlist, duplicateWatchlist, renameWatchlist, type WatchlistsState } from '../../../src/lib/watchlist-model';
import { prefs, watchSorts, type Prefs } from '../prefs';
import { openWatchlist, useWatchlist, watchlists } from '../watchlists';
import { Icon } from './Icon';
import { ListEditor } from './ListEditor';
import { NameField } from './NameField';
import { Sheet } from './Sheet';

interface WatchlistSheetProps {
  readonly onAdd: () => void;
  readonly onClose: () => void;
}

type Naming = 'list' | 'rename' | 'section' | null;

const selectSort = (state: Prefs) => state.watchSort;
const selectLists = (state: WatchlistsState) => state.lists;

// Which list is open, how it is ordered and what is in it.
export function WatchlistSheet({ onAdd, onClose }: WatchlistSheetProps) {
  const [naming, setNaming] = useState<Naming>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const sort = useStore(prefs, selectSort);
  const lists = useStore(watchlists, selectLists);
  const { list } = useWatchlist();
  const stopNaming = () => setNaming(null);

  // An order made by hand has to be seen: with no sections of its own the list shows by market type.
  const showOwnOrder = () => {
    const hasSections = list.entries.some((entry) => entry.kind === 'section');
    if (sort !== 'list' && !(hasSections && sort === 'sections')) prefs.set({ watchSort: hasSections ? 'sections' : 'list' });
  };

  const save = (change: (name: string) => void) => (name: string) => {
    change(name);
    stopNaming();
  };

  const open = (id: string) => {
    openWatchlist(id);
    setIsDeleting(false);
    stopNaming();
  };

  return (
    <Sheet title="Watchlists" isTall action={<button className="text-button tap" onClick={onClose}>Done</button>} onClose={onClose}>
      <div className="chips list-chips" role="radiogroup" aria-label="Open list">
        {lists.map((item) => <button key={item.id} role="radio" aria-checked={item.id === list.id} className={item.id === list.id ? 'chip is-on' : 'chip'} onClick={() => open(item.id)}>{item.name}</button>)}
        <button className="chip has-icon" onClick={() => setNaming('list')}><Icon name="plus" size={14} />New list</button>
      </div>
      {naming === 'list' && <NameField label="Name of the new list" button="Create" onSave={save((name) => watchlists.set((state) => createWatchlist(state, crypto.randomUUID(), name)))} onCancel={stopNaming} />}

      <section className="sheet-section">
        <h3>Order</h3>
        <div className="sort-grid" role="radiogroup" aria-label="Order">
          {watchSorts.map((option) => <button key={option.key} role="radio" aria-checked={sort === option.key} className={sort === option.key ? 'chip is-on tap' : 'chip tap'} onClick={() => prefs.set({ watchSort: option.key })}>{option.label}</button>)}
        </div>
      </section>

      <section className="sheet-section">
        <h3>{list.name}</h3>
        {naming === 'rename'
          ? <NameField label="List name" value={list.name} button="Save" onSave={save((name) => watchlists.set((state) => renameWatchlist(state, list.id, name)))} onCancel={stopNaming} />
          : (
            <div className="list-actions">
              <button className="secondary-button tap" onClick={onAdd}><Icon name="plus" size={16} />Markets</button>
              <button className="secondary-button tap" onClick={() => setNaming('section')}><Icon name="plus" size={16} />Section</button>
              <button className="secondary-button tap" onClick={() => setNaming('rename')}><Icon name="pencil" size={16} />Rename</button>
            </div>
          )}
        {naming === 'section' && <NameField label="Section name" placeholder="Section name, such as Majors" button="Add" onSave={save((name) => { watchlists.set((state) => ({ lists: state.lists.map((item) => item.id === list.id ? addSection(item, crypto.randomUUID(), name) : item) })); prefs.set({ watchSort: 'sections' }); })} onCancel={stopNaming} />}
        {list.entries.length ? <ListEditor key={list.id} list={list} onMoved={showOwnOrder} /> : <p className="empty">{list.name} is empty.</p>}
      </section>

      <div className="list-actions">
        <button className="secondary-button tap" onClick={() => watchlists.set((state) => duplicateWatchlist(state, list.id, crypto.randomUUID(), () => crypto.randomUUID()))}><Icon name="layers" size={16} />Duplicate</button>
        <button className="danger-button tap" onClick={() => setIsDeleting(true)}><Icon name="trash" size={16} />Delete list</button>
      </div>
      {isDeleting && (
        <div className="notice list-confirm" role="alertdialog" aria-label={`Delete ${list.name}?`}>
          <p>Delete {list.name}? If this phone is signed in, it is deleted on your other devices too.</p>
          <div className="list-actions">
            <button className="secondary-button tap" onClick={() => setIsDeleting(false)}>Keep it</button>
            <button className="danger-button tap" onClick={() => { watchlists.set((state) => deleteWatchlist(state, list.id)); setIsDeleting(false); }}>Delete</button>
          </div>
        </div>
      )}
    </Sheet>
  );
}
