import { ChangeDetectionStrategy, Component } from '@angular/core';
import { useForm } from '../../inertia';
import { SettingsLayout } from '../../layouts/settings-layout.component';
import { Field } from '../../components/field.component';

@Component({
  imports: [SettingsLayout, Field],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <settings-layout section="Password">
      <section class="settings-section">
        <h2>Update password</h2>
        <p class="muted">Use a long, random password to keep your account safe.</p>
        <form class="stack" (submit)="$event.preventDefault(); save()" novalidate>
          <ui-field [form]="form" name="current_password" label="Current password" type="password" icon="i-lock" autocomplete="current-password" />
          <ui-field [form]="form" name="password" label="New password" type="password" icon="i-key" autocomplete="new-password" placeholder="At least 8 characters" />
          <ui-field [form]="form" name="password_confirmation" label="Confirm password" type="password" icon="i-key" autocomplete="new-password" />
          <div class="row">
            <button class="btn btn-primary" [class.is-loading]="form.processing()" [disabled]="form.processing()">Save password</button>
          </div>
        </form>
      </section>
    </settings-layout>
  `,
})
export default class Password {
  protected readonly form = useForm({ current_password: '', password: '', password_confirmation: '' });

  save() {
    // Passwords never stay in the form, whatever the outcome.
    this.form.put('/settings/password', { preserveScroll: true, onFinish: () => this.form.reset() });
  }
}
