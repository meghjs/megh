import { AppService } from '@meghjs/core';
import type { CreateContactDto } from '../dtos/contact.dto';

export type Contact = { id: number; name: string; email: string; addedBy: string; createdAt: string };

/** In-memory store, so the sample needs no database. */
@AppService
export class ContactService {
  private nextId = 4;
  private contacts: Contact[] = [
    { id: 1, name: 'Ana Lima', email: 'ana@example.com', addedBy: 'Ada Admin', createdAt: '2026-11-02T09:15:00.000Z' },
    { id: 2, name: 'Bo Chen', email: 'bo@example.org', addedBy: 'Eddie Editor', createdAt: '2026-11-18T14:40:00.000Z' },
    { id: 3, name: 'Chidi Okafor', email: 'chidi@example.net', addedBy: 'Eddie Editor', createdAt: '2026-12-01T11:05:00.000Z' },
  ];

  all(): Contact[] {
    return [...this.contacts];
  }

  /** Contacts whose name or email contains `q`, newest first. */
  search(q: string): Contact[] {
    const needle = q.trim().toLowerCase();
    return this.contacts
      .filter((c) => !needle || c.name.toLowerCase().includes(needle) || c.email.toLowerCase().includes(needle))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  find(id: number): Contact | undefined {
    return this.contacts.find((c) => c.id === id);
  }

  create(input: CreateContactDto, addedBy: string): Contact {
    const contact = { id: this.nextId++, name: input.name, email: input.email, addedBy, createdAt: new Date().toISOString() };
    this.contacts.push(contact);
    return contact;
  }

  update(id: number, input: CreateContactDto): Contact | undefined {
    const contact = this.find(id);
    if (contact) Object.assign(contact, { name: input.name, email: input.email });
    return contact;
  }

  remove(id: number) {
    this.contacts = this.contacts.filter((c) => c.id !== id);
  }

  /** Stands in for an expensive query: only partial reloads that ask run it. */
  stats() {
    const domains = new Set(this.contacts.map((c) => c.email.split('@')[1]));
    return { total: this.contacts.length, domains: domains.size, at: new Date().toISOString() };
  }
}
