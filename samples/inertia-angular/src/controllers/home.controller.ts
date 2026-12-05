import { Controller, Get, Public, Results } from '@meghjs/core';

/** The public landing page. */
@Public()
@Controller('/')
export class HomeController {
  @Get()
  home() {
    return Results.Inertia('Welcome', { framework: 'Megh + Angular', version: 'v0.9.0alpha' });
  }
}
