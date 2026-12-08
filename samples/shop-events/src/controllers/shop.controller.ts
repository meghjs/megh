import { Body, Controller, Get, Post, Query, Results } from "@meghjs/core";
import { ReportQueue } from "../queues/report.queue";
import { ActivityService } from "../services/activity.service";
import { CatalogService } from "../services/catalog.service";
import { OrderError, OrderService } from "../services/order.service";
import { instanceName } from "../instance";

@Controller("/")
export class ShopController {
  constructor(
    private readonly orders: OrderService,
    private readonly catalog: CatalogService,
    private readonly activity: ActivityService,
    private readonly reports: ReportQueue,
  ) {}

  @Get("/")
  async index(@Query() query: { placed?: string; report?: string; error?: string }) {
    const { placed, report, error } = query;
    const live = await this.live();
    const notice = placed
      ? `Order #${placed} placed on ${instanceName}. Watch the feed: a replica reserves the stock, every replica drops its catalog, and the worker sends the confirmation.`
      : report
        ? `The ${report} report is queued. The worker process picks it up.`
        : null;
    return Results.View("dashboard", { ...live, notice, error: error ?? null });
  }

  /** The part of the page that changes, polled by public/js/app.js. */
  @Get("/live")
  async refresh() {
    return Results.View("partials.live", await this.live());
  }

  @Post("/orders")
  async place(@Body() body: { product_id?: string; quantity?: string }) {
    try {
      const order = await this.orders.place(Number(body.product_id), Number(body.quantity ?? 1));
      return Results.Redirect(`/?placed=${order.id}`);
    } catch (err) {
      if (err instanceof OrderError) return Results.Redirect(`/?error=${encodeURIComponent(err.message)}`);
      throw err;
    }
  }

  @Post("/reports")
  async queueReport(@Body() body: { kind?: string }) {
    const kind = body.kind === "sales" ? "sales" : "inventory";
    await this.reports.add(kind, { requestedOn: instanceName });
    return Results.Redirect(`/?report=${kind}`);
  }

  private async live() {
    const [products, orders, stats, activity, instances] = await Promise.all([
      this.catalog.products(),
      this.orders.recent(),
      this.orders.stats(),
      this.activity.recent(),
      this.activity.instances(),
    ]);
    return { products, orders, stats, activity, instances, catalog: this.catalog.info() };
  }
}
