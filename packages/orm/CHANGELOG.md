# Change Log

All notable changes to this project will be documented in this file.
See [Conventional Commits](https://conventionalcommits.org) for commit guidelines.

# [0.10.0-next.3](https://github.com/meghjs/megh/compare/v0.10.0-next.2...v0.10.0-next.3) (2026-12-12)

**Note:** Version bump only for package @meghjs/orm





# [0.10.0-next.2](https://github.com/meghjs/megh/compare/v0.10.0-next.1...v0.10.0-next.2) (2026-12-12)

* feat(orm)!: move Megh ORM into its own package, @meghjs/orm ([2e9d7a7](https://github.com/meghjs/megh/commit/2e9d7a79ab79e28e6c16911e289111910a8fddfb))

### BREAKING CHANGES

* ORM APIs (Model, the column decorators, DB, Schema,
  migrations, seeders, factories, useMeghORM) are no longer exported from
  @meghjs/core. Install @meghjs/orm and import them from there; megh upgrade
  does both.
