import {
  AuthUser,
  Body,
  Controller,
  Get,
  LoggerService,
  Param,
  Post,
  Public,
  Query,
  MeghRequest,
  Results,
  Session,
  type HttpRequest,
  type MeghSession,
} from '@meghjs/core';
import { fieldError } from '../auth/field-error';
import { LoginThrottle } from '../auth/login-throttle';
import { ForgotPasswordDto, LoginDto, RegisterDto, ResetPasswordDto } from '../dtos/auth.dto';
import { DEMO_USERS, UserService, type User } from '../services/user.service';

const HOME = '/dashboard';

/** Log in, sign up, log out and password resets. All but logout are open to guests. */
@Controller('/')
export class AuthController {
  constructor(
    private readonly users: UserService,
    private readonly throttle: LoginThrottle,
    private readonly logger: LoggerService,
  ) {}

  @Public()
  @Get('/login')
  loginPage(@AuthUser() user?: User) {
    if (user) return Results.Redirect(HOME);
    return Results.Inertia('Auth/Login', {
      demoUsers: DEMO_USERS.map(({ email, role }) => ({ email, role })),
    });
  }

  @Public()
  @Post('/login')
  async login(@Body() form: LoginDto, @Session() session: MeghSession, @MeghRequest() req: HttpRequest) {
    const key = `${form.email.toLowerCase()}|${req.ip}`;
    const wait = this.throttle.lockedFor(key);
    if (wait) fieldError('email', `Too many login attempts. Try again in ${wait} seconds.`);

    const user = await this.users.attempt(form.email, form.password);
    if (!user) {
      this.throttle.fail(key);
      fieldError('email', "Those credentials don't match an account.");
    }
    this.throttle.clear(key);
    // A new session id on login, so one planted before it is useless.
    session.regenerate().set('userId', user.id);
    this.logger.info('User logged in', { userId: user.id });
    return Results.Redirect(session.intended(HOME), 303);
  }

  @Public()
  @Get('/register')
  registerPage(@AuthUser() user?: User) {
    if (user) return Results.Redirect(HOME);
    return Results.Inertia('Auth/Register');
  }

  @Public()
  @Post('/register')
  async register(@Body() form: RegisterDto, @Session() session: MeghSession) {
    if (form.password !== form.password_confirmation)
      fieldError('password_confirmation', "The passwords don't match.");
    if (await this.users.findByEmail(form.email)) fieldError('email', 'That email already has an account.');

    const user = await this.users.create(form);
    session.regenerate().set('userId', user.id);
    session.flash('success', `Welcome, ${user.name}! Your account is ready.`);
    return Results.Redirect(HOME, 303);
  }

  /** Not @Public: like every other route, it needs a login (the app's default). */
  @Post('/logout')
  logout(@Session() session: MeghSession) {
    session.destroy();
    return Results.Redirect('/', 303);
  }

  @Public()
  @Get('/forgot-password')
  forgotPage() {
    return Results.Inertia('Auth/ForgotPassword');
  }

  @Public()
  @Post('/forgot-password')
  async forgot(@Body() form: ForgotPasswordDto, @Session() session: MeghSession, @MeghRequest() req: HttpRequest) {
    const token = await this.users.createResetToken(form.email);
    if (token) {
      const link = `${req.protocol}://${req.host}/reset-password/${token}?email=${encodeURIComponent(form.email)}`;
      // The sample sends no mail: the link goes to the log instead. With
      // app.useMail() you would mail it to the user.
      this.logger.info('Password reset link', { email: form.email, link });
      if (process.env.NODE_ENV !== 'production') session.flash('resetLink', link);
    }
    // The same answer either way, so the form doesn't reveal who has an account.
    session.flash('status', 'If that email has an account, a reset link is on its way.');
    return Results.Redirect('/forgot-password', 303);
  }

  @Public()
  @Get('/reset-password/:token')
  resetPage(@Param('token') token: string, @Query('email', { required: false }) email?: string) {
    return Results.Inertia('Auth/ResetPassword', { token, email: email ?? '' });
  }

  @Public()
  @Post('/reset-password')
  async reset(@Body() form: ResetPasswordDto, @Session() session: MeghSession) {
    if (form.password !== form.password_confirmation)
      fieldError('password_confirmation', "The passwords don't match.");
    const ok = await this.users.resetPassword(form.email, form.token, form.password);
    if (!ok) fieldError('email', 'This reset link is invalid or has expired.');
    session.flash('status', 'Your password has been reset. Log in with the new one.');
    return Results.Redirect('/login', 303);
  }
}
