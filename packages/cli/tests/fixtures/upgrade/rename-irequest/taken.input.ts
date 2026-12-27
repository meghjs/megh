import type { IRequest } from "@meghjs/core";

type HttpRequest = { url: string };

export const url = (req: IRequest | HttpRequest) => req.url;
