// The browser build's node:fs: the few promise calls the sync stores make, kept in IndexedDB as
// whole text files keyed by path. Directories are implied by the paths, so mkdir does nothing.

const DATABASE = 'openterm-files';
const FILES = 'files';

class FileError extends Error {
  constructor(readonly code: string, operation: string, file: string) {
    super(`${code}: no such file, ${operation} '${file}'`);
  }
}

let database: Promise<IDBDatabase> | null = null;

function openDatabase(): Promise<IDBDatabase> {
  return database ??= new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(FILES);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => { database = null; reject(request.error ?? new Error('IndexedDB could not be opened.')); };
  });
}

async function transact<T>(mode: IDBTransactionMode, work: (files: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  const transaction = (await openDatabase()).transaction(FILES, mode);
  const request = work(transaction.objectStore(FILES));
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve(request ? request.result : undefined);
    transaction.onerror = () => reject(transaction.error ?? new Error('IndexedDB failed.'));
    transaction.onabort = () => reject(transaction.error ?? new Error('IndexedDB stopped.'));
  });
}

const textOf = (data: string | Uint8Array) => typeof data === 'string' ? data : new TextDecoder().decode(data);

async function readFile(file: string): Promise<string> {
  const text = await transact<string | undefined>('readonly', (files) => files.get(file));
  if (typeof text !== 'string') throw new FileError('ENOENT', 'open', file);
  return text;
}

async function writeFile(file: string, data: string | Uint8Array): Promise<void> {
  await transact('readwrite', (files) => { files.put(textOf(data), file); });
}

async function appendFile(file: string, data: string | Uint8Array): Promise<void> {
  await transact('readwrite', (files) => {
    const current = files.get(file);
    current.onsuccess = () => files.put(`${typeof current.result === 'string' ? current.result : ''}${textOf(data)}`, file);
  });
}

async function rename(from: string, to: string): Promise<void> {
  let isMissing = false;
  await transact('readwrite', (files) => {
    const current = files.get(from);
    current.onsuccess = () => {
      if (typeof current.result !== 'string') { isMissing = true; return; }
      files.put(current.result, to);
      files.delete(from);
    };
  });
  if (isMissing) throw new FileError('ENOENT', 'rename', from);
}

async function rm(file: string, options: { readonly force?: boolean } = {}): Promise<void> {
  if (!options.force) await readFile(file);
  await transact('readwrite', (files) => { files.delete(file); });
}

async function stat(file: string): Promise<{ readonly size: number }> {
  return { size: new TextEncoder().encode(await readFile(file)).length };
}

async function access(file: string): Promise<void> {
  await readFile(file);
}

async function mkdir(): Promise<void> {}

export const promises = { access, appendFile, mkdir, readFile, rename, rm, stat, writeFile };

// Only the desktop reads files it shipped with; in the browser there are none.
export function readFileSync(file: string): never {
  throw new FileError('ENOENT', 'open', file);
}
