import { Megh } from "@meghjs/core";
import path from "path";
import { ShopController } from "./controllers/shop.controller";
import { ReportQueue } from "./queues/report.queue";
import { StockSnapshotTask } from "./tasks/stock-snapshot.task";
import { shareViewHelpers } from "./view-helpers";
import { EmailWorker } from "./workers/email.worker";
// @Listener classes register when their file is imported, and start with the app.
import "./listeners/reserve-stock.listener";
import "./listeners/clear-catalog-cache.listener";

const app = Megh.createApplication();

// SQLite locally, Postgres in docker-compose.yml (DATABASE_URL).
app.useMeghORM();

// Carries @DistributedEvent events between processes: memory by default,
// Redis in docker-compose.yml (MEGH_MESSAGING_TRANSPORT, MEGH_MESSAGING_URL).
app.useMessaging();

// views/**/*.megh.html, styled with the Megh UI kit in public/css.
app.useViews({ root: path.join(process.cwd(), "views") });
shareViewHelpers(app);
app.useStaticFiles({ root: path.join(process.cwd(), "public"), prefix: "/static/" });

// Parses the dashboard's form posts for @Body().
app.useMethodOverride();

// Once per tick across replicas (a lock in Redis), see the task.
app.useScheduler([StockSnapshotTask]);

app.useControllers([ShopController]);

// Metrics, traces and logs for `megh monit`. In production it needs a token
// (MEGH_MONITOR_TOKEN, set in docker-compose.yml); locally it answers only
// from this machine.
app.useMonitor();

// The queue workers start with the app, after its onInit hooks. In Docker,
// the web replicas set RUN_WORKERS=false and the worker service runs them
// with `megh worker:run`, which boots this same app without HTTP.
if (process.env.RUN_WORKERS !== "false") {
  app.useWorkers([EmailWorker, ReportQueue]);
}

export default app;
