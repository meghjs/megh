import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';
import type { InertiaForm } from '../inertia';

/**
 * A labelled input bound to one field of a useForm() form, with the
 * server's error for that field under it. Password fields get a show/hide
 * button. Content projected as [hint] goes on the right of the label.
 */
@Component({
  selector: 'ui-field',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'field' },
  template: `
    <div class="field-head">
      <label class="label" [for]="id()">{{ label() }}</label>
      <ng-content select="[hint]" />
    </div>
    <div class="input-icon" [class.has-toggle]="isPassword()">
      @if (icon()) {
        <svg class="icon"><use [attr.href]="'#' + icon()" /></svg>
      }
      <input
        #el
        class="input"
        [id]="id()"
        [attr.name]="name()"
        [type]="shownType()"
        [class.is-danger]="error()"
        [value]="value()"
        (input)="form().set(name(), el.value)"
        [attr.autocomplete]="autocomplete()"
        [attr.placeholder]="placeholder() || null"
        [attr.aria-invalid]="error() ? 'true' : null"
        [attr.aria-describedby]="error() ? id() + '-error' : null"
        [autofocus]="autofocus()"
      />
      @if (isPassword()) {
        <button
          type="button"
          class="reveal"
          (click)="revealed.set(!revealed())"
          [attr.aria-label]="revealed() ? 'Hide password' : 'Show password'"
          [attr.aria-pressed]="revealed()"
        >
          <svg class="icon"><use [attr.href]="revealed() ? '#i-eye-off' : '#i-eye'" /></svg>
        </button>
      }
    </div>
    @if (error(); as message) {
      <span class="help is-danger" [id]="id() + '-error'">{{ message }}</span>
    }
  `,
})
export class Field {
  readonly form = input.required<InertiaForm<any>>();
  readonly name = input.required<string>();
  readonly label = input.required<string>();
  readonly type = input('text');
  readonly icon = input<string>('');
  readonly autocomplete = input<string>('off');
  readonly placeholder = input('');
  readonly autofocus = input(false);

  protected readonly revealed = signal(false);
  protected readonly id = computed(() => `field-${this.name()}`);
  protected readonly isPassword = computed(() => this.type() === 'password');
  protected readonly shownType = computed(() => (this.isPassword() && this.revealed() ? 'text' : this.type()));
  protected readonly value = computed(() => String(this.form().data()[this.name()] ?? ''));
  protected readonly error = computed(() => (this.form().errors() as Record<string, string>)[this.name()]);
}
