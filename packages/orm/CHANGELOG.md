# Change Log

All notable changes to this project will be documented in this file.
See [Conventional Commits](https://conventionalcommits.org) for commit guidelines.

# [0.11.0-next.3](https://github.com/meghjs/megh/compare/v0.11.0-next.2...v0.11.0-next.3) (2026-12-28)

Adds the changes from 0.10.4 and 0.10.5.

### Bug Fixes

* **orm:** add find() and findOrFail() to queries ([829e850](https://github.com/meghjs/megh/commit/829e850c4999c4cc174682881c3288e45102689e))

### Features

* **orm:** warn in development about a query repeated in one request ([5dddbbe](https://github.com/meghjs/megh/commit/5dddbbea6fe642910eceaae25323a1a2e5df8e3f)), closes [#274](https://github.com/meghjs/megh/issues/274)

# [0.11.0-next.2](https://github.com/meghjs/megh/compare/v0.11.0-next.1...v0.11.0-next.2) (2026-12-27)

* feat(orm)!: columnNaming, with snake_case columns by default ([eba7553](https://github.com/meghjs/megh/commit/eba755310c944116a7020f6854b8bc593577abfb)), closes [#279](https://github.com/meghjs/megh/issues/279)

### BREAKING CHANGES

* camelCase properties of decorated models without a `name`
  map to snake_case columns unless `columnNaming` is "same".



# [0.11.0-next.1](https://github.com/meghjs/megh/compare/v0.11.0-next.0...v0.11.0-next.1) (2026-12-27)

### Features

* **core:** filter responses with `@Returns(Dto)` ([3482a28](https://github.com/meghjs/megh/commit/3482a2847312fa673448837cc1773d6487245a00)), closes [#293](https://github.com/meghjs/megh/issues/293)


# [0.11.0-next.0](https://github.com/meghjs/megh/compare/v0.10.3...v0.11.0-next.0) (2026-12-27)

**Note:** Version bump only for package @meghjs/orm

## [0.10.5](https://github.com/meghjs/megh/compare/v0.10.4...v0.10.5) (2026-12-27)

### Features

* **orm:** warn in development about a query repeated in one request ([5dddbbe](https://github.com/meghjs/megh/commit/5dddbbea6fe642910eceaae25323a1a2e5df8e3f)), closes [#274](https://github.com/meghjs/megh/issues/274)



## [0.10.4](https://github.com/meghjs/megh/compare/v0.10.3...v0.10.4) (2026-12-27)

### Bug Fixes

* **orm:** add find() and findOrFail() to queries ([829e850](https://github.com/meghjs/megh/commit/829e850c4999c4cc174682881c3288e45102689e))



## [0.10.3](https://github.com/meghjs/megh/compare/v0.10.2...v0.10.3) (2026-12-26)

**Note:** Version bump only for package @meghjs/orm





## [0.10.2](https://github.com/meghjs/megh/compare/v0.10.1...v0.10.2) (2026-12-22)

### Features

* **orm:** add whereContains, whereStartsWith and sortBy for user input ([73752c9](https://github.com/meghjs/megh/commit/73752c9aa03b15fe23bbcf53becd8bf2876d225d)), closes [#273](https://github.com/meghjs/megh/issues/273)


## [0.10.1](https://github.com/meghjs/megh/compare/v0.10.0...v0.10.1) (2026-12-18)

### Bug Fixes

* **core:** cap page size and clamp page in paginate() ([03e41a4](https://github.com/meghjs/megh/commit/03e41a4515c129696b8be687e03442e897d8bf16))
* **orm:** add fillable/guarded so fill() and create() can't set any column ([582ee81](https://github.com/meghjs/megh/commit/582ee817bd573e6b07c1f5088d3ac3e38569e179))


# [0.10.0](https://github.com/meghjs/megh/compare/v0.10.0-next.3...v0.10.0) (2026-12-14)

**Note:** Version bump only for package @meghjs/orm






# [0.10.0-next.3](https://github.com/meghjs/megh/compare/v0.10.0-next.2...v0.10.0-next.3) (2026-12-12)

**Note:** Version bump only for package @meghjs/orm





# [0.10.0-next.2](https://github.com/meghjs/megh/compare/v0.10.0-next.1...v0.10.0-next.2) (2026-12-12)

* feat(orm)!: move Megh ORM into its own package, @meghjs/orm ([2e9d7a7](https://github.com/meghjs/megh/commit/2e9d7a79ab79e28e6c16911e289111910a8fddfb))

### BREAKING CHANGES

* ORM APIs (Model, the column decorators, DB, Schema,
  migrations, seeders, factories, useMeghORM) are no longer exported from
  @meghjs/core. Install @meghjs/orm and import them from there; megh upgrade
  does both.
