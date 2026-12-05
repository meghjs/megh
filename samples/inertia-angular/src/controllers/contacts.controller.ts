import {
  Authorized,
  AuthUser,
  Body,
  Controller,
  Delete,
  Get,
  LoggerService,
  NotFoundException,
  Param,
  Post,
  Put,
  Query,
  Results,
  Session,
  type MeghSession,
} from '@meghjs/core';
import { CreateContactDto } from '../dtos/contact.dto';
import { ContactService } from '../services/contact.service';
import type { User } from '../services/user.service';

/** Every route needs a login (the app's default) and the permission it names. */
@Controller('/contacts')
export class ContactsController {
  constructor(
    private readonly contacts: ContactService,
    private readonly logger: LoggerService,
  ) {}

  @Authorized({ permissions: ['contacts.view'] })
  @Get()
  index(@Query('q', { required: false }) q?: string) {
    const contacts = this.contacts.search(q ?? '');
    this.logger.info('Fetched contacts', { count: contacts.length, q });
    return Results.Inertia('Contacts/Index', {
      contacts,
      filters: { q: q ?? '' },
      // Lazy: called only when sent, and skipped by partial reloads that
      // ask for other props.
      stats: () => this.contacts.stats(),
    });
  }

  @Authorized({ permissions: ['contacts.create'] })
  @Get('/create')
  create() {
    return Results.Inertia('Contacts/Form', { contact: null });
  }

  /**
   * An invalid body throws a validation error. For Inertia requests Megh
   * flashes it to the session and redirects back, so the form page gets it
   * as `errors`.
   */
  @Authorized({ permissions: ['contacts.create'] })
  @Post()
  store(@Body() body: CreateContactDto, @Session() session: MeghSession, @AuthUser() user: User) {
    const contact = this.contacts.create(body, user.name);
    session.flash('success', `Added ${contact.name}.`);
    return Results.Redirect('/contacts', 303);
  }

  @Authorized({ permissions: ['contacts.update'] })
  @Get('/:id/edit')
  edit(@Param('id') id: number) {
    return Results.Inertia('Contacts/Form', { contact: this.find(id) });
  }

  @Authorized({ permissions: ['contacts.update'] })
  @Put('/:id')
  update(@Param('id') id: number, @Body() body: CreateContactDto, @Session() session: MeghSession) {
    const contact = this.contacts.update(this.find(id).id, body);
    session.flash('success', `Saved ${contact!.name}.`);
    return Results.Redirect('/contacts');
  }

  /** A plain 302: Megh turns it into 303 for Inertia DELETE visits. */
  @Authorized({ permissions: ['contacts.delete'] })
  @Delete('/:id')
  destroy(@Param('id') id: number, @Session() session: MeghSession) {
    const contact = this.find(id);
    this.contacts.remove(contact.id);
    session.flash('success', `Deleted ${contact.name}.`);
    return Results.Redirect('/contacts');
  }

  private find(id: number) {
    const contact = this.contacts.find(Number(id));
    if (!contact) throw new NotFoundException('No such contact.');
    return contact;
  }
}
