# Change Log

All notable changes to this project will be documented in this file.
See [Conventional Commits](https://conventionalcommits.org) for commit guidelines.

# [0.11.0-next.3](https://github.com/meghjs/megh/compare/v0.11.0-next.2...v0.11.0-next.3) (2026-12-28)

**Note:** Version bump only for package @meghjs/oauth

# [0.11.0-next.2](https://github.com/meghjs/megh/compare/v0.11.0-next.1...v0.11.0-next.2) (2026-12-27)

* feat(cli)!: camelCase auth JSON, plural controllers and single quotes ([b2d6d15](https://github.com/meghjs/megh/commit/b2d6d1542f95d051f8a32354463d2c05beaab2f2)), closes [#279](https://github.com/meghjs/megh/issues/279)
* feat(core)!: consistent names for core exports and errors ([c46e6a3](https://github.com/meghjs/megh/commit/c46e6a35f8db8eaa5bcf2cb726f09109cc6864ee)), closes [#279](https://github.com/meghjs/megh/issues/279)

### BREAKING CHANGES

* `@MeghWorker` is `@AppWorker` and `MeghWorkerBase` is
  `MeghWorker`. Run `megh upgrade` to change both.
* generated controllers have plural names, and `megh sc:auth`
  generates an API with camelCase JSON. Existing code doesn't change.



# [0.11.0-next.1](https://github.com/meghjs/megh/compare/v0.11.0-next.0...v0.11.0-next.1) (2026-12-27)

## [0.10.5](https://github.com/meghjs/megh/compare/v0.10.4...v0.10.5) (2026-12-27)

**Note:** Version bump only for package @meghjs/oauth





# [0.11.0-next.0](https://github.com/meghjs/megh/compare/v0.10.3...v0.11.0-next.0) (2026-12-27)

* feat(core)!: keep redirects on this site by default ([5015e2f](https://github.com/meghjs/megh/commit/5015e2f3d29e53cf5a3bc3625de63a85b74ff590)), closes [#272](https://github.com/meghjs/megh/issues/272)

### BREAKING CHANGES

* redirects to another site need { allowExternal: true }, and
  [@url](https://github.com/url) is now a built-in view directive.


## [0.10.4](https://github.com/meghjs/megh/compare/v0.10.3...v0.10.4) (2026-12-27)

**Note:** Version bump only for package @meghjs/oauth






## [0.10.3](https://github.com/meghjs/megh/compare/v0.10.2...v0.10.3) (2026-12-26)

**Note:** Version bump only for package @meghjs/oauth





## [0.10.2](https://github.com/meghjs/megh/compare/v0.10.1...v0.10.2) (2026-12-22)

### Bug Fixes

* **oauth:** start without a provider's keys in development and tests ([e51fd9e](https://github.com/meghjs/megh/commit/e51fd9eae3bdcd4a34a81b83dc049d05d0e9e347)), closes [#268](https://github.com/meghjs/megh/issues/268)


## [0.10.1](https://github.com/meghjs/megh/compare/v0.10.0...v0.10.1) (2026-12-18)

**Note:** Version bump only for package @meghjs/oauth





# [0.10.0](https://github.com/meghjs/megh/compare/v0.10.0-next.3...v0.10.0) (2026-12-14)

**Note:** Version bump only for package @meghjs/oauth






# [0.10.0-next.3](https://github.com/meghjs/megh/compare/v0.10.0-next.2...v0.10.0-next.3) (2026-12-12)

### Features

* **oauth:** add @meghjs/oauth with the OAuth 2.0 base and GitHub ([81367b9](https://github.com/meghjs/megh/commit/81367b99b624f58675ed826346c7a4b308163f10))
* **oauth:** Microsoft, Apple, LinkedIn, Facebook, X and Discord ([3c7f8e4](https://github.com/meghjs/megh/commit/3c7f8e4069483dfffc657d94b9db0be7608b3de8))
* **oauth:** one-time codes for SPAs and token sign-in for mobile apps ([3929e7c](https://github.com/meghjs/megh/commit/3929e7cb5d68fd1c6cc20fdcb9392b6bfc0773de))
* **oauth:** OpenID Connect, Google and generic oidc() ([7402a9c](https://github.com/meghjs/megh/commit/7402a9ca67dad2c860ebb7528baa3a7c12396f8b))
