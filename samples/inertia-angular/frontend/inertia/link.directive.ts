import { computed, Directive, ElementRef, inject, input, signal } from '@angular/core';
import {
  mergeDataIntoQueryString,
  router,
  shouldIntercept,
  type Method,
  type PreserveStateOption,
  type RequestPayload,
} from '@inertiajs/core';

/**
 * `<a inertiaLink="/contacts">` or `<button inertiaLink="/contacts/1" method="delete">`:
 * an Inertia visit instead of a full page load. Ctrl/middle clicks still open
 * a new tab (shouldIntercept), as with the official adapters.
 */
@Directive({
  selector: 'a[inertiaLink], button[inertiaLink]',
  host: {
    '[attr.href]': 'isAnchor ? url() : null',
    '[attr.type]': 'isAnchor ? null : "button"',
    '[attr.data-loading]': 'inFlight() > 0 ? "" : null',
    '(click)': 'onClick($event)',
  },
})
export class InertiaLink {
  readonly href = input.required<string>({ alias: 'inertiaLink' });
  readonly method = input<Method>('get');
  readonly data = input<RequestPayload>({});
  readonly replace = input(false);
  readonly preserveScroll = input<PreserveStateOption>(false);
  /** Defaults to true for non-GET visits, like the official adapters. */
  readonly preserveState = input<PreserveStateOption | null>(null);
  readonly only = input<string[]>([]);
  readonly except = input<string[]>([]);
  readonly headers = input<Record<string, string>>({});

  protected readonly isAnchor = inject(ElementRef).nativeElement.tagName === 'A';
  protected readonly inFlight = signal(0);

  private readonly merged = computed(() =>
    mergeDataIntoQueryString(this.method(), this.href(), this.data(), 'brackets'),
  );
  protected readonly url = computed(() => this.merged()[0]);

  // Host listeners type $event as Event; a click is always a MouseEvent.
  protected onClick(event: Event) {
    if (!shouldIntercept(event as MouseEvent)) return;
    event.preventDefault();
    router.visit(this.url(), {
      method: this.method(),
      data: this.merged()[1],
      replace: this.replace(),
      preserveScroll: this.preserveScroll(),
      preserveState: this.preserveState() ?? this.method() !== 'get',
      only: this.only(),
      except: this.except(),
      headers: this.headers(),
      onStart: () => this.inFlight.update((n) => n + 1),
      onFinish: () => this.inFlight.update((n) => n - 1),
    });
  }
}
