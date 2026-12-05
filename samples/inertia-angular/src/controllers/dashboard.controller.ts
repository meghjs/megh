import { AuthUser, Controller, Get, Results } from '@meghjs/core';
import { hasPermission, permissionsOf, PERMISSIONS, ROLES } from '../auth/permissions';
import { ContactService } from '../services/contact.service';
import { UserService, type User } from '../services/user.service';

/** The home page after login. Needs only a login: the app's default. */
@Controller('/dashboard')
export class DashboardController {
  constructor(
    private readonly contacts: ContactService,
    private readonly users: UserService,
  ) {}

  @Get()
  async show(@AuthUser() user: User) {
    const canSeeContacts = hasPermission(user, 'contacts.view');
    const canSeeUsers = hasPermission(user, 'users.view');
    return Results.Inertia('Dashboard', {
      stats: {
        contacts: canSeeContacts ? this.contacts.all().length : null,
        domains: canSeeContacts ? this.contacts.stats().domains : null,
        users: canSeeUsers ? (await this.users.all()).length : null,
      },
      recentContacts: canSeeContacts ? this.contacts.search('').slice(0, 5) : [],
      role: {
        key: user.role,
        ...ROLES[user.role],
        permissions: permissionsOf(user.role).map((name) => ({ name, label: PERMISSIONS[name] })),
      },
    });
  }
}
