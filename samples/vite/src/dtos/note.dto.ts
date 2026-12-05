import { IsString, MaxLength, MinLength } from '@meghjs/core';

export class CreateNoteDto {
  @IsString()
  @MinLength(2, { message: 'A note needs at least 2 characters.' })
  @MaxLength(140, { message: 'Keep it under 140 characters.' })
  text: string;
}
