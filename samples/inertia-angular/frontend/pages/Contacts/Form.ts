import { ChangeDetectionStrategy, Component, computed, input, type OnInit } from '@angular/core';
import { InertiaLink, useForm } from '../../inertia';
import { AppLayout } from '../../layouts/app-layout.component';
import { Field } from '../../components/field.component';

type Contact = { id: number; name: string; email: string };

/** Adds a contact, or edits one when `contact` is set. */
@Component({
  imports: [AppLayout, Field, InertiaLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-layout [breadcrumbs]="[{ label: 'Contacts', href: '/contacts' }, { label: title() }]">
      <h1 class="page-title">{{ title() }}</h1>
      <p class="page-subtitle">Invalid input comes back from the server as <code>errors</code>.</p>

      <form class="card form-card" (submit)="$event.preventDefault(); submit()" novalidate>
        <div class="card-body stack">
          <ui-field [form]="form" name="name" label="Name" icon="i-user" autocomplete="off" placeholder="Jane Doe" [autofocus]="true" />
          <ui-field [form]="form" name="email" label="Email" type="email" icon="i-mail" autocomplete="off" placeholder="jane@example.com" />
        </div>
        <div class="card-footer">
          <span class="spacer"></span>
          <a inertiaLink="/contacts" class="btn">Cancel</a>
          <button class="btn btn-primary" [class.is-loading]="form.processing()" [disabled]="form.processing()">
            {{ contact() ? 'Save changes' : 'Save contact' }}
          </button>
        </div>
      </form>
    </app-layout>
  `,
})
export default class ContactForm implements OnInit {
  readonly contact = input<Contact | null>(null);
  protected readonly title = computed(() => (this.contact() ? `Edit ${this.contact()!.name}` : 'Add contact'));
  protected readonly form = useForm({ name: '', email: '' });

  ngOnInit() {
    const c = this.contact();
    if (c) {
      this.form.set('name', c.name);
      this.form.set('email', c.email);
    }
  }

  submit() {
    const c = this.contact();
    if (c) this.form.put(`/contacts/${c.id}`);
    else this.form.post('/contacts');
  }
}
