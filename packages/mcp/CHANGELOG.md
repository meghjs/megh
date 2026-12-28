# Change Log

All notable changes to this project will be documented in this file.
See [Conventional Commits](https://conventionalcommits.org) for commit guidelines.

# [0.11.0-next.3](https://github.com/meghjs/megh/compare/v0.11.0-next.2...v0.11.0-next.3) (2026-12-28)

Adds the changes from 0.10.4 and 0.10.5.

### Features

* **cli:** refresh tokens, password reset and email verification in sc:auth ([2b71c4f](https://github.com/meghjs/megh/commit/2b71c4fee972513cf0377639b906550206513a9f)), closes [#254](https://github.com/meghjs/megh/issues/254) [#295](https://github.com/meghjs/megh/issues/295)

# [0.11.0-next.2](https://github.com/meghjs/megh/compare/v0.11.0-next.1...v0.11.0-next.2) (2026-12-27)

* feat(cli)!: camelCase auth JSON, plural controllers and single quotes ([b2d6d15](https://github.com/meghjs/megh/commit/b2d6d1542f95d051f8a32354463d2c05beaab2f2)), closes [#279](https://github.com/meghjs/megh/issues/279)
* feat(cli)!: noun:verb commands and one meaning per short flag ([3c0cc3c](https://github.com/meghjs/megh/commit/3c0cc3c5cfd62dfeff92b564dbc420fe78882ffa)), closes [#279](https://github.com/meghjs/megh/issues/279)

### BREAKING CHANGES

* generated controllers have plural names, and `megh sc:auth`
  generates an API with camelCase JSON. Existing code doesn't change.
* the old command names, their aliases (s:m, u:m, update:model)
  and the removed short flags no longer work.



# [0.11.0-next.1](https://github.com/meghjs/megh/compare/v0.11.0-next.0...v0.11.0-next.1) (2026-12-27)

## [0.10.5](https://github.com/meghjs/megh/compare/v0.10.4...v0.10.5) (2026-12-27)

### Features

* **cli:** refresh tokens, password reset and email verification in sc:auth ([2b71c4f](https://github.com/meghjs/megh/commit/2b71c4fee972513cf0377639b906550206513a9f)), closes [#254](https://github.com/meghjs/megh/issues/254) [#295](https://github.com/meghjs/megh/issues/295)



## [0.10.4](https://github.com/meghjs/megh/compare/v0.10.3...v0.10.4) (2026-12-27)

**Note:** Version bump only for package @meghjs/mcp





# [0.11.0-next.0](https://github.com/meghjs/megh/compare/v0.10.3...v0.11.0-next.0) (2026-12-27)

**Note:** Version bump only for package @meghjs/mcp


## [0.10.3](https://github.com/meghjs/megh/compare/v0.10.2...v0.10.3) (2026-12-26)

**Note:** Version bump only for package @meghjs/mcp





## [0.10.2](https://github.com/meghjs/megh/compare/v0.10.1...v0.10.2) (2026-12-22)

**Note:** Version bump only for package @meghjs/mcp





## [0.10.1](https://github.com/meghjs/megh/compare/v0.10.0...v0.10.1) (2026-12-18)

**Note:** Version bump only for package @meghjs/mcp





# [0.10.0](https://github.com/meghjs/megh/compare/v0.10.0-next.3...v0.10.0) (2026-12-14)

**Note:** Version bump only for package @meghjs/mcp






# [0.10.0-next.3](https://github.com/meghjs/megh/compare/v0.10.0-next.2...v0.10.0-next.3) (2026-12-12)

**Note:** Version bump only for package @meghjs/mcp





# [0.10.0-next.2](https://github.com/meghjs/megh/compare/v0.10.0-next.1...v0.10.0-next.2) (2026-12-12)

**Note:** Version bump only for package @meghjs/mcp






# [0.10.0-next.1](https://github.com/meghjs/megh/compare/v0.10.0-next.0...v0.10.0-next.1) (2026-12-11)

### Features

* add ESM and CommonJS support with module choice in megh new ([99dc51a](https://github.com/meghjs/megh/commit/99dc51a70bd2c4a2b906deeab3325ad1de54f6f7))



# [0.10.0-next.0](https://github.com/meghjs/megh/compare/v0.9.0...v0.10.0-next.0) (2026-12-11)

**Note:** Version bump only for package @meghjs/mcp






# [0.9.0](https://github.com/meghjs/megh/compare/v0.9.0-next.0...v0.9.0) (2026-12-10)

**Note:** Version bump only for package @meghjs/mcp






# [0.9.0-next.0](https://github.com/meghjs/megh/compare/v0.8.0...v0.9.0-next.0) (2026-12-10)

### Bug Fixes

* **mcp:** expect nested make names inside the type folder ([20a8950](https://github.com/meghjs/megh/commit/20a895081b618166bd517fe5ea64032946264193))

### Features

* **mcp:** megh_list for events, listeners, queues, workers, tasks, features and agents ([7420e8c](https://github.com/meghjs/megh/commit/7420e8c21ebd7193ed6255944a7529e200cadbe4))


# [0.8.0](https://github.com/meghjs/megh/compare/v0.7.3...v0.8.0) (2026-12-03)

* feat!: rename @ApiController to @Controller ([9202926](https://github.com/meghjs/megh/commit/9202926b844de1f84b5ffd3c7748e6f751cd198a))

### BREAKING CHANGES

* @ApiController is removed. Use @Controller, which takes the
  same arguments.



## [0.7.3](https://github.com/meghjs/megh/compare/v0.7.2...v0.7.3) (2026-11-27)

**Note:** Version bump only for package @meghjs/mcp






## [0.7.2](https://github.com/meghjs/megh/compare/v0.7.1...v0.7.2) (2026-11-24)

### Features

* **ai:** add @meghjs/ai with @Tool() LLM tools ([1aa19e4](https://github.com/meghjs/megh/commit/1aa19e4a6f2fa64d7e477641c45f87bc2147ad02)), closes [megh-add-ai-tools](https://github.com/me/issues/add-ai-tools)
* **ai:** serve @Tool routes over MCP with app.useMcp() ([5fdf1e2](https://github.com/meghjs/megh/commit/5fdf1e26fa28ffa0a5fd9add96d3a2697c5dc7cd)), closes [megh-add-ai-tools](https://github.com/me/issues/add-ai-tools)


## [0.7.1](https://github.com/meghjs/megh/compare/v0.7.0...v0.7.1) (2026-11-23)

**Note:** Version bump only for package @meghjs/mcp





# [0.7.0](https://github.com/meghjs/megh/compare/v0.6.5...v0.7.0) (2026-11-21)

### Features

* **mcp:** add @meghjs/mcp server package ([caf376d](https://github.com/meghjs/megh/commit/caf376d0e74c14d1fa7534e31af53b6526b25bf3))
