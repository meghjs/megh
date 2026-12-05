import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { InertiaLink } from '../inertia';
import { useAuth } from '../auth';
import { nextTheme, theme, THEMES } from '../theme';
import logoUrl from '../megh-logo.svg';

const FEATURES = [
  { icon: 'i-lock', title: 'Sessions and login', text: 'Log in, sign up, password resets and throttled attempts, on Megh sessions.' },
  { icon: 'i-shield', title: 'Roles and permissions', text: 'Routes check permissions with @Authorized; the sidebar hides what you cannot open.' },
  { icon: 'i-layers', title: 'Inertia + Angular', text: 'Server routes return pages; Angular renders them without full reloads.' },
];

/** The public landing page. */
@Component({
  imports: [InertiaLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'welcome' },
  template: `
    <header class="app-header">
      <a inertiaLink="/" class="header-box brand">
        <img [src]="logoUrl" alt="MeghJs" />
        <span class="brand-divider"></span>
        <span class="brand-name">Contacts</span>
      </a>
      <span class="header-spacer"></span>
      <button type="button" class="btn btn-ghost btn-icon" (click)="nextTheme()" [attr.aria-label]="'Theme: ' + themeLabel()">
        <svg class="icon"><use [attr.href]="'#' + themeIcon()" /></svg>
      </button>
      @if (user()) {
        <a inertiaLink="/dashboard" class="btn btn-primary">Dashboard</a>
      } @else {
        <a inertiaLink="/login" class="btn btn-ghost">Log in</a>
        <a inertiaLink="/register" class="btn btn-primary">Sign up</a>
      }
    </header>

    <main class="hero">
      <span class="badge badge-brand">{{ framework() }} · {{ version() }}</span>
      <h1>A starter app with accounts,<br />roles and permissions.</h1>
      <p class="muted">
        A Megh backend and an Angular frontend joined by Inertia: log in as an admin, an editor or a viewer
        and see what each one can do.
      </p>
      <div class="row hero-actions">
        @if (user()) {
          <a inertiaLink="/dashboard" class="btn btn-primary btn-lg">
            Go to the dashboard <svg class="icon"><use href="#i-arrow-right" /></svg>
          </a>
        } @else {
          <a inertiaLink="/login" class="btn btn-primary btn-lg">
            Log in <svg class="icon"><use href="#i-arrow-right" /></svg>
          </a>
          <a inertiaLink="/register" class="btn btn-lg">Create an account</a>
        }
      </div>

      <div class="grid grid-3 features">
        @for (f of features; track f.title) {
          <div class="card card-body">
            <span class="stat-icon"><svg class="icon"><use [attr.href]="'#' + f.icon" /></svg></span>
            <h3>{{ f.title }}</h3>
            <p class="muted">{{ f.text }}</p>
          </div>
        }
      </div>
    </main>
  `,
})
export default class Welcome {
  readonly framework = input.required<string>();
  readonly version = input.required<string>();

  protected readonly logoUrl = logoUrl;
  protected readonly features = FEATURES;
  protected readonly user = useAuth().user;
  protected readonly themeLabel = computed(() => THEMES.find((t) => t.value === theme())!.label);
  protected readonly themeIcon = computed(() => THEMES.find((t) => t.value === theme())!.icon);
  protected readonly nextTheme = nextTheme;
}
