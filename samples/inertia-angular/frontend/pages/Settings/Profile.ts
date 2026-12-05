import { ChangeDetectionStrategy, Component, signal, type OnInit } from '@angular/core';
import { useForm } from '../../inertia';
import { SettingsLayout } from '../../layouts/settings-layout.component';
import { Field } from '../../components/field.component';
import { ConfirmDialog } from '../../components/confirm-dialog.component';
import { useAuth } from '../../auth';

@Component({
  imports: [SettingsLayout, Field, ConfirmDialog],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <settings-layout section="Profile">
      <section class="settings-section">
        <h2>Profile</h2>
        <p class="muted">Your name and email address.</p>
        <form class="stack" (submit)="$event.preventDefault(); save()" novalidate>
          <ui-field [form]="form" name="name" label="Name" icon="i-user" autocomplete="name" />
          <ui-field [form]="form" name="email" label="Email" type="email" icon="i-mail" autocomplete="email" />
          <div class="row">
            <button class="btn btn-primary" [class.is-loading]="form.processing()" [disabled]="form.processing() || !form.isDirty()">Save</button>
          </div>
        </form>
      </section>

      <section class="settings-section danger-zone">
        <h2>Delete account</h2>
        <p class="muted">Delete your account and everything in it. This can't be undone.</p>
        <div class="alert alert-danger">
          <svg class="icon"><use href="#i-alert" /></svg>
          <div>Please be careful: there's no way to get the account back.</div>
        </div>
        <div class="row">
          <button type="button" class="btn btn-danger" (click)="confirming.set(true)">Delete account</button>
        </div>
      </section>

      <ui-confirm
        [open]="confirming()"
        title="Delete your account?"
        message="Enter your password to confirm. You'll be logged out right away."
        confirmLabel="Delete account"
        [busy]="remove.processing()"
        (confirm)="destroy()"
        (cancel)="closeConfirm()"
      >
        <ui-field [form]="remove" name="password" label="Password" type="password" icon="i-lock" autocomplete="current-password" />
      </ui-confirm>
    </settings-layout>
  `,
})
export default class Profile implements OnInit {
  private readonly user = useAuth().user;
  protected readonly form = useForm({ name: '', email: '' });
  protected readonly remove = useForm({ password: '' });
  protected readonly confirming = signal(false);

  ngOnInit() {
    // Load the current values as the form's defaults, so Save waits for a change.
    const u = this.user();
    if (u) {
      this.form.set('name', u.name);
      this.form.set('email', u.email);
      this.form.setDefaults();
    }
  }

  save() {
    this.form.patch('/settings/profile', { preserveScroll: true });
  }

  destroy() {
    this.remove.delete('/settings/profile', { preserveScroll: true });
  }

  protected closeConfirm() {
    this.confirming.set(false);
    this.remove.reset();
    this.remove.clearErrors();
  }
}
