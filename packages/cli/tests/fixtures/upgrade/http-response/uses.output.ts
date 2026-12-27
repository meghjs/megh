import { HttpResponse } from "@meghjs/core";

export function show(user: object) {
  // TODO(megh-upgrade): HttpResponse is deprecated: use Results, with @Returns(Dto) to choose the fields. The body loses its message field. See https://meghjs.github.io/getting-started/upgrading-0.11#httpresponse-is-deprecated
  return HttpResponse.Ok(user);
}
