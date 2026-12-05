import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { InertiaLink, usePage } from '../inertia';
import { AppLayout } from './app-layout.component';

const LINKS = [
  { label: 'Profile', href: '/settings/profile', icon: 'i-user' },
  { label: 'Password', href: '/settings/password', icon: 'i-lock' },
  { label: 'Appearance', href: '/settings/appearance', icon: 'i-sun' },
];

/** The settings pages: a sub-navigation beside a narrow column of forms. */
@Component({
  selector: 'settings-layout',
  imports: [AppLayout, InertiaLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-layout [breadcrumbs]="[{ label: 'Settings', href: '/settings/profile' }, { label: section() }]">
      <h1 class="page-title">Settings</h1>
      <p class="page-subtitle">Your profile, password and how the app looks.</p>
      <div class="settings">
        <nav class="settings-nav" aria-label="Settings">
          @for (link of links; track link.href) {
            <a
              [inertiaLink]="link.href"
              class="sidebar-link"
              [class.is-active]="path() === link.href"
              [attr.aria-current]="path() === link.href ? 'page' : null"
            >
              <svg class="icon"><use [attr.href]="'#' + link.icon" /></svg> {{ link.label }}
            </a>
          }
        </nav>
        <div class="settings-body">
          <ng-content />
        </div>
      </div>
    </app-layout>
  `,
})
export class SettingsLayout {
  readonly section = input.required<string>();
  protected readonly links = LINKS;
  private readonly page = usePage();
  protected readonly path = computed(() => this.page().url.split('?')[0]);
}
