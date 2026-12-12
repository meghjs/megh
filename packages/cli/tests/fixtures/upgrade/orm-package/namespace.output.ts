import * as megh from "@meghjs/core";

export const app = megh.Megh.createApplication();
// TODO(megh-upgrade): Model is in @meghjs/orm now: import it from there. See https://meghjs.github.io/getting-started/upgrading-0.10#the-orm-is-its-own-package
export class Note extends megh.Model {}
