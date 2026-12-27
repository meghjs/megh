import { Get, Megh } from "@meghjs/core";

const users = Megh.createFeature("users");
const t = Megh.createTestApplication({ features: [users] });
