// The browser build's node:path, for the virtual files of node:fs: POSIX separators only.

function normalize(file: string): string {
  const parts: string[] = [];
  for (const part of file.split('/')) {
    if (part === '..') parts.pop();
    else if (part && part !== '.') parts.push(part);
  }
  return `${file.startsWith('/') ? '/' : ''}${parts.join('/')}`;
}

export const join = (...parts: string[]) => normalize(parts.filter(Boolean).join('/'));

export const dirname = (file: string) => {
  const index = file.replace(/\/+$/, '').lastIndexOf('/');
  return index < 0 ? '.' : index === 0 ? '/' : file.slice(0, index);
};

export const basename = (file: string) => file.replace(/\/+$/, '').split('/').pop() ?? '';

export default { basename, dirname, join, sep: '/' };
