import {
  AuthUser,
  Body,
  Controller,
  Delete,
  Get,
  Patch,
  Put,
  Results,
  Session,
  type MeghSession,
} from '@meghjs/core';
import { fieldError } from '../auth/field-error';
import { ConfirmPasswordDto, PasswordDto, ProfileDto } from '../dtos/auth.dto';
import { UserService, type User } from '../services/user.service';

/** The logged-in user's own account. Needs only a login. */
@Controller('/settings')
export class SettingsController {
  constructor(private readonly users: UserService) {}

  @Get()
  index() {
    return Results.Redirect('/settings/profile');
  }

  @Get('/profile')
  profile() {
    return Results.Inertia('Settings/Profile');
  }

  @Patch('/profile')
  async updateProfile(@Body() form: ProfileDto, @AuthUser() user: User, @Session() session: MeghSession) {
    const owner = await this.users.findByEmail(form.email);
    if (owner && owner.id !== user.id) fieldError('email', 'That email already has an account.');
    await this.users.updateProfile(user.id, form);
    session.flash('success', 'Profile saved.');
    return Results.Redirect('/settings/profile');
  }

  /** Needs the password, so an unlocked, unattended screen can't be used to delete the account. */
  @Delete('/profile')
  async deleteAccount(@Body() form: ConfirmPasswordDto, @AuthUser() user: User, @Session() session: MeghSession) {
    if (!(await this.users.checkPassword(user, form.password))) fieldError('password', "That password isn't right.");
    if (user.role === 'admin' && (await this.users.countRole('admin')) === 1)
      fieldError('password', "You're the only admin. Make someone else an admin first.");
    await this.users.remove(user.id);
    session.destroy();
    return Results.Redirect('/', 303);
  }

  @Get('/password')
  password() {
    return Results.Inertia('Settings/Password');
  }

  @Put('/password')
  async updatePassword(@Body() form: PasswordDto, @AuthUser() user: User, @Session() session: MeghSession) {
    if (!(await this.users.checkPassword(user, form.current_password)))
      fieldError('current_password', "That password isn't right.");
    if (form.password !== form.password_confirmation)
      fieldError('password_confirmation', "The passwords don't match.");
    await this.users.updatePassword(user.id, form.password);
    session.flash('success', 'Password updated.');
    return Results.Redirect('/settings/password');
  }

  @Get('/appearance')
  appearance() {
    return Results.Inertia('Settings/Appearance');
  }
}
