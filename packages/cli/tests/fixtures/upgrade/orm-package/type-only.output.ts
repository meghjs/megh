import type { IRequest } from "@meghjs/core";
import { type Row, type Seeder } from "@meghjs/orm";
import { defineMigration } from '@meghjs/orm';

export type Ctx = { req: IRequest; row: Row<any>; seeder: Seeder };
export default defineMigration({ async up() {}, async down() {} });
