import { readFileSync, readdirSync } from 'node:fs';
import { join, posix, relative, sep } from 'node:path';
import { parse, type DefaultTreeAdapterMap } from 'parse5';

type Node = DefaultTreeAdapterMap['node'];

function htmlFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    return entry.isDirectory() ? htmlFiles(path) : entry.name.endsWith('.html') ? [path] : [];
  });
}

function visit(node: Node, each: (node: DefaultTreeAdapterMap['element']) => void) {
  if ('tagName' in node) each(node);
  if ('childNodes' in node) for (const child of node.childNodes) visit(child, each);
}

function decode(value: string) {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

export function checkHtmlAnchors(outDir: string, base: string) {
  const origin = 'https://docs.invalid';
  const pages = new Map<string, { ids: Set<string>; links: string[] }>();
  for (const file of htmlFiles(outDir).sort()) {
    const path = relative(outDir, file).split(sep).join('/');
    const ids = new Set<string>();
    const links: string[] = [];
    visit(parse(readFileSync(file, 'utf8')), (element) => {
      for (const { name, value } of element.attrs) {
        if (name === 'id') ids.add(value);
        if (element.tagName === 'a' && name === 'name') ids.add(value);
        if (element.tagName === 'a' && name === 'href') links.push(value);
      }
    });
    pages.set(path, { ids, links });
  }

  const errors = new Set<string>();
  for (const [from, { links }] of pages) {
    const route = from === 'index.html' ? '' : from.replace(/index\.html$/, '').replace(/\.html$/, '');
    const fromUrl = new URL(base + route, origin);
    for (const href of links) {
      if (!href.includes('#') || /^[a-z][a-z\d+.-]*:|^\/\//i.test(href)) continue;
      const to = new URL(href, fromUrl);
      if (to.origin !== origin || !to.hash || !to.pathname.startsWith(base)) continue;
      const path = decode(to.pathname.slice(base.length));
      const target = pages.get(path) ?? pages.get(path + '.html') ?? pages.get(posix.join(path, 'index.html'));
      // VitePress already checks page links; resources like SVGs need not have HTML IDs.
      if (target && !target.ids.has(decode(to.hash.slice(1)))) errors.add(`${from}: ${href}`);
    }
  }
  if (errors.size) throw new Error(`Broken docs anchors:\n${[...errors].join('\n')}`);
}
