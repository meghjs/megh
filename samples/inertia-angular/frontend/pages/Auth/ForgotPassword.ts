import { ChangeDetectionStrategy, Component, computed } from '@angular/core';
import { InertiaLink, useForm, usePage } from '../../inertia';
import { AuthLayout } from '../../layouts/auth-layout.component';
import { Field } from '../../components/field.component';
import type { SharedProps } from '../../auth';

@Component({
  imports: [AuthLayout, Field, InertiaLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <auth-layout title="Forgot your password?" description="Enter your email and we'll send you a link to choose a new one.">
      @if (resetLink(); as link) {
        <div class="alert alert-info" role="status">
          <svg class="icon"><use href="#i-key" /></svg>
          <div>
            <strong>Development only:</strong> the sample sends no mail, so here is the link (it's in the log too).
            <a [inertiaLink]="pathOf(link)" class="reset-link mono">Open the reset link</a>
          </div>
        </div>
      }
      <form class="stack" (submit)="$event.preventDefault(); submit()" novalidate>
        <ui-field [form]="form" name="email" label="Email" type="email" icon="i-mail" autocomplete="email" placeholder="you@example.com" [autofocus]="true" />
        <button class="btn btn-primary btn-block" [class.is-loading]="form.processing()" [disabled]="form.processing()">
          Email me a reset link
        </button>
      </form>
      <p class="auth-switch">Remembered it? <a inertiaLink="/login">Back to log in</a></p>
    </auth-layout>
  `,
})
export default class ForgotPassword {
  protected readonly form = useForm({ email: '' });
  private readonly page = usePage<SharedProps>();
  protected readonly resetLink = computed(() => this.page().props.flash?.resetLink);

  protected pathOf(link: string) {
    const url = new URL(link);
    return url.pathname + url.search;
  }

  submit() {
    this.form.post('/forgot-password');
  }
}
