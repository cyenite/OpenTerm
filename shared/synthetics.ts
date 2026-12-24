import { FormulaError, formulaSize, mapFormulaSymbols, parseFormula, type FormulaNode } from './formula';
import { builtInSynthetics, type SyntheticDefinition } from './synthetic-catalogue';

export { builtInSynthetics, type BuiltInSynthetic, type SyntheticDefinition } from './synthetic-catalogue';

export const MAX_SYNTHETICS = 200;
export const MAX_COMPONENTS = 20;
export const MAX_DIGITS = 8;

const MAX_DESCRIPTION = 80;
// Formulas over formulas multiply; past this a chart would spend its time on arithmetic.
const MAX_SIZE = 2_000;

const namePattern = /^[A-Z][A-Z0-9_.]{1,23}$/;

const builtIns = new Map(builtInSynthetics.map((item) => [item.name, item]));

export const isBuiltInSynthetic = (name: string) => builtIns.has(name);

export function syntheticNameProblem(name: string): string | null {
  if (!namePattern.test(name)) return 'Use 2 to 24 letters, digits, dots or underscores, starting with a letter.';
  return isBuiltInSynthetic(name) ? `${name} is a built-in symbol. Choose another name.` : null;
}

// A saved or synced definition, or null when it does not read. A formula that parses but names an
// unknown symbol is kept: another account may offer it.
export function restoreSynthetic(value: unknown): SyntheticDefinition | null {
  if (!value || typeof value !== 'object') return null;
  const { name, digits, formula, description } = value as Record<string, unknown>;
  if (typeof name !== 'string' || syntheticNameProblem(name) || typeof formula !== 'string') return null;
  if (typeof digits !== 'number' || !Number.isInteger(digits) || digits < 0 || digits > MAX_DIGITS) return null;
  try {
    parseFormula(formula);
  } catch {
    return null;
  }
  return { name, digits, formula, description: typeof description === 'string' ? description.slice(0, MAX_DESCRIPTION) : '' };
}

export function restoreSynthetics(value: unknown): SyntheticDefinition[] {
  if (!Array.isArray(value)) return [];
  const byName = new Map(value.flatMap((item) => {
    const definition = restoreSynthetic(item);
    return definition ? [[definition.name, definition] as const] : [];
  }));
  return [...byName.values()].slice(0, MAX_SYNTHETICS);
}

// What a name in a formula stands for: a market's own symbol, another synthetic, or nothing.
export type FormulaReference = { readonly market: string } | { readonly synthetic: SyntheticDefinition } | null;

export interface ExpandedFormula {
  readonly node: FormulaNode;
  // Names nothing answers to, as written.
  readonly missing: readonly string[];
}

const chain = (names: readonly string[]) => names.length === 2 ? `${names[0]} uses itself` : names.slice(1).reduce((text, name, index) => `${text}${index ? ', which uses' : ' uses'} ${name}`, names[0]);

// The definition's formula with every synthetic in it replaced by its own formula, so only market
// symbols are left. `isBuiltIn` lets the caller keep a user's symbol out of a shipped formula.
export function expandSynthetic(definition: SyntheticDefinition, resolve: (name: string, isBuiltIn: boolean) => FormulaReference): ExpandedFormula {
  const missing = new Set<string>();
  let size = 0;
  const expand = (current: SyntheticDefinition, path: readonly string[]): FormulaNode => {
    const node = parseFormula(current.formula);
    size += formulaSize(node);
    if (size > MAX_SIZE) throw new FormulaError('This formula is too large once the symbols it uses are written out.');
    return mapFormulaSymbols(node, (symbol) => {
      const found = resolve(symbol.name, isBuiltInSynthetic(current.name));
      const at = path.length === 1 ? symbol.at : 0;
      if (!found) {
        missing.add(symbol.name);
        return symbol;
      }
      if ('market' in found) return { ...symbol, name: found.market };
      const next = found.synthetic.name;
      if (path.includes(next)) throw new FormulaError(`${chain([...path.slice(path.indexOf(next)), next])}, so it can never be worked out.`, at);
      return expand(found.synthetic, [...path, next]);
    });
  };
  return { node: expand(definition, [definition.name]), missing: [...missing] };
}
