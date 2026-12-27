import { Megh } from "@meghjs/core";

const app = Megh.createApplication();
app.useMeghORM({ dialect: "sqlite" });
