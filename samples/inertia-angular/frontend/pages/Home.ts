import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { Layout } from '../layout.component';

@Component({
  imports: [Layout],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-layout>
      <h1>Hello from {{ framework() }}</h1>
      <p>
        This page came from <code>Results.Inertia('Home', ...)</code>. Use the links above:
        the browser does not reload, Inertia fetches the next page as JSON.
      </p>
    </app-layout>
  `,
})
export default class Home {
  readonly framework = input.required<string>();
}
