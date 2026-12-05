import { ChangeDetectionStrategy, Component, input, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { router } from '../../inertia';
import { AppLayout } from '../../layouts/app-layout.component';
import { ConfirmDialog } from '../../components/confirm-dialog.component';
import { initials, ROLE_LABELS, useAuth, type AuthUser, type Role } from '../../auth';

type RoleInfo = { key: Role; name: string; description: string; permissions: string[] };

@Component({
  imports: [AppLayout, ConfirmDialog, DatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-layout [breadcrumbs]="[{ label: 'Administration' }, { label: 'Users & roles' }]">
      <h1 class="page-title">Users & roles</h1>
      <p class="page-subtitle">
        @if (can('users.manage')) {
          Change a user's role to change what they can do.
        } @else {
          You can see who has which role. Only admins can change them.
        }
      </p>

      <div class="card">
        <div class="table-wrap">
          <table class="table">
            <thead><tr><th>User</th><th>Role</th><th>Joined</th><th class="num">Actions</th></tr></thead>
            <tbody>
              @for (u of users(); track u.id) {
                <tr>
                  <td>
                    <div class="cell-user">
                      <span class="avatar avatar-sm">{{ initials(u.name) }}</span>
                      <div>
                        <strong>{{ u.name }}</strong>
                        @if (u.id === me()?.id) { <span class="badge">You</span> }
                        <div class="muted mono small">{{ u.email }}</div>
                      </div>
                    </div>
                  </td>
                  <td>
                    @if (can('users.manage') && u.id !== me()?.id) {
                      <select
                        class="select select-sm"
                        [value]="u.role"
                        (change)="setRole(u, $any($event.target).value)"
                        [attr.aria-label]="'Role of ' + u.name"
                      >
                        @for (r of roles(); track r.key) {
                          <option [value]="r.key" [selected]="r.key === u.role">{{ r.name }}</option>
                        }
                      </select>
                    } @else {
                      <span class="badge" [class.badge-brand]="u.role === 'admin'" [class.badge-success]="u.role === 'editor'">{{ roleLabels[u.role] }}</span>
                    }
                  </td>
                  <td class="muted">{{ u.createdAt | date: 'mediumDate' }}</td>
                  <td class="num">
                    @if (can('users.manage') && u.id !== me()?.id) {
                      <button type="button" class="btn btn-ghost btn-sm btn-icon is-danger" (click)="removing.set(u)" [attr.aria-label]="'Remove ' + u.name" title="Remove">
                        <svg class="icon"><use href="#i-trash" /></svg>
                      </button>
                    }
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      </div>

      <h2 class="section-title">Roles and permissions</h2>
      <div class="card">
        <div class="table-wrap">
          <table class="table matrix">
            <thead>
              <tr>
                <th>Permission</th>
                @for (r of roles(); track r.key) { <th class="center">{{ r.name }}</th> }
              </tr>
            </thead>
            <tbody>
              @for (p of permissions(); track p.name) {
                <tr>
                  <td><div>{{ p.label }}</div><code>{{ p.name }}</code></td>
                  @for (r of roles(); track r.key) {
                    <td class="center">
                      @if (r.permissions.includes(p.name)) {
                        <svg class="icon yes" aria-label="Yes"><use href="#i-check-circle" /></svg>
                      } @else {
                        <span class="no" aria-label="No">—</span>
                      }
                    </td>
                  }
                </tr>
              }
            </tbody>
          </table>
        </div>
        <div class="card-footer muted small">Roles and permissions live in <code>src/auth/permissions.ts</code>.</div>
      </div>

      <ui-confirm
        [open]="!!removing()"
        title="Remove this user?"
        [message]="(removing()?.name ?? '') + ' will lose access right away.'"
        confirmLabel="Remove"
        (confirm)="remove()"
        (cancel)="removing.set(null)"
      />
    </app-layout>
  `,
})
export default class UsersIndex {
  readonly users = input.required<AuthUser[]>();
  readonly roles = input.required<RoleInfo[]>();
  readonly permissions = input.required<{ name: string; label: string }[]>();

  protected readonly initials = initials;
  protected readonly roleLabels = ROLE_LABELS;
  private readonly auth = useAuth();
  protected readonly can = this.auth.can;
  protected readonly me = this.auth.user;
  protected readonly removing = signal<AuthUser | null>(null);

  protected setRole(user: AuthUser, role: Role) {
    router.put(`/users/${user.id}/role`, { role }, { preserveScroll: true });
  }

  protected remove() {
    const user = this.removing();
    if (!user) return;
    router.delete(`/users/${user.id}`, { preserveScroll: true, onFinish: () => this.removing.set(null) });
  }
}
