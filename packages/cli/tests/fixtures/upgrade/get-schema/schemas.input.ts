import { GetSchema, OpenApiSchema } from "@meghjs/core";

@OpenApiSchema()
class UserDto {}

export const schemas = GetSchema([UserDto]);
