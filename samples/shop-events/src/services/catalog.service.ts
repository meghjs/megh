import { AppService } from "@meghjs/core";
import { Product } from "../models/product.model";

const loadProducts = () => Product.query().orderBy("id").get();

/**
 * The product list, cached in this process's memory. Each replica has its own
 * copy, so when stock changes every replica must drop it: that's what the
 * broadcast listener ClearCatalogCacheListener does.
 */
@AppService
export class CatalogService {
  private cache?: { products: Awaited<ReturnType<typeof loadProducts>>; loadedAt: Date };
  private hits = 0;

  async products() {
    if (this.cache) {
      this.hits++;
      return this.cache.products;
    }
    this.cache = { products: await loadProducts(), loadedAt: new Date() };
    this.hits = 0;
    return this.cache.products;
  }

  clear() {
    const had = this.cache !== undefined;
    this.cache = undefined;
    return had;
  }

  /** For the dashboard: when this replica last loaded the list, and how often it served it from memory since. */
  info() {
    return { loadedAt: this.cache?.loadedAt ?? null, hits: this.hits };
  }
}
