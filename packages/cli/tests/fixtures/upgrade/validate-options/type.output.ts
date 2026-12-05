import { Validator, type ValidateOptions } from "@meghjs/core";

const options: ValidateOptions = { location: "body" };
export const validator = new Validator({ name: { type: "string" } }, options);
