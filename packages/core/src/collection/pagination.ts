/**
 * @copyright 2024
 * @author Tareq Hossain
 * @email xtrinsic96@gmail.com
 * @url https://github.com/xtareq
 */

/**
 * One pagination shape shared by `Collection`, `MeghRepository`,
 * `@InjectRepository` repositories and `KnexDB`.
 */

/** A page request. `page` is 1-based. */
export interface PageRequest {
  /** 1-based page number. Defaults to 1. */
  page?: number;
  /** Items per page. Defaults to 10. */
  perPage?: number;
  /** @deprecated Use `perPage`. */
  limit?: number;
  /** @deprecated Offset-style request. Use `page` and `perPage`. */
  take?: number;
  /** @deprecated Offset-style request. Use `page` and `perPage`. */
  skip?: number;
}

export interface PaginationMeta {
  /** Total number of items across all pages. */
  total: number;
  /** Current 1-based page. */
  page: number;
  /** Items per page. */
  perPage: number;
  /** Last page number (at least 1). */
  lastPage: number;
  /** Next page number, or `null` on the last page. */
  next: number | null;
  /** Previous page number, or `null` on the first page. */
  prev: number | null;
}

export interface Paginated<T> {
  data: T[];
  meta: PaginationMeta;
}

/** Marks a page of a class for OpenAPI. See {@link Paginated}. */
export const PAGINATED_ITEM = Symbol.for("megh.openapi.paginated");

/**
 * A page of `item`s, `{ data: Item[], meta }`, as `paginate()` returns, for
 * `@Returns(Paginated(UserDto))` and `@ApiResponse(200, Paginated(User))`.
 */
export function Paginated(item: abstract new (...args: any[]) => any): {
  readonly [PAGINATED_ITEM]: abstract new (...args: any[]) => any;
} {
  return { [PAGINATED_ITEM]: item };
}

export const DEFAULT_PER_PAGE = 10;

/**
 * The most items a page may hold unless the app changes it with
 * {@link setPaginationLimits}. Page requests usually come straight from a
 * query string, so without a cap `?perPage=1000000` would load a whole table.
 */
export const DEFAULT_MAX_PER_PAGE = 100;

const limits = { perPage: DEFAULT_PER_PAGE, maxPerPage: DEFAULT_MAX_PER_PAGE };

/**
 * Change the page size used when a request gives none (default 10) and the
 * largest page size a request may ask for (default 100). Larger requests are
 * served `maxPerPage` items. Applies to every `paginate()`: collections,
 * Megh ORM queries and repositories.
 *
 * ```ts
 * setPaginationLimits({ maxPerPage: 500 });
 * ```
 */
export function setPaginationLimits(options: {
  perPage?: number;
  maxPerPage?: number;
}): void {
  const positive = (value: number | undefined, name: string) => {
    if (value === undefined) return undefined;
    if (!Number.isSafeInteger(value) || value < 1) {
      throw new RangeError(
        `setPaginationLimits: ${name} must be a positive integer, got ${value}.`,
      );
    }
    return value;
  };
  const maxPerPage =
    positive(options.maxPerPage, "maxPerPage") ?? limits.maxPerPage;
  const perPage = positive(options.perPage, "perPage") ?? limits.perPage;
  if (perPage > maxPerPage) {
    throw new RangeError(
      `setPaginationLimits: perPage (${perPage}) can't be more than maxPerPage (${maxPerPage}).`,
    );
  }
  limits.perPage = perPage;
  limits.maxPerPage = maxPerPage;
}

/** The current limits: see {@link setPaginationLimits}. */
export function paginationLimits(): { perPage: number; maxPerPage: number } {
  return { ...limits };
}

/** A whole number from user input, or `undefined` when it isn't a finite number. */
function wholeNumber(value: unknown): number | undefined {
  const n = Math.floor(Number(value));
  return Number.isFinite(n) ? n : undefined;
}

/**
 * Resolve a page request (new or legacy shape) into page, perPage and offset.
 *
 * Values usually come from a query string, so they are made safe here:
 * `perPage` is between 1 and the max page size (see
 * {@link setPaginationLimits}), and `page` is at least 1 and small enough that
 * the offset stays a safe integer. Anything that isn't a finite number falls
 * back to the default.
 */
export function normalizePageRequest(req: PageRequest = {}): {
  page: number;
  perPage: number;
  offset: number;
} {
  const rawPerPage = req.perPage ?? req.limit ?? req.take;
  const perPage = Math.min(
    limits.maxPerPage,
    Math.max(
      1,
      (rawPerPage == null ? undefined : wholeNumber(rawPerPage)) ||
        limits.perPage,
    ),
  );

  let page: number;
  if (req.page != null) {
    page = wholeNumber(req.page) || 1;
  } else if (req.skip != null) {
    page = Math.floor(Math.max(0, wholeNumber(req.skip) ?? 0) / perPage) + 1;
  } else {
    page = 1;
  }
  const lastSafePage = Math.floor(Number.MAX_SAFE_INTEGER / perPage);
  page = Math.min(Math.max(1, page), lastSafePage);

  return { page, perPage, offset: (page - 1) * perPage };
}

/** Build the `meta` block for a page of `total` items. */
export function buildPaginationMeta(
  total: number,
  page: number,
  perPage: number,
): PaginationMeta {
  const lastPage = Math.max(1, Math.ceil(total / perPage));
  return {
    total,
    page,
    perPage,
    lastPage,
    next: page < lastPage ? page + 1 : null,
    prev: page > 1 ? Math.min(page - 1, lastPage) : null,
  };
}

/** Wrap a page of data with its metadata. */
export function paginated<T>(
  data: T[],
  total: number,
  page: number,
  perPage: number,
): Paginated<T> {
  return { data, meta: buildPaginationMeta(total, page, perPage) };
}
