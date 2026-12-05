import { ChangeDetectionStrategy, Component, input, type OnInit } from '@angular/core';
import { useForm } from '../../inertia';
import { AuthLayout } from '../../layouts/auth-layout.component';
import { Field } from '../../components/field.component';

@Component({
  imports: [AuthLayout, Field],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <auth-layout title="Choose a new password" description="The link works once, for an hour.">
      <form class="stack" (submit)="$event.preventDefault(); submit()" novalidate>
        <ui-field [form]="form" name="email" label="Email" type="email" icon="i-mail" autocomplete="email" />
        <ui-field [form]="form" name="password" label="New password" type="password" icon="i-lock" autocomplete="new-password" placeholder="At least 8 characters" [autofocus]="true" />
        <ui-field [form]="form" name="password_confirmation" label="Confirm password" type="password" icon="i-lock" autocomplete="new-password" />
        <button class="btn btn-primary btn-block" [class.is-loading]="form.processing()" [disabled]="form.processing()">
          Reset password
        </button>
      </form>
    </auth-layout>
  `,
})
export default class ResetPassword implements OnInit {
  readonly token = input.required<string>();
  readonly email = input('');
  protected readonly form = useForm({ token: '', email: '', password: '', password_confirmation: '' });

  ngOnInit() {
    this.form.set('token', this.token());
    this.form.set('email', this.email());
  }

  submit() {
    this.form.post('/reset-password', { onFinish: () => this.form.reset('password', 'password_confirmation') });
  }
}
