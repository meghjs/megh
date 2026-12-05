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
      <div class="row">
        <div>
          <h1 class="page-title">Contacts</h1>
          <p class="page-subtitle">Stats computed at <span class="mono">{{ stats().at }}</span></p>
        </div>
        <span class="spacer"></span>
        <button type="button" class="btn" (click)="refreshStats()">
          <svg class="icon"><use href="#i-refresh" /></svg> Refresh stats
        </button>
        <a inertiaLink="/contacts/create" class="btn btn-primary">
          <svg class="icon"><use href="#i-plus" /></svg> Add contact
        </a>
      </div>

      <div class="grid grid-2 stats">
        <div class="card stat">
          <span class="stat-icon"><svg class="icon"><use href="#i-users" /></svg></span>
          <div><div class="stat-value">{{ stats().total }}</div><div class="stat-label">Contacts</div></div>
        </div>
        <div class="card stat">
          <span class="stat-icon is-green"><svg class="icon"><use href="#i-layers" /></svg></span>
          <div><div class="stat-value">{{ stats().domains }}</div><div class="stat-label">Email domains</div></div>
        </div>
      </div>

      <div class="card">
        <div class="table-wrap">
          <table class="table">
            <thead><tr><th>Name</th><th>Email</th><th></th></tr></thead>
            <tbody>
              @for (c of contacts(); track c.id) {
                <tr>
                  <td>
                    <div class="cell-user">
                      <span class="avatar avatar-sm">{{ initials(c.name) }}</span>
                      <strong>{{ c.name }}</strong>
                    </div>
                  </td>
                  <td class="mono">{{ c.email }}</td>
                  <td class="num">
                    <button
                      class="btn btn-ghost btn-sm btn-icon"
                      [inertiaLink]="'/contacts/' + c.id"
                      method="delete"
                      [attr.aria-label]="'Delete ' + c.name"
                    >
                      <svg class="icon"><use href="#i-trash" /></svg>
                    </button>
                  </td>
                </tr>
              } @empty {
                <tr><td colspan="3" class="muted">No contacts yet.</td></tr>
              }
            </tbody>
          </table>
        </div>
      </div>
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

  protected initials(name: string) {
    return name
      .split(/\s+/)
      .map((part) => part[0])
      .join('')
      .slice(0, 2)
      .toUpperCase();
  }
}
