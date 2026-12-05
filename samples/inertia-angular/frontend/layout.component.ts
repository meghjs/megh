import { ChangeDetectionStrategy, Component, computed } from '@angular/core';
import { InertiaLink, usePage } from './inertia';
import { nextTheme, theme, THEME_NAMES } from './theme';
import logoUrl from './megh-logo.svg';

@Component({
  selector: 'app-layout',
  imports: [InertiaLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <header class="app-header">
      <a inertiaLink="/" class="header-box brand">
        <img [src]="logoUrl" alt="MeghJs" />
        <span class="brand-divider"></span>
        <span class="brand-name">{{ page().props.appName }}</span>
      </a>
      <div class="header-spacer"></div>
      <button class="header-box" type="button" (click)="nextTheme()">
        <svg class="icon"><use href="#i-moon" /></svg>
        <span><span class="line-1">Theme</span><span class="line-2">{{ themeName() }}</span></span>
      </button>
    </header>

    <div class="app">
      <aside class="sidebar">
        <p class="sidebar-label">Inertia + Angular</p>
        <a inertiaLink="/" class="sidebar-link" [class.is-active]="path() === '/'">
          <svg class="icon"><use href="#i-home" /></svg> Home
        </a>
        <a inertiaLink="/contacts" class="sidebar-link" [class.is-active]="path() === '/contacts'">
          <svg class="icon"><use href="#i-users" /></svg> Contacts
        </a>
        <a inertiaLink="/contacts/create" class="sidebar-link" [class.is-active]="path() === '/contacts/create'">
          <svg class="icon"><use href="#i-plus" /></svg> Add contact
        </a>
      </aside>

      <main class="page">
        @if (flash()) {
          <div class="alert alert-success flash">
            <svg class="icon"><use href="#i-check-circle" /></svg>
            <div>{{ flash() }}</div>
          </div>
        }
        <ng-content />
      </main>
    </div>
  `,
})
export class Layout {
  protected readonly logoUrl = logoUrl;
  protected readonly page = usePage<{ appName: string; flash: { success: string | null } }>();
  protected readonly flash = computed(() => this.page().props.flash?.success);
  /** The page URL without its query string, to mark the current sidebar link. */
  protected readonly path = computed(() => this.page().url.split('?')[0]);
  protected readonly themeName = computed(() => THEME_NAMES[theme()]);
  protected readonly nextTheme = nextTheme;
}
