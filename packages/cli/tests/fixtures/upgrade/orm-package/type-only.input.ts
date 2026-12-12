import type { IRequest, Row, Seeder } from "@meghjs/core";
import { defineMigration } from '@meghjs/core';

export type Ctx = { req: IRequest; row: Row<any>; seeder: Seeder };
export default defineMigration({ async up() {}, async down() {} });
