import { AppService } from "@meghjs/core";
import { instanceName } from "../instance";
import { Activity, type ActivityKind } from "../models/activity.model";

/** The feed the dashboard shows: who did what, on which process. */
@AppService
export class ActivityService {
  record(kind: ActivityKind, handler: string, message: string) {
    return Activity.create({ kind, handler, instance: instanceName, message, created_at: new Date() });
  }

  recent(limit = 25) {
    return Activity.query().orderBy("id", "desc").limit(limit).get();
  }

  /** Per process: how many of each kind it handled, and when it was last seen. */
  async instances() {
    const rows = await Activity.query().orderBy("id", "desc").limit(500).get();
    const byName = new Map<string, { name: string; counts: Record<string, number>; lastSeen: Date }>();
    for (const row of rows) {
      let entry = byName.get(row.instance);
      if (!entry) byName.set(row.instance, (entry = { name: row.instance, counts: {}, lastSeen: new Date(row.created_at) }));
      entry.counts[row.kind] = (entry.counts[row.kind] ?? 0) + 1;
    }
    return [...byName.values()].sort((a, b) => a.name.localeCompare(b.name));
  }
}
