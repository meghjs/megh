# Change Log

All notable changes to this project will be documented in this file.
See [Conventional Commits](https://conventionalcommits.org) for commit guidelines.

# [0.11.0-next.3](https://github.com/meghjs/megh/compare/v0.11.0-next.2...v0.11.0-next.3) (2026-12-28)

**Note:** Version bump only for package @meghjs/ai

# [0.11.0-next.2](https://github.com/meghjs/megh/compare/v0.11.0-next.1...v0.11.0-next.2) (2026-12-27)

* feat(core)!: consistent names for core exports and errors ([c46e6a3](https://github.com/meghjs/megh/commit/c46e6a35f8db8eaa5bcf2cb726f09109cc6864ee)), closes [#279](https://github.com/meghjs/megh/issues/279)

### BREAKING CHANGES

* `@MeghWorker` is `@AppWorker` and `MeghWorkerBase` is
  `MeghWorker`. Run `megh upgrade` to change both.



# [0.11.0-next.1](https://github.com/meghjs/megh/compare/v0.11.0-next.0...v0.11.0-next.1) (2026-12-27)

## [0.10.5](https://github.com/meghjs/megh/compare/v0.10.4...v0.10.5) (2026-12-27)

**Note:** Version bump only for package @meghjs/ai





# [0.11.0-next.0](https://github.com/meghjs/megh/compare/v0.10.3...v0.11.0-next.0) (2026-12-27)


## [0.10.4](https://github.com/meghjs/megh/compare/v0.10.3...v0.10.4) (2026-12-27)

**Note:** Version bump only for package @meghjs/ai








## [0.10.3](https://github.com/meghjs/megh/compare/v0.10.2...v0.10.3) (2026-12-26)

### Features

* **core:** add CSRF protection with app.useCsrf() ([536e7d2](https://github.com/meghjs/megh/commit/536e7d23edb874588059de1c84020d7a7319a4d1)), closes [#271](https://github.com/meghjs/megh/issues/271)


## [0.10.2](https://github.com/meghjs/megh/compare/v0.10.1...v0.10.2) (2026-12-22)

**Note:** Version bump only for package @meghjs/ai





## [0.10.1](https://github.com/meghjs/megh/compare/v0.10.0...v0.10.1) (2026-12-18)

### Bug Fixes

* **ai:** keep a tool call on its own route ([6520b38](https://github.com/meghjs/megh/commit/6520b38d2a8b8b6ea4bccd922a463965297685a1))


# [0.10.0](https://github.com/meghjs/megh/compare/v0.10.0-next.3...v0.10.0) (2026-12-14)

**Note:** Version bump only for package @meghjs/ai






# [0.10.0-next.3](https://github.com/meghjs/megh/compare/v0.10.0-next.2...v0.10.0-next.3) (2026-12-12)

**Note:** Version bump only for package @meghjs/ai





# [0.10.0-next.2](https://github.com/meghjs/megh/compare/v0.10.0-next.1...v0.10.0-next.2) (2026-12-12)

**Note:** Version bump only for package @meghjs/ai






# [0.10.0-next.1](https://github.com/meghjs/megh/compare/v0.10.0-next.0...v0.10.0-next.1) (2026-12-11)

**Note:** Version bump only for package @meghjs/ai






# [0.10.0-next.0](https://github.com/meghjs/megh/compare/v0.9.0...v0.10.0-next.0) (2026-12-11)

### Features

* update auth model, gates, CLI templates, and docs ([78a9bbf](https://github.com/meghjs/megh/commit/78a9bbf803c5daeafa8b410d19b291069842683a))



# [0.9.0](https://github.com/meghjs/megh/compare/v0.9.0-next.0...v0.9.0) (2026-12-10)

**Note:** Version bump only for package @meghjs/ai






# [0.9.0-next.0](https://github.com/meghjs/megh/compare/v0.8.0...v0.9.0-next.0) (2026-12-10)

**Note:** Version bump only for package @meghjs/ai





# [0.8.0](https://github.com/meghjs/megh/compare/v0.7.3...v0.8.0) (2026-12-03)

* feat!: rename @ApiController to @Controller ([9202926](https://github.com/meghjs/megh/commit/9202926b844de1f84b5ffd3c7748e6f751cd198a))

### Features

* **ai:** run @Agent classes as durable queue jobs ([41fe0b8](https://github.com/meghjs/megh/commit/41fe0b8d5f22bfaf1427b481e367262c863b118a))

### BREAKING CHANGES

* @ApiController is removed. Use @Controller, which takes the
  same arguments.



## [0.7.3](https://github.com/meghjs/megh/compare/v0.7.2...v0.7.3) (2026-11-27)

* feat(core)!: hide the Fastify instance; add registerFastifyPlugin ([6fbcd77](https://github.com/meghjs/megh/commit/6fbcd77039d7bf2d6e46c11649d41f8b381817d0))

### BREAKING CHANGES

* `app.app` is removed. Use registerFastifyPlugin(),
  inject(), address() and close() instead.



## [0.7.2](https://github.com/meghjs/megh/compare/v0.7.1...v0.7.2) (2026-11-24)

### Features

* **ai:** add @meghjs/ai with @Tool() LLM tools ([1aa19e4](https://github.com/meghjs/megh/commit/1aa19e4a6f2fa64d7e477641c45f87bc2147ad02)), closes [megh-add-ai-tools](https://github.com/me/issues/add-ai-tools)
* **ai:** serve @Tool routes over MCP with app.useMcp() ([5fdf1e2](https://github.com/meghjs/megh/commit/5fdf1e26fa28ffa0a5fd9add96d3a2697c5dc7cd)), closes [megh-add-ai-tools](https://github.com/me/issues/add-ai-tools)
