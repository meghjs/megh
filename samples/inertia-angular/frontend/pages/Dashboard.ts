import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { DatePipe } from '@angular/common';
import { InertiaLink } from '../inertia';
import { AppLayout } from '../layouts/app-layout.component';
import { initials, useAuth } from '../auth';

type Contact = { id: number; name: string; email: string; addedBy: string; createdAt: string };
type Stats = { contacts: number | null; domains: number | null; users: number | null };
type RoleInfo = { key: string; name: string; description: string; permissions: { name: string; label: string }[] };

@Component({
  imports: [AppLayout, InertiaLink, DatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-layout [breadcrumbs]="[{ label: 'Dashboard' }]">
      <h1 class="page-title">{{ greeting() }}, {{ firstName() }}</h1>
      <p class="page-subtitle">Here's what your {{ role().name.toLowerCase() }} account can see today.</p>

      <div class="grid grid-3 stats">
        <div class="card stat">
          <span class="stat-icon"><svg class="icon"><use href="#i-users" /></svg></span>
          <div>
            <div class="stat-value">{{ stats().contacts ?? '—' }}</div>
            <div class="stat-label">Contacts</div>
          </div>
        </div>
        <div class="card stat">
          <span class="stat-icon is-green"><svg class="icon"><use href="#i-layers" /></svg></span>
          <div>
            <div class="stat-value">{{ stats().domains ?? '—' }}</div>
            <div class="stat-label">Email domains</div>
          </div>
        </div>
        <div class="card stat">
          <span class="stat-icon is-red"><svg class="icon"><use href="#i-shield" /></svg></span>
          <div>
            <div class="stat-value">{{ stats().users ?? '—' }}</div>
            <div class="stat-label">{{ stats().users === null ? 'Users (admins only)' : 'Users' }}</div>
          </div>
        </div>
      </div>

      <div class="dash-grid">
        <div class="card">
          <div class="card-header">
            <h3>Recent contacts</h3>
            @if (can('contacts.view')) {
              <div class="card-actions">
                <a inertiaLink="/contacts" class="btn btn-ghost btn-sm">View all <svg class="icon"><use href="#i-arrow-right" /></svg></a>
              </div>
            }
          </div>
          @if (can('contacts.view')) {
            <ul class="list recent">
              @for (c of recentContacts(); track c.id) {
                <li>
                  <span class="avatar avatar-sm">{{ initials(c.name) }}</span>
                  <div class="recent-main">
                    <strong>{{ c.name }}</strong>
                    <small class="muted mono">{{ c.email }}</small>
                  </div>
                  <small class="muted">{{ c.createdAt | date: 'mediumDate' }}</small>
                </li>
              } @empty {
                <li class="muted">No contacts yet.</li>
              }
            </ul>
          } @else {
            <div class="empty"><p class="muted">Your role can't see contacts.</p></div>
          }
        </div>

        <div class="card">
          <div class="card-header">
            <h3>Your access</h3>
            <span class="badge badge-brand card-actions">{{ role().name }}</span>
          </div>
          <div class="card-body stack">
            <p class="muted">{{ role().description }}.</p>
            <ul class="perm-list">
              @for (p of role().permissions; track p.name) {
                <li>
                  <svg class="icon"><use href="#i-check-circle" /></svg>
                  <span>{{ p.label }}</span>
                  <code>{{ p.name }}</code>
                </li>
              }
            </ul>
            @if (!can('users.manage')) {
              <p class="help">Need more? Ask an admin to change your role on the Users page.</p>
            }
          </div>
        </div>
      </div>
    </app-layout>
  `,
})
export default class Dashboard {
  readonly stats = input.required<Stats>();
  readonly recentContacts = input<Contact[]>([]);
  readonly role = input.required<RoleInfo>();

  protected readonly initials = initials;
  private readonly auth = useAuth();
  protected readonly can = this.auth.can;
  protected readonly firstName = computed(() => this.auth.user()?.name.split(' ')[0] ?? '');
  protected readonly greeting = computed(() => {
    const h = new Date().getHours();
    return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
  });
}
