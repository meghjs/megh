import { AppService } from '@meghjs/core';

export type Note = { id: number; text: string; createdAt: string };

/** Notes kept in memory: they reset when the server restarts. */
@AppService
export class NoteService {
  private nextId = 1;
  private readonly notes: Note[] = [];

  constructor() {
    this.add('Edit frontend/css/app.css and watch this page change without a reload.');
    this.add('Run npm run build, then npm start: the same page loads the hashed build.');
  }

  all(): Note[] {
    return [...this.notes].reverse();
  }

  add(text: string): Note {
    const note = { id: this.nextId++, text: text.trim(), createdAt: new Date().toISOString() };
    this.notes.push(note);
    return note;
  }

  remove(id: number): boolean {
    const index = this.notes.findIndex((n) => n.id === id);
    if (index === -1) return false;
    this.notes.splice(index, 1);
    return true;
  }
}
