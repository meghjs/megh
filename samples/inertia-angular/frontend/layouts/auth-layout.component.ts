import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { InertiaLink, usePage } from '../inertia';
import type { SharedProps } from '../auth';
import { nextTheme, theme, THEMES } from '../theme';
import logoUrl from '../megh-logo.svg';

/** The guest pages: a centred card under the logo, with status messages on top. */
@Component({
  selector: 'auth-layout',
  imports: [InertiaLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'auth-shell' },
  template: `
    <button type="button" class="btn btn-ghost btn-icon auth-theme" (click)="nextTheme()" [attr.aria-label]="'Theme: ' + themeLabel()">
      <svg class="icon"><use [attr.href]="'#' + themeIcon()" /></svg>
    </button>
    <div class="auth-column">
      <a inertiaLink="/" class="auth-logo" aria-label="Home"><img [src]="logoUrl" alt="" /></a>
      <div class="card auth-card">
        <div class="auth-head">
          <h1>{{ title() }}</h1>
          <p class="muted">{{ description() }}</p>
        </div>
        @if (flash().status) {
          <div class="alert alert-success" role="status">
            <svg class="icon"><use href="#i-check-circle" /></svg>
            <div>{{ flash().status }}</div>
          </div>
        }
        <ng-content />
      </div>
      <ng-content select="[below]" />
    </div>
  `,
})
export class AuthLayout {
  readonly title = input.required<string>();
  readonly description = input('');

  protected readonly logoUrl = logoUrl;
  private readonly page = usePage<SharedProps>();
  protected readonly flash = computed(() => this.page().props.flash ?? { status: null });
  protected readonly themeLabel = computed(() => THEMES.find((t) => t.value === theme())!.label);
  protected readonly themeIcon = computed(() => THEMES.find((t) => t.value === theme())!.icon);
  protected readonly nextTheme = nextTheme;
}
