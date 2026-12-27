// The Neovim plugin is mirrored to its own repository, so it needs its own
// copy of the TypeScript snippets.
import { readFileSync, writeFileSync } from 'node:fs';

const from = new URL('../snippets/megh-typescript.code-snippets', import.meta.url);
const to = new URL('../../neovim/data/typescript-snippets.json', import.meta.url);
writeFileSync(to, readFileSync(from, 'utf8').replace(/\r\n/g, '\n'));
