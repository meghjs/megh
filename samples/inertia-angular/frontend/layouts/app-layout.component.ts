import { ChangeDetectionStrategy, Component, computed, ElementRef, inject, input, signal } from '@angular/core';
import { InertiaLink, router, usePage } from '../inertia';
import { initials, ROLE_LABELS, useAuth, type SharedProps } from '../auth';
import { nextTheme, theme, THEMES } from '../theme';
// The short mark (cloud and M): it still reads when the sidebar collapses to icons.
import logoUrl from '../megh-mark.svg';

export type Crumb = { label: string; href?: string };

type NavItem = { label: string; href: string; icon: string; permission?: string; match?: string };

const NAV: { label: string; items: NavItem[] }[] = [
  {
    label: 'Platform',
    items: [
      { label: 'Dashboard', href: '/dashboard', icon: 'i-grid' },
      { label: 'Contacts', href: '/contacts', icon: 'i-users', permission: 'contacts.view' },
    ],
  },
  {
    label: 'Administration',
    items: [{ label: 'Users & roles', href: '/users', icon: 'i-shield', permission: 'users.view' }],
  },
];

const COLLAPSED_KEY = 'megh-sidebar-collapsed';
/** Module-level, so it survives page visits. */
const collapsed = signal(readCollapsed());

function readCollapsed() {
  try {
    return localStorage.getItem(COLLAPSED_KEY) === '1';
  } catch {
    return false;
  }
}

/**
 * The signed-in shell: a full-height sidebar (brand, navigation filtered by
 * permission, the user menu at the bottom) beside a top bar and the page.
 * The sidebar collapses to icons on wide screens and slides in on narrow ones.
 */
@Component({
  selector: 'app-layout',
  imports: [InertiaLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'shell',
    '[class.is-collapsed]': 'collapsed()',
    '[class.is-open]': 'mobileOpen()',
    '(document:click)': 'onDocumentClick($event)',
    '(document:keydown.escape)': 'menuOpen.set(false); mobileOpen.set(false)',
  },
  template: `
    <aside class="side" aria-label="Main">
      <a inertiaLink="/dashboard" class="side-brand" title="Dashboard">
        <img [src]="logoUrl" alt="" />
        <span class="side-text brand-name">{{ page().props.appName }}</span>
      </a>

      <nav class="side-nav">
        @for (group of nav(); track group.label) {
          <p class="sidebar-label side-text">{{ group.label }}</p>
          @for (item of group.items; track item.href) {
            <a
              [inertiaLink]="item.href"
              class="sidebar-link"
              [class.is-active]="isActive(item.href)"
              [attr.aria-current]="isActive(item.href) ? 'page' : null"
              [attr.title]="collapsed() ? item.label : null"
            >
              <svg class="icon"><use [attr.href]="'#' + item.icon" /></svg>
              <span class="side-text">{{ item.label }}</span>
            </a>
          }
        }
      </nav>

      <div class="side-foot">
        <a class="sidebar-link" href="https://github.com/meghjs/megh" target="_blank" rel="noopener" [attr.title]="collapsed() ? 'Repository' : null">
          <svg class="icon"><use href="#i-code" /></svg><span class="side-text">Repository</span>
        </a>
        <a class="sidebar-link" href="https://meghjs.dev" target="_blank" rel="noopener" [attr.title]="collapsed() ? 'Documentation' : null">
          <svg class="icon"><use href="#i-book" /></svg><span class="side-text">Documentation</span>
        </a>

        @if (user(); as u) {
          <div class="user-menu">
            <button
              type="button"
              class="user-button"
              (click)="menuOpen.set(!menuOpen())"
              aria-haspopup="menu"
              [attr.aria-expanded]="menuOpen()"
            >
              <span class="avatar avatar-sm">{{ initials(u.name) }}</span>
              <span class="side-text user-id">
                <strong>{{ u.name }}</strong>
                <small>{{ u.email }}</small>
              </span>
              <svg class="icon side-text"><use href="#i-updown" /></svg>
            </button>
            @if (menuOpen()) {
              <div class="user-popover" role="menu">
                <div class="user-popover-head">
                  <span class="avatar">{{ initials(u.name) }}</span>
                  <div>
                    <strong>{{ u.name }}</strong>
                    <small>{{ u.email }}</small>
                    <span class="badge badge-brand">{{ roleLabels[u.role] }}</span>
                  </div>
                </div>
                <hr />
                <a role="menuitem" inertiaLink="/settings/profile" (click)="menuOpen.set(false)">
                  <svg class="icon"><use href="#i-settings" /></svg> Settings
                </a>
                <button role="menuitem" type="button" (click)="cycleTheme()">
                  <svg class="icon"><use [attr.href]="'#' + themeIcon()" /></svg> Theme: {{ themeLabel() }}
                </button>
                <hr />
                <button role="menuitem" type="button" class="is-danger" (click)="logout()">
                  <svg class="icon"><use href="#i-logout" /></svg> Log out
                </button>
              </div>
            }
          </div>
        }
      </div>
    </aside>
    <div class="side-backdrop" (click)="mobileOpen.set(false)"></div>

    <div class="main">
      <header class="topbar">
        <button type="button" class="btn btn-ghost btn-icon" (click)="toggleSidebar()" aria-label="Toggle the sidebar">
          <svg class="icon"><use href="#i-panel" /></svg>
        </button>
        <span class="topbar-divider"></span>
        <nav class="breadcrumb" aria-label="Breadcrumb">
          @for (crumb of breadcrumbs(); track crumb.label; let last = $last) {
            @if (last) {
              <span class="current" aria-current="page">{{ crumb.label }}</span>
            } @else {
              @if (crumb.href) {
                <a [inertiaLink]="crumb.href">{{ crumb.label }}</a>
              } @else {
                <span>{{ crumb.label }}</span>
              }
              <span class="sep">/</span>
            }
          }
        </nav>
        <span class="header-spacer"></span>
        <button type="button" class="btn btn-ghost btn-icon" (click)="cycleTheme()" [attr.aria-label]="'Theme: ' + themeLabel()" [attr.title]="'Theme: ' + themeLabel()">
          <svg class="icon"><use [attr.href]="'#' + themeIcon()" /></svg>
        </button>
      </header>

      <main class="page">
        @if (flash().success) {
          <div class="alert alert-success flash" role="status">
            <svg class="icon"><use href="#i-check-circle" /></svg>
            <div>{{ flash().success }}</div>
          </div>
        }
        @if (flash().error) {
          <div class="alert alert-danger flash" role="alert">
            <svg class="icon"><use href="#i-alert" /></svg>
            <div>{{ flash().error }}</div>
          </div>
        }
        <ng-content />
      </main>
    </div>
  `,
})
export class AppLayout {
  readonly breadcrumbs = input<Crumb[]>([]);

  protected readonly logoUrl = logoUrl;
  protected readonly initials = initials;
  protected readonly roleLabels = ROLE_LABELS;
  protected readonly page = usePage<SharedProps>();
  private readonly auth = useAuth();
  protected readonly user = this.auth.user;
  protected readonly flash = computed(() => this.page().props.flash ?? { success: null, error: null });
  protected readonly collapsed = collapsed;
  protected readonly mobileOpen = signal(false);
  protected readonly menuOpen = signal(false);
  private readonly host = inject(ElementRef<HTMLElement>);

  /** Only the links the user may open, and no empty groups. */
  protected readonly nav = computed(() =>
    NAV.map((g) => ({ ...g, items: g.items.filter((i) => !i.permission || this.auth.can(i.permission)) })).filter(
      (g) => g.items.length,
    ),
  );

  private readonly path = computed(() => this.page().url.split('?')[0]);
  protected isActive(href: string) {
    return this.path() === href || this.path().startsWith(href + '/');
  }

  protected readonly themeLabel = computed(() => THEMES.find((t) => t.value === theme())!.label);
  protected readonly themeIcon = computed(() => THEMES.find((t) => t.value === theme())!.icon);
  protected cycleTheme() {
    nextTheme();
  }

  protected toggleSidebar() {
    if (matchMedia('(max-width: 900px)').matches) {
      this.mobileOpen.set(!this.mobileOpen());
      return;
    }
    collapsed.set(!collapsed());
    try {
      localStorage.setItem(COLLAPSED_KEY, collapsed() ? '1' : '0');
    } catch {}
  }

  protected logout() {
    this.menuOpen.set(false);
    router.post('/logout');
  }

  /** Close the user menu on a click outside it. */
  protected onDocumentClick(event: MouseEvent) {
    if (!this.menuOpen()) return;
    const menu = (this.host.nativeElement as HTMLElement).querySelector('.user-menu');
    if (menu && !menu.contains(event.target as Node)) this.menuOpen.set(false);
  }
}
