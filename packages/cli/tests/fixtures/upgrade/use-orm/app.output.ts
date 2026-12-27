import { Megh } from "@meghjs/core";

const app = Megh.createApplication();
app.useOrm({ dialect: "sqlite" });
