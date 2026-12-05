import { Body, Controller, Delete, Get, Param, Post, Results } from '@meghjs/core';
import { CreateNoteDto } from '../dtos/note.dto';
import { NoteService } from '../services/note.service';

/** The JSON API the browser code in frontend/app.ts calls with fetch(). */
@Controller('/api/notes')
export class NotesController {
  constructor(private readonly notes: NoteService) {}

  @Get()
  list() {
    return this.notes.all();
  }

  /** An invalid body is answered with 400 and the validation message. */
  @Post()
  create(@Body() body: CreateNoteDto) {
    return Results.Created(this.notes.add(body.text));
  }

  @Delete('/:id')
  remove(@Param('id') id: number) {
    return this.notes.remove(Number(id)) ? Results.NoContent() : Results.NotFound('No such note.');
  }
}
