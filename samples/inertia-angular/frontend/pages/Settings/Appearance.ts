import { ChangeDetectionStrategy, Component } from '@angular/core';
import { SettingsLayout } from '../../layouts/settings-layout.component';
import { setTheme, theme, THEMES } from '../../theme';

@Component({
  imports: [SettingsLayout],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <settings-layout section="Appearance">
      <section class="settings-section">
        <h2>Appearance</h2>
        <p class="muted">Saved in this browser. System follows your operating system.</p>
        <div class="theme-picker" role="radiogroup" aria-label="Theme">
          @for (t of themes; track t.value) {
            <button
              type="button"
              role="radio"
              class="theme-option"
              [class.is-active]="theme() === t.value"
              [attr.aria-checked]="theme() === t.value"
              (click)="setTheme(t.value)"
            >
              <span class="theme-swatch" [attr.data-swatch]="t.value"></span>
              <span><svg class="icon"><use [attr.href]="'#' + t.icon" /></svg> {{ t.label }}</span>
            </button>
          }
        </div>
      </section>
    </settings-layout>
  `,
})
export default class Appearance {
  protected readonly themes = THEMES;
  protected readonly theme = theme;
  protected readonly setTheme = setTheme;
}
