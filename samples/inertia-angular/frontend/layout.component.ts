import { ChangeDetectionStrategy, Component, computed } from '@angular/core';
import { InertiaLink, usePage } from './inertia';

@Component({
  selector: 'app-layout',
  imports: [InertiaLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <nav>
      <strong style="color: #fff">{{ page().props.appName }}</strong>
      <a inertiaLink="/">Home</a>
      <a inertiaLink="/contacts">Contacts</a>
      <a inertiaLink="/contacts/create">Add contact</a>
    </nav>
    <main>
      @if (flash()) {
        <p class="flash">{{ flash() }}</p>
      }
      <ng-content />
    </main>
  `,
})
export class Layout {
  protected readonly page = usePage<{ appName: string; flash: { success: string | null } }>();
  protected readonly flash = computed(() => this.page().props.flash?.success);
}
