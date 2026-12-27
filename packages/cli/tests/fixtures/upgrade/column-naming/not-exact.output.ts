import { Megh } from "@meghjs/core";
// TODO(megh-upgrade): Use ColumnNaming instead of NamingStrategy. The value "preserve" is now "same". See https://meghjs.github.io/getting-started/upgrading-0.11#column-names
import { setNamingStrategy, type NamingStrategy } from "@meghjs/orm";

const naming = process.env.NAMING as NamingStrategy;
// TODO(megh-upgrade): Use setColumnNaming() instead of setNamingStrategy(). The value "preserve" is now "same". See https://meghjs.github.io/getting-started/upgrading-0.11#column-names
setNamingStrategy(naming);

const app = Megh.createApplication();
// TODO(megh-upgrade): Rename `naming` to `columnNaming`. The value "preserve" is now "same". See https://meghjs.github.io/getting-started/upgrading-0.11#column-names
app.useMeghORM({ url: "sqlite:a.db", naming });
