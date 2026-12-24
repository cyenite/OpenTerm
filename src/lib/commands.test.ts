import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { TerminalApi } from '../../shared/protocol';

const terminal = { platform: 'linux', on: () => () => undefined, request: async () => null } as unknown as TerminalApi;
Object.defineProperty(globalThis, 'window', { configurable: true, value: { terminal } });

const modules = Promise.all([import('./commands'), import('./workspace')]);

test('each side panel hides from its own button and comes back from the view menu or its shortcut (#126)', async () => {
  const [{ hidePanel, showSide, togglePanel }, { workspace }] = await modules;
  workspace.set({ isSideShown: true, sideTab: 'watch', isToolboxShown: true });
  hidePanel('side');
  assert.equal(workspace.get().isSideShown, false);
  assert.equal(workspace.get().isToolboxShown, true);
  hidePanel('trading');
  assert.equal(workspace.get().isToolboxShown, false);
  togglePanel('isToolboxShown');
  assert.equal(workspace.get().isToolboxShown, true);
  showSide('watch', true);
  assert.equal(workspace.get().isSideShown, true);
  assert.equal(workspace.get().sideTab, 'watch');
});
