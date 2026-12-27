import { Model, setColumnNaming } from "@meghjs/orm";

setColumnNaming("same");
export const connect = (db: any) => Model.useConnection(db);
export const other = { naming: "preserve" };
