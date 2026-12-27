import { Megh, MeghConfig } from '@meghjs/core';
import { type DatabaseOptions } from '@meghjs/orm';

const shared: DatabaseOptions = {
  columnNaming: 'same',
  // From .env in production.
  url: process.env.DATABASE_URL,
};
const local = { columnNaming: 'same', url: 'sqlite:dev.db' };

export class DatabaseConfig extends MeghConfig<DatabaseOptions> {
  config(): DatabaseOptions {
    if (process.env.CI) {
      return { columnNaming: 'same', dialect: 'sqlite', database: ':memory:' };
    }
    return {
      columnNaming: 'same',
      url: 'sqlite:app.db',
    };
  }
}

const app = Megh.createApplication();
app.useMeghORM({ columnNaming: 'same' });
app.useMeghORM({ columnNaming: 'same' });
app.useMeghORM({ columnNaming: 'same', url: 'sqlite:a.db', ...shared });
app.useMeghORM(shared);
app.useMeghORM(local);
app.useMeghORM(DatabaseConfig);
app.useMeghORM({ url: 'sqlite:b.db', columnNaming: 'snake_case' });
app.useMeghORM({ url: 'sqlite:c.db', columnNaming: 'same' });
app.useMeghORM({ columnNaming: 'snake_case' });
