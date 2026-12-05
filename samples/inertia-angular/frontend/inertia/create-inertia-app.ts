import {
  provideZonelessChangeDetection,
  type ApplicationRef,
  type EnvironmentProviders,
  type Provider,
  type Type,
} from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import {
  getInitialPageFromDOM,
  router,
  setupProgress,
  type Page,
} from '@inertiajs/core';
import { InertiaApp } from './app.component';
import { view } from './state';

type PageModule = Type<unknown> | { default: Type<unknown> };

export type CreateInertiaAppOptions = {
  /** Must match `rootId` in app.useInertia() (default "app"). */
  id?: string;
  /** Turns a page name such as `Contacts/Index` into its component (or a module exporting it as default). */
  resolve: (name: string, page?: Page) => PageModule | Promise<PageModule>;
  /** Extra application providers, as for bootstrapApplication(). */
  providers?: Array<Provider | EnvironmentProviders>;
  /** Inertia's progress bar; `false` turns it off. */
  progress?: false | Parameters<typeof setupProgress>[0];
};

export async function createInertiaApp({
  id = 'app',
  resolve,
  providers = [],
  progress = {},
}: CreateInertiaAppOptions): Promise<ApplicationRef> {
  const el = document.getElementById(id);
  const initialPage = getInitialPageFromDOM<Page>(id);
  if (!el || !initialPage) throw new Error(`[Inertia] No #${id} element or page data in the document.`);

  const resolveComponent = (name: string, page?: Page) =>
    Promise.resolve(resolve(name, page)).then((m) => ('default' in m ? m.default : m) as Type<unknown>);

  const [initialComponent] = await Promise.all([
    resolveComponent(initialPage.component, initialPage),
    router.decryptHistory().catch(() => {}),
  ]);

  let key = 0;
  view.set({ component: initialComponent, page: { ...initialPage, flash: initialPage.flash ?? {} }, key });

  router.init<Type<unknown>>({
    initialPage,
    resolveComponent,
    swapComponent: async ({ component, page, preserveState }) => {
      view.set({ component, page, key: preserveState ? key : ++key });
    },
    onFlash: (flash) => {
      const v = view();
      if (v) view.set({ ...v, page: { ...v.page, flash } });
    },
  });

  // The server renders <div id="app">; Angular bootstraps onto a child of it.
  el.replaceChildren(document.createElement('inertia-app'));
  const app = await bootstrapApplication(InertiaApp, {
    providers: [provideZonelessChangeDetection(), ...providers],
  });

  if (progress) setupProgress(progress);
  return app;
}
