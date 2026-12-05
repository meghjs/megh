import { ChangeDetectionStrategy, Component, ElementRef, effect, input, output, viewChild } from '@angular/core';

/**
 * A modal for destructive actions, on the native <dialog>: it traps focus,
 * closes on Esc and returns focus to the button that opened it.
 * Extra fields (a password, say) go in as content.
 */
@Component({
  selector: 'ui-confirm',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <dialog #dialog class="modal confirm" (close)="cancel.emit()" (click)="onBackdrop($event)">
      <form method="dialog" (submit)="$event.preventDefault(); confirm.emit()">
        <div class="modal-head">
          <span class="stat-icon is-red"><svg class="icon"><use href="#i-alert" /></svg></span>
          <h3>{{ title() }}</h3>
        </div>
        <div class="modal-body">
          <p>{{ message() }}</p>
          <ng-content />
        </div>
        <div class="modal-foot">
          <button type="button" class="btn" (click)="dialog.close()">Cancel</button>
          <button type="submit" class="btn btn-danger" [class.is-loading]="busy()" [disabled]="busy()">
            {{ confirmLabel() }}
          </button>
        </div>
      </form>
    </dialog>
  `,
})
export class ConfirmDialog {
  readonly open = input(false);
  readonly title = input.required<string>();
  readonly message = input('');
  readonly confirmLabel = input('Delete');
  readonly busy = input(false);
  readonly confirm = output<void>();
  readonly cancel = output<void>();

  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');

  constructor() {
    effect(() => {
      const el = this.dialog().nativeElement;
      if (this.open() && !el.open) el.showModal();
      if (!this.open() && el.open) el.close();
    });
  }

  /** A click on the backdrop (the dialog itself, outside its form) cancels. */
  protected onBackdrop(event: MouseEvent) {
    if (event.target === this.dialog().nativeElement) this.dialog().nativeElement.close();
  }
}
