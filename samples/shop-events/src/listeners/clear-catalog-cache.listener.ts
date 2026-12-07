import { Listener, MeghEventListener } from "@meghjs/core";
import { StockChangedEvent } from "../events/stock-changed.event";
import { ActivityService } from "../services/activity.service";
import { CatalogService } from "../services/catalog.service";

/**
 * broadcast: true: every replica handles each event, in a group of its own,
 * because each one has its own in-memory catalog to drop.
 */
@Listener(StockChangedEvent, { broadcast: true })
export class ClearCatalogCacheListener extends MeghEventListener<StockChangedEvent> {
  constructor(
    private readonly catalog: CatalogService,
    private readonly activity: ActivityService,
  ) {
    super();
  }

  async handler(event: StockChangedEvent) {
    const had = this.catalog.clear();
    await this.activity.record(
      "broadcast",
      "ClearCatalogCacheListener",
      `Product ${event.payload.productId} now has ${event.payload.stock} in stock: ${had ? "dropped the cached catalog" : "nothing cached"}`,
    );
  }
}
