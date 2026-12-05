import { ValidationErrorException } from '@meghjs/core';

/**
 * A validation error on one field, for checks a DTO can't make (wrong
 * password, email taken). On an Inertia visit Megh flashes it and sends the
 * user back, so the form shows it under the field like any other error.
 */
export function fieldError(field: string, message: string): never {
  throw new ValidationErrorException(message, [{ path: field, message }]);
}
