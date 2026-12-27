import { HttpResponse } from "@meghjs/core";

export function show(user: object) {
  return HttpResponse.Ok(user);
}
