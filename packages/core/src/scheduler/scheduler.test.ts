import "reflect-metadata";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MeghScheduler } from "./scheduler";
import { Cron, Interval, ScheduledTask, Timeout } from "./schedule-decorator";
import {
  CRON_META_KEY,
  INTERVAL_META_KEY,
  collectJobMeta,
  getRegisteredTasks,
  isScheduledTask,
  type IntervalJobMeta,
} from "./schedule-registry";
import { Injectable } from "../di";
import { MemoryLockStore, type LockStore } from "../messaging/database";

let scheduler: MeghScheduler;

/** A scheduler with its own in-memory lock store, running `tasks`. */
function start(tasks: any[], store: LockStore = new MemoryLockStore()) {
  scheduler = new MeghScheduler();
  scheduler.setLockStore(store);
  scheduler.addTaskClasses(tasks);
  scheduler.start();
  return scheduler;
}

beforeEach(() => {
  vi.useFakeTimers({ now: new Date("2026-01-01T00:00:00.500Z") });
});

afterEach(async () => {
  await scheduler?.stopAll();
  vi.useRealTimers();
});

describe("@ScheduledTask and the job decorators", () => {
  it("marks and registers the task class", () => {
    @ScheduledTask()
    class Marked {}
    class Plain {}

    expect(isScheduledTask(Marked)).toBe(true);
    expect(isScheduledTask(Plain)).toBe(false);
    expect(getRegisteredTasks()).toContain(Marked);
    expect(getRegisteredTasks()).not.toContain(Plain);
  });

  it("records one entry per decorated method", () => {
    class Jobs {
      @Interval(1000, { name: "a" })
      a() {}

      @Interval(2000)
      b() {}

      @Cron("0 * * * *", { timezone: "UTC" })
      c() {}
    }

    expect(collectJobMeta<IntervalJobMeta>(INTERVAL_META_KEY, Jobs)).toEqual([
      { type: "interval", ms: 1000, methodName: "a", options: { name: "a" } },
      { type: "interval", ms: 2000, methodName: "b", options: undefined },
    ]);
    expect(collectJobMeta(CRON_META_KEY, Jobs)).toEqual([
      {
        type: "cron",
        expression: "0 * * * *",
        methodName: "c",
        options: { timezone: "UTC" },
      },
    ]);
  });

  it("merges jobs up the inheritance chain without touching the parent", () => {
    class Base {
      @Interval(1000)
      sync() {}

      @Interval(5000)
      report() {}
    }
    class Child extends Base {
      @Interval(250)
      override sync() {}

      @Interval(3000)
      extra() {}
    }

    const of = (cls: Function) =>
      collectJobMeta<IntervalJobMeta>(INTERVAL_META_KEY, cls).map(
        (j) => `${j.methodName}:${j.ms}`,
      );
    expect(of(Child).sort()).toEqual(["extra:3000", "report:5000", "sync:250"]);
    expect(of(Base).sort()).toEqual(["report:5000", "sync:1000"]);
  });
});

describe("MeghScheduler", () => {
  it("runs an @Interval job every period until stopped", async () => {
    let runs = 0;
    @ScheduledTask()
    class Poll {
      @Interval(1000)
      tick() {
        runs++;
      }
    }

    start([Poll]);
    await vi.advanceTimersByTimeAsync(3000);
    expect(runs).toBe(3);

    await scheduler.stopAll();
    await vi.advanceTimersByTimeAsync(5000);
    expect(runs).toBe(3);
  });

  it("runs a @Timeout job once, after its delay", async () => {
    let runs = 0;
    @ScheduledTask()
    class Warmup {
      @Timeout(2000)
      warm() {
        runs++;
      }
    }

    start([Warmup]);
    await vi.advanceTimersByTimeAsync(1999);
    expect(runs).toBe(0);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(runs).toBe(1);
  });

  it("cancels a pending @Timeout job on stopAll()", async () => {
    let runs = 0;
    @ScheduledTask()
    class Later {
      @Timeout(1000)
      later() {
        runs++;
      }
    }

    start([Later]);
    await scheduler.stopAll();
    await vi.advanceTimersByTimeAsync(5000);
    expect(runs).toBe(0);
  });

  it("runs a @Cron job on its schedule, and stops it", async () => {
    let runs = 0;
    @ScheduledTask()
    class EveryMinute {
      @Cron("* * * * *")
      tick() {
        runs++;
      }
    }

    start([EveryMinute]);
    await vi.advanceTimersByTimeAsync(3 * 60_000);
    expect(runs).toBe(3);

    await scheduler.stopAll();
    await vi.advanceTimersByTimeAsync(3 * 60_000);
    expect(runs).toBe(3);
  });

  it("fires runOnInit at startup as well as on the schedule", async () => {
    let runs = 0;
    @ScheduledTask()
    class Daily {
      @Cron("0 0 * * *", { runOnInit: true })
      run() {
        runs++;
      }
    }

    start([Daily]);
    await vi.advanceTimersByTimeAsync(0);
    expect(runs).toBe(1);
  });

  it("rejects an invalid cron expression at startup", () => {
    @ScheduledTask()
    class Broken {
      @Cron("not a cron")
      run() {}
    }

    expect(() => start([Broken])).toThrow(
      "Invalid cron expression \"not a cron\" on Broken#run",
    );
  });

  it("skips disabled jobs of every kind", async () => {
    const runs: string[] = [];
    @ScheduledTask()
    class Flagged {
      @Cron("* * * * *", { disabled: true, runOnInit: true })
      cron() {
        runs.push("cron");
      }

      @Interval(1000, { disabled: true })
      interval() {
        runs.push("interval");
      }

      @Timeout(1000, { disabled: true })
      timeout() {
        runs.push("timeout");
      }

      @Interval(1000)
      enabled() {
        runs.push("enabled");
      }
    }

    start([Flagged]);
    await vi.advanceTimersByTimeAsync(2 * 60_000);
    expect(new Set(runs)).toEqual(new Set(["enabled"]));
  });

  it("skips a class that is not a @ScheduledTask", async () => {
    let runs = 0;
    class NotATask {
      @Interval(1000)
      tick() {
        runs++;
      }
    }

    start([NotATask]);
    await vi.advanceTimersByTimeAsync(3000);
    expect(runs).toBe(0);
  });

  it("adds each task class once", async () => {
    let runs = 0;
    @ScheduledTask()
    class Once {
      @Interval(1000, { perInstance: true })
      tick() {
        runs++;
      }
    }

    scheduler = new MeghScheduler();
    scheduler.addTaskClasses([Once, Once]);
    scheduler.addTaskClasses([Once]);
    scheduler.start();
    await vi.advanceTimersByTimeAsync(2000);
    expect(runs).toBe(2);
  });

  it("builds the task through the container, with its dependencies", async () => {
    const sent: string[] = [];
    @Injectable()
    class Mailer {
      send(to: string) {
        sent.push(to);
      }
    }
    @ScheduledTask()
    class Digest {
      constructor(private readonly mailer: Mailer) {}

      @Interval(1000)
      run() {
        this.mailer.send("team@example.com");
      }
    }

    start([Digest]);
    await vi.advanceTimersByTimeAsync(1000);
    expect(sent).toEqual(["team@example.com"]);
  });

  it("runs inherited jobs on the subclass instance", async () => {
    const seen: string[] = [];
    class BaseTask {
      label = "base";

      @Interval(1000)
      tick() {
        seen.push(this.label);
      }
    }
    @ScheduledTask()
    class ChildTask extends BaseTask {
      override label = "child";
    }

    start([ChildTask]);
    await vi.advanceTimersByTimeAsync(1000);
    expect(seen).toEqual(["child"]);
  });

  it("keeps running after a job throws", async () => {
    let runs = 0;
    @ScheduledTask()
    class Flaky {
      @Interval(1000)
      async tick() {
        runs++;
        if (runs === 1) throw new Error("first run fails");
      }
    }

    start([Flaky]);
    await vi.advanceTimersByTimeAsync(3000);
    expect(runs).toBe(3);
  });

  it("skips a tick while the previous run is still in progress", async () => {
    let started = 0;
    let release!: () => void;
    @ScheduledTask()
    class Slow {
      @Interval(100, { perInstance: true })
      async tick() {
        started++;
        await new Promise<void>((r) => (release = r));
      }
    }

    start([Slow]);
    await vi.advanceTimersByTimeAsync(500);
    expect(started).toBe(1);

    release();
    await vi.advanceTimersByTimeAsync(100);
    expect(started).toBe(2);
    release();
  });

  it("skips the run when another replica holds the tick's lock", async () => {
    let runs = 0;
    @ScheduledTask()
    class Locked {
      @Interval(1000)
      tick() {
        runs++;
      }
    }
    const acquire = vi.fn(async () => false);
    const store: LockStore = { name: "taken", acquire };

    start([Locked], store);
    await vi.advanceTimersByTimeAsync(2000);
    expect(runs).toBe(0);
    expect(acquire).toHaveBeenCalledTimes(2);
  });

  it("identifies a job between replicas by its name", async () => {
    let runs = 0;
    // Two classes standing in for the same job deployed under different
    // class names: the shared `name` makes them one job.
    @ScheduledTask()
    class OldName {
      @Interval(1000, { name: "nightly-report" })
      run() {
        runs++;
      }
    }
    @ScheduledTask()
    class NewName {
      @Interval(1000, { name: "nightly-report" })
      run() {
        runs++;
      }
    }

    start([OldName, NewName]);
    await vi.advanceTimersByTimeAsync(3000);
    expect(runs).toBe(3); // not 6
  });
});
