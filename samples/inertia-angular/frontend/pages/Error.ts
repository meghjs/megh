import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { InertiaLink } from '../inertia';
import { useAuth } from '../auth';
import logoUrl from '../megh-logo.svg';

const MESSAGES: Record<number, { title: string; text: string }> = {
  403: { title: 'Not allowed', text: "Your role doesn't include this page. Ask an admin if you need it." },
  404: { title: 'Page not found', text: "This page doesn't exist, or it was deleted." },
};

/** What src/app.ts's exception filter renders for a 403 or 404. */
@Component({
  imports: [InertiaLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'error-page' },
  template: `
    <img [src]="logoUrl" alt="" class="error-logo" />
    <p class="error-code mono">{{ status() }}</p>
    <h1>{{ message().title }}</h1>
    <p class="muted">{{ message().text }}</p>
    <div class="row">
      <a [inertiaLink]="user() ? '/dashboard' : '/'" class="btn btn-primary">
        <svg class="icon"><use href="#i-arrow-left" /></svg> {{ user() ? 'Back to the dashboard' : 'Back home' }}
      </a>
    </div>
  `,
})
export default class ErrorPage {
  readonly status = input.required<number>();
  protected readonly logoUrl = logoUrl;
  protected readonly user = useAuth().user;
  protected readonly message = computed(() => MESSAGES[this.status()] ?? { title: 'Something went wrong', text: '' });
}
