/**
 * The template snippets of `snippets/megh.code-snippets`, for editors that get
 * them from the language server. VS Code reads the file itself.
 */
import snippets from '../snippets/megh.code-snippets';
import { typedDirective } from './directive-complete';
import { maskMegh, meghAt } from './mask';

export type SnippetItem = {
  /** What to type: `@ifelse`, `form:method`. */
  label: string;
  /** Snippet text (VS Code / LSP snippet syntax) replacing `start`..cursor. */
  snippet: string;
  detail: string;
  start: number;
};

const ITEMS = Object.entries(snippets).map(([name, s]) => ({
  label: s.prefix,
  snippet: [s.body].flat().join('\n'),
  detail: s.description ?? name,
}));

/**
 * Snippets for `offset`, on a line of its own only: `@` ones after `@`, the
 * others where a tag could start. `{{` and `<x-` are left out: they are as
 * short as what they insert, and components have their own completion.
 */
export function completeSnippets(text: string, offset: number): SnippetItem[] {
  const lineStart = text.lastIndexOf('\n', offset - 1) + 1;
  const typed = /^\s*(@?[\w:-]*)$/.exec(text.slice(lineStart, offset))?.[1];
  if (typed === undefined) return [];
  const { masked, ranges } = maskMegh(text);
  const range = meghAt(ranges, offset);
  // Inside Megh code there are none, except on the directive name being typed.
  if (range && !(range.kind === 'directive' && offset <= range.start + 1 + range.name!.length)) return [];
  if (!inMarkup(masked, offset)) return [];
  const start = offset - typed.length;
  const directive = typed.startsWith('@');
  if (directive && !typedDirective(text, offset)) return [];
  return ITEMS.filter((s) => /^[@\w]/.test(s.label) && s.label.startsWith('@') === directive && s.label.startsWith(typed)).map(
    (s) => ({ ...s, start }),
  );
}

/** Is `offset` between tags: not inside one, nor in a script, a style or a comment? */
function inMarkup(masked: string, offset: number): boolean {
  const before = masked.slice(0, offset).toLowerCase();
  if (before.lastIndexOf('<!--') > before.lastIndexOf('-->')) return false;
  for (const tag of ['script', 'style']) {
    if (before.lastIndexOf(`<${tag}`) > before.lastIndexOf(`</${tag}`)) return false;
  }
  return before.lastIndexOf('<') <= before.lastIndexOf('>');
}
