import { Model, setNamingStrategy } from "@meghjs/orm";

setNamingStrategy("preserve");
export const connect = (db: any) => Model.useConnection(db);
export const other = { naming: "preserve" };
