import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { InertiaLink, router } from '../../inertia';
import { Layout } from '../../layout.component';

type Contact = { id: number; name: string; email: string };
type Stats = { total: number; domains: number; at: string };

@Component({
  imports: [Layout, InertiaLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-layout>
      <h1>Contacts</h1>
      <p>
        {{ stats().total }} contacts, {{ stats().domains }} domains
        <small>(computed {{ stats().at }})</small>
        <button type="button" (click)="refreshStats()">Refresh stats</button>
      </p>
      <ul>
        @for (c of contacts(); track c.id) {
          <li>
            {{ c.name }} &lt;{{ c.email }}&gt;
            <button [inertiaLink]="'/contacts/' + c.id" method="delete">Delete</button>
          </li>
        }
      </ul>
    </app-layout>
  `,
})
export default class ContactsIndex {
  readonly contacts = input.required<Contact[]>();
  readonly stats = input.required<Stats>();

  /** A partial reload: only `stats` is requested and resolved on the server. */
  refreshStats() {
    router.reload({ only: ['stats'] });
  }
}
