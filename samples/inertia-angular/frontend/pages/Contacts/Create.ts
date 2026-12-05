import { ChangeDetectionStrategy, Component } from '@angular/core';
import { InertiaLink, useForm } from '../../inertia';
import { Layout } from '../../layout.component';

@Component({
  imports: [Layout, InertiaLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-layout>
      <h1 class="page-title">Add contact</h1>
      <p class="page-subtitle">Invalid input comes back from the server as <code>errors</code>.</p>

      <form class="card form-card" (submit)="$event.preventDefault(); submit()" novalidate>
        <div class="card-body stack">
          <div class="field">
            <label class="label" for="name">Name</label>
            <input
              #name
              id="name"
              class="input"
              [class.is-danger]="form.errors().name"
              [value]="form.data().name"
              (input)="form.set('name', name.value)"
              autocomplete="name"
              placeholder="Jane Doe"
            />
            @if (form.errors().name; as error) {
              <span class="help is-danger">{{ error }}</span>
            }
          </div>
          <div class="field">
            <label class="label" for="email">Email</label>
            <div class="input-icon">
              <svg class="icon"><use href="#i-mail" /></svg>
              <input
                #email
                id="email"
                type="email"
                class="input"
                [class.is-danger]="form.errors().email"
                [value]="form.data().email"
                (input)="form.set('email', email.value)"
                autocomplete="email"
                placeholder="jane@example.com"
              />
            </div>
            @if (form.errors().email; as error) {
              <span class="help is-danger">{{ error }}</span>
            }
          </div>
        </div>
        <div class="card-footer">
          <span class="spacer"></span>
          <a inertiaLink="/contacts" class="btn">Cancel</a>
          <button class="btn btn-primary" [class.is-loading]="form.processing()" [disabled]="form.processing()">
            Save contact
          </button>
        </div>
      </form>
    </app-layout>
  `,
})
export default class ContactsCreate {
  protected readonly form = useForm({ name: '', email: '' });

  submit() {
    this.form.post('/contacts');
  }
}
