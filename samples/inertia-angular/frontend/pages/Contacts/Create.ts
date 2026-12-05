import { ChangeDetectionStrategy, Component } from '@angular/core';
import { useForm } from '../../inertia';
import { Layout } from '../../layout.component';

@Component({
  imports: [Layout],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-layout>
      <h1>Add contact</h1>
      <form (submit)="$event.preventDefault(); submit()" novalidate>
        <label>
          Name
          <input #name [value]="form.data().name" (input)="form.set('name', name.value)" autocomplete="name" />
        </label>
        @if (form.errors().name; as error) {
          <p class="error">{{ error }}</p>
        }
        <label>
          Email
          <input #email type="email" [value]="form.data().email" (input)="form.set('email', email.value)" autocomplete="email" />
        </label>
        @if (form.errors().email; as error) {
          <p class="error">{{ error }}</p>
        }
        <button [disabled]="form.processing()">Save</button>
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
