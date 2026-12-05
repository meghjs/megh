import { computed, signal } from '@angular/core';
import { router, type Method, type RequestPayload, type VisitOptions } from '@inertiajs/core';

type FormErrors<T> = Partial<Record<keyof T & string, string>>;

/**
 * A signal-based form, the Angular counterpart of useForm() in the official
 * adapters. It covers data, errors, processing, submit and reset;
 * the official ones also do remember, precognition and progress.
 */
export class InertiaForm<T extends Record<string, unknown>> {
  // A signal, so isDirty updates when a successful submit makes the data the new defaults.
  private readonly defaults;
  readonly data;
  readonly errors = signal<FormErrors<T>>({});
  readonly processing = signal(false);
  readonly wasSuccessful = signal(false);
  readonly hasErrors = computed(() => Object.keys(this.errors()).length > 0);
  readonly isDirty = computed(() => JSON.stringify(this.data()) !== JSON.stringify(this.defaults()));

  constructor(defaults: T) {
    this.defaults = signal<T>(structuredClone(defaults));
    this.data = signal<T>(structuredClone(defaults));
  }

  set<K extends keyof T>(field: K, value: T[K]) {
    this.data.update((d) => ({ ...d, [field]: value }));
  }

  reset(...fields: (keyof T)[]) {
    const fresh = structuredClone(this.defaults());
    this.data.update((d) =>
      fields.length ? { ...d, ...Object.fromEntries(fields.map((f) => [f, fresh[f]])) } : fresh,
    );
  }

  /** Make the current data the defaults, as the official adapters' `defaults()` does. */
  setDefaults() {
    this.defaults.set(structuredClone(this.data()));
  }

  clearErrors() {
    this.errors.set({});
  }

  submit(method: Method, url: string, options: Omit<VisitOptions, 'method' | 'data'> = {}) {
    const visit: Omit<VisitOptions, 'method' | 'data'> = {
      ...options,
      onStart: (visit) => {
        this.processing.set(true);
        this.wasSuccessful.set(false);
        return options.onStart?.(visit);
      },
      onSuccess: (page) => {
        this.errors.set({});
        this.wasSuccessful.set(true);
        this.defaults.set(structuredClone(this.data()));
        return options.onSuccess?.(page);
      },
      onError: (errors) => {
        this.errors.set(errors as FormErrors<T>);
        return options.onError?.(errors);
      },
      onFinish: (visit) => {
        this.processing.set(false);
        return options.onFinish?.(visit);
      },
    };
    // The router helpers, not router.visit(): post/put/patch/delete default to
    // preserveState: true, so a redirect back with errors keeps this form
    // (and the typed values) instead of remounting the page.
    const data = this.data() as RequestPayload;
    if (method === 'delete') router.delete(url, { ...visit, data });
    else router[method](url, data, visit);
  }

  get(url: string, options?: Omit<VisitOptions, 'method' | 'data'>) { this.submit('get', url, options); }
  post(url: string, options?: Omit<VisitOptions, 'method' | 'data'>) { this.submit('post', url, options); }
  put(url: string, options?: Omit<VisitOptions, 'method' | 'data'>) { this.submit('put', url, options); }
  patch(url: string, options?: Omit<VisitOptions, 'method' | 'data'>) { this.submit('patch', url, options); }
  delete(url: string, options?: Omit<VisitOptions, 'method' | 'data'>) { this.submit('delete', url, options); }
}

export function useForm<T extends Record<string, unknown>>(data: T): InertiaForm<T> {
  return new InertiaForm(data);
}
