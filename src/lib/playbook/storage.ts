// Playbooks on disk, in IndexedDB: a case holds a chart reading per timeframe, and a taught
// playbook's cases together run past what localStorage holds beside the workspace.

const DATABASE = 'openterm-playbooks';
const PLAYBOOKS = 'playbooks';

let database: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
  return (database ??= new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(PLAYBOOKS, { keyPath: 'id' });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('The playbook store could not be opened.'));
  }));
}

function finished(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error ?? new Error('The playbook store could not be written.'));
    transaction.onabort = () => reject(transaction.error ?? new Error('Writing the playbook store was cancelled.'));
  });
}

export async function loadPlaybookRecords(): Promise<unknown[]> {
  const db = await open();
  return new Promise((resolve, reject) => {
    const request = db.transaction(PLAYBOOKS).objectStore(PLAYBOOKS).getAll();
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('The playbook store could not be read.'));
  });
}

export async function savePlaybookRecord(record: { id: string }): Promise<void> {
  const db = await open();
  const transaction = db.transaction(PLAYBOOKS, 'readwrite');
  transaction.objectStore(PLAYBOOKS).put(record);
  await finished(transaction);
}
