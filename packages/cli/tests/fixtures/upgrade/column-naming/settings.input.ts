import { Megh, MeghConfig } from '@meghjs/core';
import { type DatabaseOptions } from '@meghjs/orm';

const shared: DatabaseOptions = {
  // From .env in production.
  url: process.env.DATABASE_URL,
};
const local = { url: 'sqlite:dev.db' };

export class DatabaseConfig extends MeghConfig<DatabaseOptions> {
  config(): DatabaseOptions {
    if (process.env.CI) {
      return { dialect: 'sqlite', database: ':memory:' };
    }
    return {
      url: 'sqlite:app.db',
    };
  }
}

const app = Megh.createApplication();
app.useMeghORM();
app.useMeghORM({});
app.useMeghORM({ url: 'sqlite:a.db', ...shared });
app.useMeghORM(shared);
app.useMeghORM(local);
app.useMeghORM(DatabaseConfig);
app.useMeghORM({ url: 'sqlite:b.db', naming: 'snake_case' });
app.useMeghORM({ url: 'sqlite:c.db', naming: 'preserve' });
app.useMeghORM({ columnNaming: 'snake_case' });
