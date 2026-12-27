import { Megh } from "@meghjs/core";
import { setNamingStrategy, type NamingStrategy } from "@meghjs/orm";

const naming = process.env.NAMING as NamingStrategy;
setNamingStrategy(naming);

const app = Megh.createApplication();
app.useMeghORM({ url: "sqlite:a.db", naming });
