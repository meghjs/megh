// TODO(megh-upgrade): Rename IRequest to Megh's HttpRequest by hand: this file already uses the name HttpRequest for something else. See https://meghjs.github.io/getting-started/upgrading-0.11#renamed-exports
import type { IRequest } from "@meghjs/core";

type HttpRequest = { url: string };

export const url = (req: IRequest | HttpRequest) => req.url;
