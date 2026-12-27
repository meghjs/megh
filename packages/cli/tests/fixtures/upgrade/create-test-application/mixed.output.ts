import { Get, Megh, MeghTest } from "@meghjs/core";

const users = Megh.createFeature("users");
const t = MeghTest.createTestApplication({ features: [users] });
