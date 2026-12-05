import {
  Authorized,
  AuthUser,
  Body,
  Controller,
  Delete,
  Get,
  NotFoundException,
  Param,
  Put,
  Results,
  Session,
  type MeghSession,
} from '@meghjs/core';
import { PERMISSIONS, ROLES, ROLE_NAMES } from '../auth/permissions';
import { RoleDto } from '../dtos/auth.dto';
import { toPublic, UserService, type User } from '../services/user.service';

/** User management. Seeing the list needs users.view; changing it, users.manage. */
@Authorized({ permissions: ['users.view'] })
@Controller('/users')
export class UsersController {
  constructor(private readonly users: UserService) {}

  @Get()
  async index() {
    return Results.Inertia('Users/Index', {
      users: (await this.users.all()).map(toPublic),
      roles: ROLE_NAMES.map((key) => ({
        key,
        name: ROLES[key].name,
        description: ROLES[key].description,
        permissions: ROLES[key].permissions,
      })),
      permissions: Object.entries(PERMISSIONS).map(([name, label]) => ({ name, label })),
    });
  }

  @Authorized({ permissions: ['users.manage'] })
  @Put('/:id/role')
  async setRole(
    @Param('id') id: number,
    @Body() body: RoleDto,
    @AuthUser() me: User,
    @Session() session: MeghSession,
  ) {
    const user = await this.find(id);
    if (user.id === me.id) {
      session.flash('error', "You can't change your own role. Ask another admin.");
    } else if (user.role === 'admin' && body.role !== 'admin' && (await this.users.countRole('admin')) === 1) {
      session.flash('error', 'Keep at least one admin.');
    } else {
      await this.users.setRole(user.id, body.role);
      session.flash('success', `${user.name} is now ${ROLES[body.role].name.toLowerCase()}.`);
    }
    return Results.Redirect('/users');
  }

  @Authorized({ permissions: ['users.manage'] })
  @Delete('/:id')
  async destroy(@Param('id') id: number, @AuthUser() me: User, @Session() session: MeghSession) {
    const user = await this.find(id);
    if (user.id === me.id) {
      session.flash('error', 'Delete your own account from Settings.');
    } else {
      await this.users.remove(user.id);
      session.flash('success', `Removed ${user.name}.`);
    }
    return Results.Redirect('/users');
  }

  private async find(id: number) {
    const user = await this.users.find(Number(id));
    if (!user) throw new NotFoundException('No such user.');
    return user;
  }
}
