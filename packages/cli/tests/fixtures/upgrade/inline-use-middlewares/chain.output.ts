import app from "./server";
import other from "other-library";
import { Audit, IpAllowlist } from "./middlewares";

app
  .mapGet("/reports", () => [])
  .authorized()
  .useMiddlewares(IpAllowlist, { beforeAuth: true })
  .useMiddlewares([Audit]);

other.useMiddleware(Audit);
