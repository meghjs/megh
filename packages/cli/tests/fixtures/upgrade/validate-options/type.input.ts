import { Validator, type ValidateOptons } from "@meghjs/core";

const options: ValidateOptons = { location: "body" };
export const validator = new Validator({ name: { type: "string" } }, options);
