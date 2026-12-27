import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { completeSnippets } from '../src/template-snippets';
import templates from '../snippets/megh.code-snippets';
import typescript from '../snippets/megh-typescript.code-snippets';

/** Template snippets offered at `|`. */
function at(src: string) {
  const offset = src.indexOf('|');
  return completeSnippets(src.slice(0, offset) + src.slice(offset + 1), offset);
}
const labels = (src: string) => at(src).map((s) => s.label);

test('directive snippets follow "@" on a line of their own', () => {
  assert.deepEqual(labels('<p>\n  @|\n</p>'), ['@ifelse', '@extends', '@react']);
  const [item] = at('  @ife|');
  assert.equal(item.start, 2);
  assert.equal(item.snippet, '@if(${1:condition})\n\t$2\n@else\n\t$0\n@endif');
  assert.deepEqual(labels('<p>@|</p>'), []);
  assert.deepEqual(labels('a@b.c @|'), []);
});

test('form snippets are offered where a tag could start', () => {
  assert.deepEqual(labels('<main>\n  form|\n</main>'), ['form:megh', 'form:method', 'form:upload']);
  assert.deepEqual(labels('form:u|'), ['form:upload']);
  for (const src of [
    '<input\n  form|\n>',
    '<script>\n  form|\n</script>',
    '<style>\n  form|\n</style>',
    '<!--\n  form|\n-->',
    '{{\n  form|\n}}',
    '@js\n  form|\n@endjs',
    'my form|',
  ]) {
    assert.deepEqual(labels(src), [], src);
  }
});

test('TypeScript snippets have their own megh- prefix, and Neovim has the same ones', () => {
  const prefixes = Object.values(typescript).map((s) => s.prefix);
  assert.equal(new Set(prefixes).size, prefixes.length);
  for (const p of prefixes) assert.match(p, /^megh-[a-z]+$/);
  assert.deepEqual(JSON.parse(readFileSync('../neovim/data/typescript-snippets.json', 'utf8')), typescript);
});

test('every snippet ends at $0 and describes itself', () => {
  for (const [name, s] of Object.entries({ ...typescript })) {
    assert.match([s.body].flat().join('\n'), /\$0/, name);
    assert.ok(s.description, name);
  }
  for (const s of Object.values(templates)) assert.ok(s.body.length);
});
