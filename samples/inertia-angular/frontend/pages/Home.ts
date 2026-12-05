import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { InertiaLink } from '../inertia';
import { Layout } from '../layout.component';

@Component({
  imports: [Layout, InertiaLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-layout>
      <h1 class="page-title">Hello from {{ framework() }}</h1>
      <p class="page-subtitle">An Inertia page rendered by Angular.</p>

      <div class="card card-body stack">
        <p>
          This page came from <code>Results.Inertia('Home', ...)</code> in a Megh controller.
          Use the links on the left: the browser doesn't reload, because Inertia fetches the
          next page as JSON and Angular renders it.
        </p>
        <div class="row">
          <a inertiaLink="/contacts" class="btn btn-primary">
            View contacts <svg class="icon"><use href="#i-arrow-right" /></svg>
          </a>
          <a inertiaLink="/contacts/create" class="btn">
            <svg class="icon"><use href="#i-plus" /></svg> Add contact
          </a>
        </div>
      </div>
    </app-layout>
  `,
})
export default class Home {
  readonly framework = input.required<string>();
}
