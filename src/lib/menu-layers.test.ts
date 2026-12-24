import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const shell = readFileSync(new URL('../styles/shell.css', import.meta.url), 'utf8');
const tokens = readFileSync(new URL('../../docs/design-system/tokens.css', import.meta.url), 'utf8');

// The z-index of the first rule for a selector, with var(--z-*) and calc(... + n) worked out.
function layer(selector: string): number {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const rule = new RegExp(`(?:^|\\n)${escaped}\\s*\\{([^}]*)\\}`).exec(shell);
  assert.ok(rule, `${selector} has a rule in shell.css`);
  const value = /z-index:\s*([^;]+);/.exec(rule[1])?.[1].trim();
  assert.ok(value, `${selector} sets a z-index`);
  const resolved = value.replace(/var\((--z-[\w-]+)\)/g, (_, name: string) => {
    const token = new RegExp(`${name}:\\s*(\\d+);`).exec(tokens)?.[1];
    assert.ok(token, `${name} is defined in tokens.css`);
    return token;
  });
  const sum = /^calc\((\d+)\s*\+\s*(\d+)\)$/.exec(resolved);
  return sum ? Number(sum[1]) + Number(sum[2]) : Number(resolved);
}

test('a menu opened from inside a popover is drawn in front of it (#128)', () => {
  assert.ok(layer('.context-menu') > layer('.popover'));
});

test('menus stay under the confirm scrim and over dialogs', () => {
  assert.ok(layer('.context-menu') < layer('.a5 .confirm-scrim'));
  assert.ok(layer('.context-menu') > layer('.dialog-backdrop'));
});
