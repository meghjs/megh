import { IsEmail, IsIn, IsString, MaxLength, MinLength } from '@meghjs/core';
import { ROLE_NAMES, type Role } from '../auth/permissions';

const PASSWORD_MIN = 8;

export class LoginDto {
  @IsEmail({}, { message: 'Enter a valid email address.' })
  email: string;

  @IsString()
  @MinLength(1, { message: 'Enter your password.' })
  password: string;
}

export class RegisterDto {
  @IsString()
  @MinLength(2, { message: 'Name must be at least 2 characters.' })
  @MaxLength(80)
  name: string;

  @IsEmail({}, { message: 'Enter a valid email address.' })
  email: string;

  @IsString()
  @MinLength(PASSWORD_MIN, { message: `Use at least ${PASSWORD_MIN} characters.` })
  password: string;

  @IsString()
  password_confirmation: string;
}

export class ForgotPasswordDto {
  @IsEmail({}, { message: 'Enter a valid email address.' })
  email: string;
}

export class ResetPasswordDto {
  @IsString()
  token: string;

  @IsEmail({}, { message: 'Enter a valid email address.' })
  email: string;

  @IsString()
  @MinLength(PASSWORD_MIN, { message: `Use at least ${PASSWORD_MIN} characters.` })
  password: string;

  @IsString()
  password_confirmation: string;
}

export class ProfileDto {
  @IsString()
  @MinLength(2, { message: 'Name must be at least 2 characters.' })
  @MaxLength(80)
  name: string;

  @IsEmail({}, { message: 'Enter a valid email address.' })
  email: string;
}

export class PasswordDto {
  @IsString()
  @MinLength(1, { message: 'Enter your current password.' })
  current_password: string;

  @IsString()
  @MinLength(PASSWORD_MIN, { message: `Use at least ${PASSWORD_MIN} characters.` })
  password: string;

  @IsString()
  password_confirmation: string;
}

export class ConfirmPasswordDto {
  @IsString()
  @MinLength(1, { message: 'Enter your password.' })
  password: string;
}

export class RoleDto {
  @IsIn(ROLE_NAMES, { message: 'Pick one of the roles.' })
  role: Role;
}
