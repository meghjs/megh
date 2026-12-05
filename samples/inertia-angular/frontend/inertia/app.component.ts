import { NgComponentOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, reflectComponentType } from '@angular/core';
import { view } from './state';

/**
 * The root component. Renders the current page with its props as inputs.
 *
 * Only props the page declares as inputs are passed: setting an unknown
 * input is an error in Angular (NG0303), and shared props such as `errors`
 * or `flash` reach every page. Pages read those through usePage().
 */
@Component({
  selector: 'inertia-app',
  imports: [NgComponentOutlet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <!-- Tracking by key remounts the page on visits that do not preserve state. -->
    @for (v of current(); track v.key) {
      <ng-container *ngComponentOutlet="v.component; inputs: v.inputs" />
    }
  `,
})
export class InertiaApp {
  protected readonly current = computed(() => {
    const v = view();
    if (!v) return [];
    const declared = new Set(reflectComponentType(v.component)?.inputs.map((i) => i.templateName) ?? []);
    const inputs = Object.fromEntries(Object.entries(v.page.props).filter(([name]) => declared.has(name)));
    return [{ key: v.key, component: v.component, inputs }];
  });
}
