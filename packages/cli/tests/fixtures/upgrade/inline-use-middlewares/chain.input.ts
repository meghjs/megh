import app from "./server";
import other from "other-library";
import { Audit, IpAllowlist } from "./middlewares";

app
  .mapGet("/reports", () => [])
  .authorized()
  .useMiddleware(IpAllowlist, { beforeAuth: true })
  .useMiddleware([Audit]);

other.useMiddleware(Audit);
