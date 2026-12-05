import { ChangeDetectionStrategy, Component } from '@angular/core';
import { InertiaLink, useForm } from '../../inertia';
import { AuthLayout } from '../../layouts/auth-layout.component';
import { Field } from '../../components/field.component';

@Component({
  imports: [AuthLayout, Field, InertiaLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <auth-layout title="Create an account" description="New accounts start as viewers. An admin can give you more.">
      <form class="stack" (submit)="$event.preventDefault(); submit()" novalidate>
        <ui-field [form]="form" name="name" label="Name" icon="i-user" autocomplete="name" placeholder="Jane Doe" [autofocus]="true" />
        <ui-field [form]="form" name="email" label="Email" type="email" icon="i-mail" autocomplete="email" placeholder="you@example.com" />
        <ui-field [form]="form" name="password" label="Password" type="password" icon="i-lock" autocomplete="new-password" placeholder="At least 8 characters" />
        <ui-field [form]="form" name="password_confirmation" label="Confirm password" type="password" icon="i-lock" autocomplete="new-password" />
        <button class="btn btn-primary btn-block" [class.is-loading]="form.processing()" [disabled]="form.processing()">
          Create account
        </button>
      </form>
      <p class="auth-switch">Already have an account? <a inertiaLink="/login">Log in</a></p>
    </auth-layout>
  `,
})
export default class Register {
  protected readonly form = useForm({ name: '', email: '', password: '', password_confirmation: '' });

  submit() {
    this.form.post('/register', { onFinish: () => this.form.reset('password', 'password_confirmation') });
  }
}
