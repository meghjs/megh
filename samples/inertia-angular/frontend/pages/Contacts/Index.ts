import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { InertiaLink, router } from '../../inertia';
import { AppLayout } from '../../layouts/app-layout.component';
import { ConfirmDialog } from '../../components/confirm-dialog.component';
import { initials, useAuth } from '../../auth';

type Contact = { id: number; name: string; email: string; addedBy: string; createdAt: string };
type Stats = { total: number; domains: number; at: string };

@Component({
  imports: [AppLayout, InertiaLink, ConfirmDialog, DatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-layout [breadcrumbs]="[{ label: 'Contacts' }]">
      <div class="page-head">
        <div>
          <h1 class="page-title">Contacts</h1>
          <p class="page-subtitle">Stats computed at <span class="mono">{{ stats().at | date: 'mediumTime' }}</span></p>
        </div>
        <span class="spacer"></span>
        <button type="button" class="btn" (click)="refreshStats()">
          <svg class="icon"><use href="#i-refresh" /></svg> Refresh stats
        </button>
        @if (can('contacts.create')) {
          <a inertiaLink="/contacts/create" class="btn btn-primary">
            <svg class="icon"><use href="#i-plus" /></svg> Add contact
          </a>
        }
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
        <div class="card-header">
          <form class="input-icon search" role="search" (submit)="$event.preventDefault(); search(q.value)">
            <svg class="icon"><use href="#i-search" /></svg>
            <input #q class="input" type="search" name="q" placeholder="Search by name or email" [value]="filters().q" aria-label="Search contacts" />
          </form>
          @if (filters().q) {
            <button type="button" class="btn btn-ghost btn-sm" (click)="q.value = ''; search('')">Clear</button>
          }
        </div>
        <div class="table-wrap">
          <table class="table">
            <thead>
              <tr><th>Name</th><th>Email</th><th>Added by</th><th>Added</th><th class="num">Actions</th></tr>
            </thead>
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
                  <td class="muted">{{ c.addedBy }}</td>
                  <td class="muted">{{ c.createdAt | date: 'mediumDate' }}</td>
                  <td class="num actions">
                    @if (can('contacts.update')) {
                      <a class="btn btn-ghost btn-sm btn-icon" [inertiaLink]="'/contacts/' + c.id + '/edit'" [attr.aria-label]="'Edit ' + c.name" title="Edit">
                        <svg class="icon"><use href="#i-pencil" /></svg>
                      </a>
                    }
                    @if (can('contacts.delete')) {
                      <button type="button" class="btn btn-ghost btn-sm btn-icon is-danger" (click)="deleting.set(c)" [attr.aria-label]="'Delete ' + c.name" title="Delete">
                        <svg class="icon"><use href="#i-trash" /></svg>
                      </button>
                    }
                    @if (!can('contacts.update') && !can('contacts.delete')) {
                      <span class="badge">Read only</span>
                    }
                  </td>
                </tr>
              } @empty {
                <tr>
                  <td colspan="5" class="muted">{{ filters().q ? 'No contacts match "' + filters().q + '".' : 'No contacts yet.' }}</td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      </div>

      <ui-confirm
        [open]="!!deleting()"
        title="Delete this contact?"
        [message]="deleteMessage()"
        [busy]="busy()"
        (confirm)="destroy()"
        (cancel)="deleting.set(null)"
      />
    </app-layout>
  `,
})
export default class ContactsIndex {
  readonly contacts = input.required<Contact[]>();
  readonly stats = input.required<Stats>();
  readonly filters = input<{ q: string }>({ q: '' });

  protected readonly initials = initials;
  protected readonly can = useAuth().can;
  protected readonly deleting = signal<Contact | null>(null);
  protected readonly busy = signal(false);
  protected readonly deleteMessage = computed(
    () => `${this.deleting()?.name ?? ''} will be removed for everyone. This can't be undone.`,
  );

  /** A partial reload: only `stats` is requested and resolved on the server. */
  refreshStats() {
    router.reload({ only: ['stats'] });
  }

  protected search(q: string) {
    router.get('/contacts', q ? { q } : {}, { preserveState: true, replace: true });
  }

  protected destroy() {
    const contact = this.deleting();
    if (!contact) return;
    router.delete(`/contacts/${contact.id}`, {
      preserveScroll: true,
      onStart: () => this.busy.set(true),
      onFinish: () => {
        this.busy.set(false);
        this.deleting.set(null);
      },
    });
  }
}
