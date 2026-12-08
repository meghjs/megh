import type { MeghApplication } from "@meghjs/core";
import { instanceName } from "./instance";

/** Values and helpers every view can use. */
export function shareViewHelpers(app: MeghApplication) {
  const views = app.getViews();
  views.share("instance", instanceName);
  views.share("money", (cents: number) => `$${(cents / 100).toFixed(2)}`);
  views.share("time", (value: Date | string | null) =>
    value ? new Date(value).toLocaleTimeString("en-GB", { hour12: false }) : "-",
  );
  views.share("statusBadge", (status: string) =>
    ({ placed: "badge", reserved: "badge badge-warning", confirmed: "badge badge-success", rejected: "badge badge-accent" })[status] ??
    "badge",
  );
  views.share("kindBadge", (kind: string) =>
    ({ listener: "badge badge-brand", broadcast: "badge badge-solid", worker: "badge badge-success", queue: "badge badge-warning" })[kind] ??
    "badge",
  );
}
