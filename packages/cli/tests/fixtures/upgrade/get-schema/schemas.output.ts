import { generateSwaggerSchema, OpenApiSchema } from "@meghjs/core";

@OpenApiSchema()
class UserDto {}

export const schemas = generateSwaggerSchema([UserDto]);
