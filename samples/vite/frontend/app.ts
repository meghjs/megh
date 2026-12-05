// The entry Vite builds. Imports CSS and an image the Vite way: in dev they
// come from the dev server, in a build from public/build with hashed names.
import './css/megh-ui-future.css';
import './css/app.css';
import logoUrl from './megh-logo.svg';
import { initTheme } from './theme';

type Note = { id: number; text: string; createdAt: string };

const $ = <T extends HTMLElement>(selector: string) => document.querySelector<T>(selector)!;

initTheme();
$<HTMLImageElement>('[data-logo]').src = logoUrl;

const form = $<HTMLFormElement>('#note-form');
const input = $<HTMLInputElement>('#note-text');
const error = $<HTMLSpanElement>('#note-error');
const list = $<HTMLUListElement>('#note-list');
const empty = $<HTMLParagraphElement>('#note-empty');
const count = $<HTMLDivElement>('#note-count');

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`/api/notes${path}`, {
    ...init,
    headers: { 'content-type': 'application/json', ...init?.headers },
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.message ?? `Request failed (${res.status})`);
  }
  return (res.status === 204 ? undefined : res.json()) as Promise<T>;
}

function render(notes: Note[]) {
  count.textContent = String(notes.length);
  empty.hidden = notes.length > 0;
  list.replaceChildren(
    ...notes.map((note) => {
      const li = document.createElement('li');
      const text = document.createElement('span');
      text.textContent = note.text; // textContent, never innerHTML: user input
      const time = document.createElement('span');
      time.className = 'list-meta';
      time.textContent = new Date(note.createdAt).toLocaleTimeString();
      const remove = document.createElement('button');
      remove.className = 'btn btn-ghost btn-sm btn-icon';
      remove.setAttribute('aria-label', 'Delete note');
      remove.innerHTML = '<svg class="icon"><use href="#i-trash"/></svg>';
      remove.addEventListener('click', async () => {
        await api(`/${note.id}`, { method: 'DELETE' });
        await refresh();
      });
      li.append(text, time, remove);
      return li;
    }),
  );
}

async function refresh() {
  render(await api<Note[]>(''));
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  error.hidden = true;
  input.classList.remove('is-danger');
  try {
    await api('', { method: 'POST', body: JSON.stringify({ text: input.value }) });
    input.value = '';
    await refresh();
  } catch (e) {
    error.textContent = (e as Error).message;
    error.hidden = false;
    input.classList.add('is-danger');
  }
});

refresh();
