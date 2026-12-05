import { computed, signal, type Type } from '@angular/core';
import type { Page, PageProps, SharedPageProps } from '@inertiajs/core';

/** What the root outlet renders: the page component, its page object and a remount key. */
export type InertiaView = {
  component: Type<unknown>;
  page: Page;
  /** A new key remounts the page (a visit without preserveState). */
  key: number;
};

/**
 * Module-level, like the Vue adapter's refs: one Inertia app per page.
 * The router writes it from outside Angular; signals schedule change
 * detection, so no NgZone is needed.
 */
export const view = signal<InertiaView | null>(null);

const page = computed(() => view()?.page as Page);

/** The current page object (props, url, component, flash...) as a signal. */
export function usePage<TProps extends PageProps = PageProps>() {
  return page as unknown as import('@angular/core').Signal<Page<TProps & SharedPageProps>>;
}
