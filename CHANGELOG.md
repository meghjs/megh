# Change Log

All notable changes to this project will be documented in this file.
See [Conventional Commits](https://conventionalcommits.org) for commit guidelines.

# [0.11.0-next.3](https://github.com/meghjs/megh/compare/v0.11.0-next.2...v0.11.0-next.3) (2026-12-28)

Adds the changes from 0.10.4 and 0.10.5.

In 0.11, the new `sc:auth` routes use camelCase JSON, such as `refreshToken`.

### Bug Fixes

* **cli:** say that the install in megh new can take a minute ([c014629](https://github.com/meghjs/megh/commit/c0146296f5adfa7c133a8f8b30e6074346874312))
* **core:** type inline route handlers and warn about ignored test options ([1c18f93](https://github.com/meghjs/megh/commit/1c18f93638761c5916bc7497b0b6765ec760579b))
* **docs:** update vite and parse5 to patched versions ([01203d9](https://github.com/meghjs/megh/commit/01203d919f7841cdae4f532d71eb7c10cdd2d548))
* **orm:** add find() and findOrFail() to queries ([829e850](https://github.com/meghjs/megh/commit/829e850c4999c4cc174682881c3288e45102689e))

### Features

* **cli:** refresh tokens, password reset and email verification in sc:auth ([2b71c4f](https://github.com/meghjs/megh/commit/2b71c4fee972513cf0377639b906550206513a9f)), closes [#254](https://github.com/meghjs/megh/issues/254) [#295](https://github.com/meghjs/megh/issues/295)
* **cli:** turn on strict in new apps and type-check their tests ([c99f8b1](https://github.com/meghjs/megh/commit/c99f8b1bb4a2a2d947675ad6d58399c3fc601782)), closes [#270](https://github.com/meghjs/megh/issues/270)
* **orm:** warn in development about a query repeated in one request ([5dddbbe](https://github.com/meghjs/megh/commit/5dddbbea6fe642910eceaae25323a1a2e5df8e3f)), closes [#274](https://github.com/meghjs/megh/issues/274)

# [0.11.0-next.2](https://github.com/meghjs/megh/compare/v0.11.0-next.1...v0.11.0-next.2) (2026-12-27)

* feat(cli)!: camelCase auth JSON, plural controllers and single quotes ([b2d6d15](https://github.com/meghjs/megh/commit/b2d6d1542f95d051f8a32354463d2c05beaab2f2)), closes [#279](https://github.com/meghjs/megh/issues/279)
* feat(orm)!: columnNaming, with snake_case columns by default ([eba7553](https://github.com/meghjs/megh/commit/eba755310c944116a7020f6854b8bc593577abfb)), closes [#279](https://github.com/meghjs/megh/issues/279)
* feat(cli)!: noun:verb commands and one meaning per short flag ([3c0cc3c](https://github.com/meghjs/megh/commit/3c0cc3c5cfd62dfeff92b564dbc420fe78882ffa)), closes [#279](https://github.com/meghjs/megh/issues/279)
* feat(core)!: read REDIS_URL, MAIL_* and APP_NAME without the MEGH_ prefix ([7c88414](https://github.com/meghjs/megh/commit/7c884143126b3f30dcad6be2ff2d4090449502f8)), closes [#279](https://github.com/meghjs/megh/issues/279)
* feat(core)!: consistent names for core exports and errors ([c46e6a3](https://github.com/meghjs/megh/commit/c46e6a35f8db8eaa5bcf2cb726f09109cc6864ee)), closes [#279](https://github.com/meghjs/megh/issues/279)

### Bug Fixes

* **docs:** update vite and parse5 to patched versions ([01203d9](https://github.com/meghjs/megh/commit/01203d919f7841cdae4f532d71eb7c10cdd2d548))

### Features

* **editors:** snippets for TypeScript and for Neovim ([5e2c612](https://github.com/meghjs/megh/commit/5e2c6121424ea0d6c1d84caee4ce46842443415d))

### BREAKING CHANGES

* `@MeghWorker` is `@AppWorker` and `MeghWorkerBase` is
  `MeghWorker`. Run `megh upgrade` to change both.
* an app that sets REDIS_URL, MAIL_* or APP_NAME for its own use,
  without the old Megh name, now has Megh read it too.
* camelCase properties of decorated models without a `name`
  map to snake_case columns unless `columnNaming` is "same".
* generated controllers have plural names, and `megh sc:auth`
  generates an API with camelCase JSON. Existing code doesn't change.
* the old command names, their aliases (s:m, u:m, update:model)
  and the removed short flags no longer work.



# [0.11.0-next.1](https://github.com/meghjs/megh/compare/v0.11.0-next.0...v0.11.0-next.1) (2026-12-27)

### Features

* **core:** filter responses with `@Returns(Dto)` ([3482a28](https://github.com/meghjs/megh/commit/3482a2847312fa673448837cc1773d6487245a00)), closes [#293](https://github.com/meghjs/megh/issues/293)
* **core:** wrap route handlers with interceptors ([61662c6](https://github.com/meghjs/megh/commit/61662c6a4ef714646f889d1eaaf1e89ee60fa49f)), closes [#294](https://github.com/meghjs/megh/issues/294)


# [0.11.0-next.0](https://github.com/meghjs/megh/compare/v0.10.3...v0.11.0-next.0) (2026-12-27)

* feat(core)!: keep uploads private and check their content ([172afdb](https://github.com/meghjs/megh/commit/172afdbcd946cbc143a5e272f9d26f15b102f178)), closes [#263](https://github.com/meghjs/megh/issues/263)
* feat(core)!: keep redirects on this site by default ([5015e2f](https://github.com/meghjs/megh/commit/5015e2f3d29e53cf5a3bc3625de63a85b74ff590)), closes [#272](https://github.com/meghjs/megh/issues/272)

### BREAKING CHANGES

* redirects to another site need { allowExternal: true }, and
  [@url](https://github.com/url) is now a built-in view directive.
* the default upload folder is storage/uploads, which isn't
  served, and allowedMimeTypes rejects files whose content doesn't match.

## [0.10.5](https://github.com/meghjs/megh/compare/v0.10.4...v0.10.5) (2026-12-27)

### Features

* **cli:** refresh tokens, password reset and email verification in sc:auth ([2b71c4f](https://github.com/meghjs/megh/commit/2b71c4fee972513cf0377639b906550206513a9f)), closes [#254](https://github.com/meghjs/megh/issues/254) [#295](https://github.com/meghjs/megh/issues/295)
* **cli:** turn on strict in new apps and type-check their tests ([c99f8b1](https://github.com/meghjs/megh/commit/c99f8b1bb4a2a2d947675ad6d58399c3fc601782)), closes [#270](https://github.com/meghjs/megh/issues/270)
* **orm:** warn in development about a query repeated in one request ([5dddbbe](https://github.com/meghjs/megh/commit/5dddbbea6fe642910eceaae25323a1a2e5df8e3f)), closes [#274](https://github.com/meghjs/megh/issues/274)



## [0.10.4](https://github.com/meghjs/megh/compare/v0.10.3...v0.10.4) (2026-12-27)

### Bug Fixes

* **cli:** say that the install in megh new can take a minute ([c014629](https://github.com/meghjs/megh/commit/c0146296f5adfa7c133a8f8b30e6074346874312))
* **core:** type inline route handlers and warn about ignored test options ([1c18f93](https://github.com/meghjs/megh/commit/1c18f93638761c5916bc7497b0b6765ec760579b))
* **docs:** update vite and parse5 to patched versions ([01203d9](https://github.com/meghjs/megh/commit/01203d919f7841cdae4f532d71eb7c10cdd2d548))
* **orm:** add find() and findOrFail() to queries ([829e850](https://github.com/meghjs/megh/commit/829e850c4999c4cc174682881c3288e45102689e))



## [0.10.3](https://github.com/meghjs/megh/compare/v0.10.2...v0.10.3) (2026-12-26)

### Features

* **cli,core:** send security headers in new apps ([7609dfe](https://github.com/meghjs/megh/commit/7609dfe9b0ae49d08773630eb17377be50b09f79)), closes [#252](https://github.com/meghjs/megh/issues/252)
* **core:** add CSRF protection with app.useCsrf() ([536e7d2](https://github.com/meghjs/megh/commit/536e7d23edb874588059de1c84020d7a7319a4d1)), closes [#271](https://github.com/meghjs/megh/issues/271)
* **core:** redact secrets from logs by default ([239d3f0](https://github.com/meghjs/megh/commit/239d3f00d10693520ff45908bd960cbb1a500dfc)), closes [#261](https://github.com/meghjs/megh/issues/261)
* **core:** warn about slow @Matches patterns at startup ([3789ec8](https://github.com/meghjs/megh/commit/3789ec88312ca54da2dbfdb524264b8390fb0c4b)), closes [#262](https://github.com/meghjs/megh/issues/262)



## [0.10.2](https://github.com/meghjs/megh/compare/v0.10.1...v0.10.2) (2026-12-22)

### Bug Fixes

* **cli:** accept a file path in make:test ([aea3a1d](https://github.com/meghjs/megh/commit/aea3a1d306cf0d32026411ecb42f837685261515)), closes [#267](https://github.com/meghjs/megh/issues/267)
* **cli:** create apps with Vitest 5 and the CLI as a dev dependency ([0f5a156](https://github.com/meghjs/megh/commit/0f5a156dfd31fe62809fa372e64a3f9bda3d6c9b)), closes [#251](https://github.com/meghjs/megh/issues/251)
* **cli:** generate relations for foreign keys and correct the templates ([f46b924](https://github.com/meghjs/megh/commit/f46b92449da8763991f5b61d66268fa1e5cd9ffc)), closes [#259](https://github.com/meghjs/megh/issues/259)
* **cli:** install sc:auth's packages and register make:resource's controller ([8151bc2](https://github.com/meghjs/megh/commit/8151bc275aa22d8199e17b9d4dec378608d4fd6a)), closes [#253](https://github.com/meghjs/megh/issues/253)
* **cli:** keep megh-env.d.ts in line with the installed plugins ([988e53e](https://github.com/meghjs/megh/commit/988e53e6cb36ef225b68034b18b9bfbd5fc365a7)), closes [#265](https://github.com/meghjs/megh/issues/265)
* **cli:** show full paths and duplicates in route:list ([656b8e0](https://github.com/meghjs/megh/commit/656b8e020f92d190c8d0c42f6f55df053ad0914c)), closes [#266](https://github.com/meghjs/megh/issues/266)
* **core:** accept only plain decimals for number parameters ([cd618ae](https://github.com/meghjs/megh/commit/cd618ae862a8b3e31133e5bab0371282fba5470c)), closes [#257](https://github.com/meghjs/megh/issues/257)
* **core:** answer a rejected upload with 415, 413 or 400 instead of 500 ([0c63eaa](https://github.com/meghjs/megh/commit/0c63eaa0516def3d7a8094c286c0e23def70c899)), closes [#256](https://github.com/meghjs/megh/issues/256)
* **core:** give parameter validation errors the same shape as body errors ([057356e](https://github.com/meghjs/megh/commit/057356e7bf79cb11465f32e859ab8a9ef0226318)), closes [#250](https://github.com/meghjs/megh/issues/250)
* **core:** keep fields a partial Collection update sets to undefined ([9b12be8](https://github.com/meghjs/megh/commit/9b12be8f523f37db677e19dd30f89412f9bc9b51)), closes [#248](https://github.com/meghjs/megh/issues/248)
* **core:** let Mailer.fake() work without a sender address ([9991e56](https://github.com/meghjs/megh/commit/9991e56a2dd89be5944dd75534817b0f8e012b51)), closes [#260](https://github.com/meghjs/megh/issues/260)
* **core:** return a new app from every Megh.createApplication() call ([45b6a3a](https://github.com/meghjs/megh/commit/45b6a3ae3b931c07b9b5565fbd5ea17141718a4a)), closes [#258](https://github.com/meghjs/megh/issues/258)
* **core:** return undefined or a fallback from max/min on an empty collection ([9bf9fb8](https://github.com/meghjs/megh/commit/9bf9fb8509c361b866bb16160c2440307e8b206a)), closes [#249](https://github.com/meghjs/megh/issues/249)
* **oauth:** start without a provider's keys in development and tests ([e51fd9e](https://github.com/meghjs/megh/commit/e51fd9eae3bdcd4a34a81b83dc049d05d0e9e347)), closes [#268](https://github.com/meghjs/megh/issues/268)

### Features

* **cli:** add make:notification, make:gate and make:policy ([cf61be5](https://github.com/meghjs/megh/commit/cf61be50d4a227a7aef44f9663cac0c6cdb0fa65)), closes [#269](https://github.com/meghjs/megh/issues/269)
* **orm:** add whereContains, whereStartsWith and sortBy for user input ([73752c9](https://github.com/meghjs/megh/commit/73752c9aa03b15fe23bbcf53becd8bf2876d225d)), closes [#273](https://github.com/meghjs/megh/issues/273)


## [0.10.1](https://github.com/meghjs/megh/compare/v0.10.0...v0.10.1) (2026-12-18)

### Bug Fixes

* **ai:** keep a tool call on its own route ([6520b38](https://github.com/meghjs/megh/commit/6520b38d2a8b8b6ea4bccd922a463965297685a1))
* **cli:** protect generated resource controllers ([0d4fb76](https://github.com/meghjs/megh/commit/0d4fb76df2e005038600dd36b6ca0e1705a7d679))
* **cli:** rate-limit the login and register routes sc:auth generates ([bbc9a5d](https://github.com/meghjs/megh/commit/bbc9a5da7a740c38ab1ace4df2bee8ae092df229))
* **core:** cap page size and clamp page in paginate() ([03e41a4](https://github.com/meghjs/megh/commit/03e41a4515c129696b8be687e03442e897d8bf16))
* **core:** limit the in-memory cache to 10000 entries (LRU) ([7aabb8d](https://github.com/meghjs/megh/commit/7aabb8d6579c5a7d9162dd0d8cdc55704939f40d))
* **orm:** add fillable/guarded so fill() and create() can't set any column ([582ee81](https://github.com/meghjs/megh/commit/582ee817bd573e6b07c1f5088d3ac3e38569e179))


# [0.10.0](https://github.com/meghjs/megh/compare/v0.10.0-next.3...v0.10.0) (2026-12-14)

* feat(core)!: rename registerFastifyPlugin to useFastifyPlugin, accept an array ([0044e8e](https://github.com/meghjs/megh/commit/0044e8e3acf74b952fc8a4ff4090f169cff7961b))

### Bug Fixes

* **core:** useSession() parses urlencoded form posts ([c700591](https://github.com/meghjs/megh/commit/c70059102a4acd178bc364290fcaffcc7cc6d20a))

### Features

* **samples:** Google, Microsoft and account linking in social-login ([202dcfc](https://github.com/meghjs/megh/commit/202dcfc13cc8283bd0e221d0af0d6b0263c1ebde))

### BREAKING CHANGES

* app.registerFastifyPlugin() is removed. Use
  app.useFastifyPlugin(); the arguments are the same.



# [0.10.0-next.3](https://github.com/meghjs/megh/compare/v0.10.0-next.2...v0.10.0-next.3) (2026-12-12)

### Features

* **cli:** scaffold:auth --social for sign-in with Google, GitHub and others ([afd29be](https://github.com/meghjs/megh/commit/afd29befee01130116a22aeff64619001861c650))
* **oauth:** add @meghjs/oauth with the OAuth 2.0 base and GitHub ([81367b9](https://github.com/meghjs/megh/commit/81367b99b624f58675ed826346c7a4b308163f10))
* **oauth:** Microsoft, Apple, LinkedIn, Facebook, X and Discord ([3c7f8e4](https://github.com/meghjs/megh/commit/3c7f8e4069483dfffc657d94b9db0be7608b3de8))
* **oauth:** one-time codes for SPAs and token sign-in for mobile apps ([3929e7c](https://github.com/meghjs/megh/commit/3929e7cb5d68fd1c6cc20fdcb9392b6bfc0773de))
* **oauth:** OpenID Connect, Google and generic oidc() ([7402a9c](https://github.com/meghjs/megh/commit/7402a9ca67dad2c860ebb7528baa3a7c12396f8b))


# [0.10.0-next.2](https://github.com/meghjs/megh/compare/v0.10.0-next.1...v0.10.0-next.2) (2026-12-12)

* feat(orm)!: move Megh ORM into its own package, @meghjs/orm ([2e9d7a7](https://github.com/meghjs/megh/commit/2e9d7a79ab79e28e6c16911e289111910a8fddfb))
* feat(core)!: load the Redis, RabbitMQ and BullMQ drivers as optional peers ([52f83b1](https://github.com/meghjs/megh/commit/52f83b1811becffe19bc9f51de04b7d9ca12bed7))

### Features

* **cli:** confirm megh new choices, ask the app type, add ai/mcp/assistant features ([9afe21d](https://github.com/meghjs/megh/commit/9afe21d38de8ef6786565c76cf336fb38bad6691))
* **cli:** generate @meghjs/orm imports, migrate through it, and upgrade apps to 0.10 ([ac86cb0](https://github.com/meghjs/megh/commit/ac86cb0a16c0b63ef582d586f7d6e031a9920bfe))
* **core:** add the @meghjs/core/internal entry point for Megh's own packages ([d4ed36b](https://github.com/meghjs/megh/commit/d4ed36b5d636e75e4de24264639f053fdfa44832))

### BREAKING CHANGES

* apps on the redis or rabbitmq transports must install
  their driver: npm install bullmq @redis/client (redis), or
  npm install amqplib (rabbitmq). Without it, using the transport throws an
  error naming the install command.
* ORM APIs (Model, the column decorators, DB, Schema,
  migrations, seeders, factories, useMeghORM) are no longer exported from
  @meghjs/core. Install @meghjs/orm and import them from there; megh upgrade
  does both.



# [0.10.0-next.1](https://github.com/meghjs/megh/compare/v0.10.0-next.0...v0.10.0-next.1) (2026-12-11)

### Bug Fixes

* close @Public() inheritance and late auth setup gaps ([44c6112](https://github.com/meghjs/megh/commit/44c611256c25ead9d61db6d09d03017969a42d57))
* fall back to import() on ERR_MODULE_NOT_FOUND for .ts under a TypeScript runtime ([3d72183](https://github.com/meghjs/megh/commit/3d72183779a0fe9fa539646cd29fd1897e9aa803))
* load ESM user modules once and explain ESM setup problems ([bb24be6](https://github.com/meghjs/megh/commit/bb24be6f37c4278880ce4f57b9de8230f0654726))

### Features

* add ESM and CommonJS support with module choice in megh new ([99dc51a](https://github.com/meghjs/megh/commit/99dc51a70bd2c4a2b906deeab3325ad1de54f6f7))
* add Kafka messaging transport ([2517d2b](https://github.com/meghjs/megh/commit/2517d2b57379944c752a2b79eb1ab53d477af34e))



# [0.10.0-next.0](https://github.com/meghjs/megh/compare/v0.9.0...v0.10.0-next.0) (2026-12-11)

### Features

* update auth model, gates, CLI templates, and docs ([78a9bbf](https://github.com/meghjs/megh/commit/78a9bbf803c5daeafa8b410d19b291069842683a))



# [0.9.0](https://github.com/meghjs/megh/compare/v0.9.0-next.0...v0.9.0) (2026-12-10)

### Features

* **core:** schema-based validation with Standard Schema ([5b1febc](https://github.com/meghjs/megh/commit/5b1febc334178e26c38994519feaa9398a816945))



# [0.9.0-next.0](https://github.com/meghjs/megh/compare/v0.8.0...v0.9.0-next.0) (2026-12-10)

* feat(cli)!: compile megh serve output to .megh/build ([6460520](https://github.com/meghjs/megh/commit/64605200da91edfe454c0bbe50dfd46950293843)), closes [#119](https://github.com/meghjs/megh/issues/119)
* feat(core)!: trim internal exports and fix public names before 1.0 ([cd7dcba](https://github.com/meghjs/megh/commit/cd7dcba98c591a521c45925f60ab7aef491d9168)), closes [#108](https://github.com/meghjs/megh/issues/108)

### Bug Fixes

* **benchmarks:** install the freshly packed core in setup ([a39ca64](https://github.com/meghjs/megh/commit/a39ca644f2550ef3c46bc5cde9ced73bdc61c59e))
* **cli:** make the project tsconfig build on TypeScript 6 ([00c99f6](https://github.com/meghjs/megh/commit/00c99f64be86985ce2604d9e30e1252764ff1312))
* **cli:** scaffold Vitest 4.0 so new projects install on npm 10 ([d3d474a](https://github.com/meghjs/megh/commit/d3d474a8b52c6e8fb2a980366f283e0df2eb2258)), closes [npm/cli#9787](https://github.com/npm/cli/issues/9787) [#206](https://github.com/meghjs/megh/issues/206)
* **core:** fail at startup when a feature sets a version without versioning ([789d1d7](https://github.com/meghjs/megh/commit/789d1d72e6fa125986e110277da53a0f20ba5d28))
* **core:** run MeghTest apps through the real startup path ([89f7fc2](https://github.com/meghjs/megh/commit/89f7fc28662f72146e37c7b10951d04b720cb662)), closes [#96](https://github.com/meghjs/megh/issues/96)
* **mcp:** expect nested make names inside the type folder ([20a8950](https://github.com/meghjs/megh/commit/20a895081b618166bd517fe5ea64032946264193))

### Features

* **benchmarks:** bench:docker and interleaved rounds ([074a865](https://github.com/meghjs/megh/commit/074a8653fc7938e08d9b83f658e7385b73d2f803)), closes [megh-baseline](https://github.com/me/issues/baseline)
* **cli:** add .megh/ to .gitignore in megh upgrade ([278a21d](https://github.com/meghjs/megh/commit/278a21d28a7cbe93d5b578e4d57b9a0f1789cdec)), closes [#119](https://github.com/meghjs/megh/issues/119)
* **cli:** compile megh migrate and route:list sources into .megh/ ([833c698](https://github.com/meghjs/megh/commit/833c698399d5492658c0a2cb568b07190396703c)), closes [#119](https://github.com/meghjs/megh/issues/119)
* **cli:** event:list, listener:list, queue:list, worker:list, task:list, feature:list and agent:list ([df01d07](https://github.com/meghjs/megh/commit/df01d077b1a4a83d762fd9da7d3aca54cde96701))
* **cli:** make:feature and --feature on the make commands ([e548dc7](https://github.com/meghjs/megh/commit/e548dc796ff3b64791da843432cd04afd8f3b40f))
* **cli:** megh upgrade renames and flags the exports 0.9.0 changes ([2055f42](https://github.com/meghjs/megh/commit/2055f4285d9ef23b9767b9e0d1fcbd0c4245b9a3)), closes [megh-upgrade](https://github.com/me/issues/upgrade)
* **cli:** megh worker:run to run queue workers in their own process ([a49ced7](https://github.com/meghjs/megh/commit/a49ced7e9860d9e399ed0fde55ca3a53de0ba39b))
* **cli:** put nested make:* names inside the type folder ([e7a0131](https://github.com/meghjs/megh/commit/e7a0131e230f66d1e382d04da68eef654ed01634))
* **cli:** restyle megh monit with the Megh futuristic UI kit ([c4e54c0](https://github.com/meghjs/megh/commit/c4e54c098f8ca54ff173beced81830159d94bf3a))
* **cli:** show broadcast listeners in listener:list ([ace1095](https://github.com/meghjs/megh/commit/ace1095306d9a95066fcb0a124133443f52aacd9))
* **cli:** write feature files flat, without type folders ([5ba9848](https://github.com/meghjs/megh/commit/5ba9848bd32bcc1b4c57d28f6ca6b160043a9b94))
* **core:** broadcast listeners with @Listener({ broadcast: true }) ([371a180](https://github.com/meghjs/megh/commit/371a180fa0bd37d63ab72a05e1efe708debf2e10))
* **core:** default a feature's controller scan to src/features/<name> ([8622196](https://github.com/meghjs/megh/commit/86221961f278f5f6317688c92ddae836f45c6ff5))
* **core:** features with Megh.createFeature() and app.useFeatures() ([2f4e940](https://github.com/meghjs/megh/commit/2f4e940b57e97c0f2beaada4123e4cbd92aec847))
* **core:** Inertia login redirects and error pages from exception filters ([6b46cda](https://github.com/meghjs/megh/commit/6b46cda9961e21c861a3988891769bf42a062a35))
* **core:** start queue workers at startup, and app.runWorkers() ([113b0e9](https://github.com/meghjs/megh/commit/113b0e90c347a0aad461430b885823a1076da7b9))
* **core:** StringHelper, NumberHelper, DateHelper and PathHelper ([2bd5728](https://github.com/meghjs/megh/commit/2bd5728368d9524910ce2a4b61b237ac95808f3c))
* **docs:** futuristic theme, animated hero logo, Bluesky and YouTube links ([db9a3d4](https://github.com/meghjs/megh/commit/db9a3d4662652eb80a5fb02ec7039f9f58d1c9d6))
* **mcp:** megh_list for events, listeners, queues, workers, tasks, features and agents ([7420e8c](https://github.com/meghjs/megh/commit/7420e8c21ebd7193ed6255944a7529e200cadbe4))
* **monit:** Megh logo, icon buttons and log download ([da22b41](https://github.com/meghjs/megh/commit/da22b41fa19b4df1434d6f97f27ee1033a26b4f1))
* **monitor:** request traces with a waterfall in megh monit ([ffa0733](https://github.com/meghjs/megh/commit/ffa073321ae3651a97a23283033c2ee52164c571))
* **samples:** add a plain Vite sample with a strict CSP ([18aed34](https://github.com/meghjs/megh/commit/18aed3410c20bd945149390762b26ab34feed0d8))
* **samples:** finish the Angular Inertia sample in the Megh UI kit style ([f900725](https://github.com/meghjs/megh/commit/f900725e4a25f6c74e630fa2a4248a776679217a))
* **samples:** inertia-angular as an auth starter with roles and permissions ([d56e216](https://github.com/meghjs/megh/commit/d56e216077b072d8ef6f2cc4d0e6ef47fe2735b8))
* **samples:** spike an Angular Inertia sample ([6fe6a85](https://github.com/meghjs/megh/commit/6fe6a85a5c38ba77be31c7fa6c5faf78f2687add))

### Performance Improvements

* **core:** create the request context values map on first set ([512b81b](https://github.com/meghjs/megh/commit/512b81bd1e68399944e4a6b80a695370901486de))
* **core:** generated handlers for every route but multipart and uploads ([418b339](https://github.com/meghjs/megh/commit/418b339c605f5e8aae95b1d40bc166fa944737d8))
* **core:** generated route handlers and flat DTO conversion (prototype) ([fd7a00b](https://github.com/meghjs/megh/commit/fd7a00b4298daaf7135fd392acf1f6bbb66665aa)), closes [Megh-decorator](https://github.com/Me/issues/decorator)

### BREAKING CHANGES

* megh serve no longer writes to dist/; it compiles into
  .megh/build. Add .megh/ to .gitignore (and .dockerignore). megh.entry
  pointing into dist/ keeps working under megh serve. Anything that relied
  on dist/ holding the dev build must run megh build first or read
  MEGH_BUILD_DIR.
* These exports are removed from @meghjs/core:
  ROUTE_META_KEY, CONTROLLER_META_KEY, PARAM_META_KEY, QUERY_META_KEY,
  REQUEST_BODY_META_KEY, REQUEST_BODY_FILE_KEY, REQUEST_BODY_FILES_KEY,
  REQUEST_USER_META_KEY, REQUEST_HEADER_META_KEY, REQUEST_SESSION_META_KEY,
  DATASOURCE_META_KEY, AUTHORIZATION_META_KEY, PUBLIC_META_KEY,
  API_CONTROLLER_METADATA_KEY, REQUEST_METADATA_KEY, HTTP_CODE_META_KEY,
  REDIRECT_META_KEY, RESPONSE_HEADERS_META_KEY, CATCH_META_KEY,
  FILTERS_META_KEY, registerController, getRegisteredControllers,
  isController, registerService, getRegisteredServices,
  createControllerDecorator, getDeclaredFilters, registerSocketSubscriber,
  getSocketSubscribers, isPrivate, getPrivateChannelResolver,
  EventSubscriberRegistry, checkHelpers, stringLength, isLength,
  ParamMetaOptions, ParamMetaFilesOptions, MethodParamMeta, IRoute,
  FuncRoute, isConstructor, formatUrl, parsedPath, normalizePath, sleep,
  pick, exclude, autoCast, normalizeQueryDeep,
  transformObjectByInstanceToObject, jsonToJs, jsonToInstance, getDataType,
  isValidType, isValidJsonString, isClassValidatorClass,
  validateObjectByInstance, REQUEST_VALIDATION_OPTIONS,
  formatValidationMessage.


# [0.8.0](https://github.com/meghjs/megh/compare/v0.7.3...v0.8.0) (2026-12-03)

* feat!: rename @ApiController to @Controller ([9202926](https://github.com/meghjs/megh/commit/9202926b844de1f84b5ffd3c7748e6f751cd198a))

### Bug Fixes

* **cli:** read Windows install paths the same on every platform ([03fae55](https://github.com/meghjs/megh/commit/03fae552401b6aaaeb50c15f90f16259dd9c184c))

### Features

* add app.useMonitor() and megh monit, a live dashboard ([2c2b99d](https://github.com/meghjs/megh/commit/2c2b99da0c85ce78bb794ed7164d71686b39fb30))
* **ai:** run @Agent classes as durable queue jobs ([41fe0b8](https://github.com/meghjs/megh/commit/41fe0b8d5f22bfaf1427b481e367262c863b118a))
* **cli:** add make:agent ([6511601](https://github.com/meghjs/megh/commit/651160180ef661bf713c67b199b916da35a1631a))
* **cli:** add make:hash and hash scaffold:auth passwords with core's Hash ([bdc60e3](https://github.com/meghjs/megh/commit/bdc60e341612e76c5daa060c70a5ab8e9d36870d))
* **cli:** add megh upgrade, megh self-update and a doctor update notice ([51a4d64](https://github.com/meghjs/megh/commit/51a4d64a20c9b218ad69d81e6df13c95c060bd76)), closes [megh-upgrade](https://github.com/me/issues/upgrade)
* **cli:** Inertia.js projects, make:page and Vite in megh serve ([798dca2](https://github.com/meghjs/megh/commit/798dca2ea343cda858ee8d4d84c86ad37c365d00))
* **cli:** make:messaging and messaging:failed ([d2d74a7](https://github.com/meghjs/megh/commit/d2d74a751ba10c389256867a2bbc00bdfc713722))
* **cli:** megh add views|vite|inertia; browser code in frontend/ ([86c02b0](https://github.com/meghjs/megh/commit/86c02b07bbc399bcc6e810e34530f557c36496d5))
* **cli:** megh serve runs the Vite dev server for HMR ([aed91a5](https://github.com/meghjs/megh/commit/aed91a582bb6ff8a5a3806d0c1a9069219a998b3))
* **cli:** megh upgrade renames every @ApiController to @Controller ([c1927e3](https://github.com/meghjs/megh/commit/c1927e3ae0bcc65e5633812ada8eceb24dbed2ed)), closes [#194](https://github.com/meghjs/megh/issues/194)
* **core:** add app.useTracing() for OpenTelemetry request spans ([1e1320b](https://github.com/meghjs/megh/commit/1e1320b2b65551fb2eeee9577aa01ade7bf15fea))
* **core:** add Hash with scrypt, bcrypt and argon2 drivers ([7ac7b5b](https://github.com/meghjs/megh/commit/7ac7b5bcab7e4ecbcb8eaca290acf8c205df564f))
* **core:** add notifications over mail and Socket.IO broadcast ([ba0d62a](https://github.com/meghjs/megh/commit/ba0d62ac67528e47a191c632cc03c282427e435d))
* **core:** add storage disks for local, S3, Azure Blob and GCS ([54a3cbd](https://github.com/meghjs/megh/commit/54a3cbd89830a39185244a483094f86d88a882c2))
* **core:** app.useVite() and [@vite](https://github.com/vite) for frontend builds ([4469b33](https://github.com/meghjs/megh/commit/4469b333bf572e3b992913b0b6d14a51188d3539))
* **core:** distributed events with @DistributedEvent and @Listener ([cb29187](https://github.com/meghjs/megh/commit/cb29187767e540b820f6fea1bf2a01aed23bfe27))
* **core:** Inertia.js server adapter ([9b38626](https://github.com/meghjs/megh/commit/9b386269fe5e8944777411ab409ab5c311db2084))
* **core:** messaging bus with memory, Redis and RabbitMQ transports ([bc3bac8](https://github.com/meghjs/megh/commit/bc3bac80a0f4cae671ef5d9f08be102896eddd3d))
* **core:** more Results: Accepted, error results, Json/Text/Html, File/Download, header() ([504b740](https://github.com/meghjs/megh/commit/504b7406e5a6921f4e1fb4609055c66e4ec89270))
* **core:** run @Cron and @Interval jobs once across replicas ([7308450](https://github.com/meghjs/megh/commit/7308450044a23fb8c62f9b928be952c20b154136))
* **core:** Vite hot module replacement ([b06db9b](https://github.com/meghjs/megh/commit/b06db9b0feddf72471b1aa0ddf1d8a8845184a85))
* **editors:** highlight and complete [@inertia](https://github.com/inertia) ([5c72465](https://github.com/meghjs/megh/commit/5c72465dc53dca24047d410e34c69e74f2417c6b))
* **editors:** highlight and complete [@vite](https://github.com/vite) ([a71f1fe](https://github.com/meghjs/megh/commit/a71f1fe3ae6978a91bdb993392c69093efbb8704))

### BREAKING CHANGES

* @ApiController is removed. Use @Controller, which takes the
  same arguments.



## [0.7.3](https://github.com/meghjs/megh/compare/v0.7.2...v0.7.3) (2026-11-27)

* feat(core)!: hide the Fastify instance; add registerFastifyPlugin ([6fbcd77](https://github.com/meghjs/megh/commit/6fbcd77039d7bf2d6e46c11649d41f8b381817d0))

### Bug Fixes

* **cli:** approve pnpm build scripts in new projects ([ae14dbf](https://github.com/meghjs/megh/commit/ae14dbf1525c55035c1a2a00e8cefb242b55705b))
* **core:** use the private Fastify instance and app.inject() after [#179](https://github.com/meghjs/megh/issues/179) ([f97fa9f](https://github.com/meghjs/megh/commit/f97fa9f1f985edccf6283aa8f94728d45298aab3))

### Features

* **core:** sessions, login redirect, gates and auth view directives ([eaeb127](https://github.com/meghjs/megh/commit/eaeb127c69dfb39a1aea925269a7394b6f1cd1fd))
* **editors:** directive completion in .megh.html ([accda78](https://github.com/meghjs/megh/commit/accda785e13bbc61deb27f6236d909ebfc396226))
* **neovim:** add Megh Templates plugin for Neovim ([d6d1b57](https://github.com/meghjs/megh/commit/d6d1b57ebfe3d59f081aba94839be3ffbdc4ba1a))
* **vscode:** add a Megh language server for other editors ([014d4ae](https://github.com/meghjs/megh/commit/014d4ae88406c04550484c9f69b6f6478e9c4d01))

### BREAKING CHANGES

* `app.app` is removed. Use registerFastifyPlugin(),
  inject(), address() and close() instead.



## [0.7.2](https://github.com/meghjs/megh/compare/v0.7.1...v0.7.2) (2026-11-24)

### Features

* AGENTS.md for new projects, llms.txt for the docs ([9a388c3](https://github.com/meghjs/megh/commit/9a388c39eb08573bf46eaf981ccd0a4dc0cb4046))
* **ai:** add @meghjs/ai with @Tool() LLM tools ([1aa19e4](https://github.com/meghjs/megh/commit/1aa19e4a6f2fa64d7e477641c45f87bc2147ad02)), closes [megh-add-ai-tools](https://github.com/me/issues/add-ai-tools)
* **ai:** serve @Tool routes over MCP with app.useMcp() ([5fdf1e2](https://github.com/meghjs/megh/commit/5fdf1e26fa28ffa0a5fd9add96d3a2697c5dc7cd)), closes [megh-add-ai-tools](https://github.com/me/issues/add-ai-tools)


## [0.7.1](https://github.com/meghjs/megh/compare/v0.7.0...v0.7.1) (2026-11-23)

### Features

* **core:** constrained eager loading and a fuller model query builder ([ad58a16](https://github.com/meghjs/megh/commit/ad58a16880e6638b6a730b296d4b057233429d3c))
* **core:** declare through and polymorphic relations ([eca3980](https://github.com/meghjs/megh/commit/eca3980bb8df4fe0b37ca6a7e7ca389bdc21d768))
* **core:** hidden columns, model events and upserts on Model ([c4fbea5](https://github.com/meghjs/megh/commit/c4fbea50fa5429a726206c3dfde6c15a792b6237))
* **core:** make class-validator and class-transformer optional ([6f1ba3f](https://github.com/meghjs/megh/commit/6f1ba3f09443beeec2e4405a806d90d1d6027791))
* **core:** upsert, CTEs, unions, locks and streaming on DB.table() ([ed8c4d5](https://github.com/meghjs/megh/commit/ed8c4d590c71dd188e3a429ac3ca96b51c6d7b66))

### BREAKING CHANGES

* **core:** IsArrayNotEmpty is now a Megh decorator, so a
  class-validator DTO that uses it fails at startup as a mixed DTO. Use
  class-validator's ArrayNotEmpty there.
* **core:** Model now has refresh, fresh, touch, replicate,
  increment, decrement, makeVisible and makeHidden methods, so a model
  declaring a member with one of those names must rename it.
  Model.create() goes through save() and fires the save events.


# [0.7.0](https://github.com/meghjs/megh/compare/v0.6.5...v0.7.0) (2026-11-21)

### Bug Fixes

* **core:** cap the memory rate-limit store and group IPv6 clients by /64 ([#135](https://github.com/meghjs/megh/issues/135)) ([9b22398](https://github.com/meghjs/megh/commit/9b22398a66f3f9431a4362dc35f14d853c047aee))
* **core:** check mail attachment paths against allowFileAccess, allowUrlAccess and attachmentRoot ([#139](https://github.com/meghjs/megh/issues/139)) ([a6f8c16](https://github.com/meghjs/megh/commit/a6f8c16fd63df05a260f106b5409ad16093fb93c))
* **core:** export rateLimitIpKey and MemoryRateLimitStoreOptions ([#135](https://github.com/meghjs/megh/issues/135)) ([223356e](https://github.com/meghjs/megh/commit/223356edad172de0d73b1b0694485ea445eb7828))
* **core:** fail when a constructor parameter can't be resolved ([#137](https://github.com/meghjs/megh/issues/137)) ([5d44c99](https://github.com/meghjs/megh/commit/5d44c99e871e2b1ed4ba764335996403f4618e19))
* **core:** ignore component tags in view comments; allow [@else](https://github.com/else) in [@isset](https://github.com/isset) ([d647c55](https://github.com/meghjs/megh/commit/d647c55ff2ee8b2305aa69ec21c2b417149ebda3))
* **core:** ignore component tags in view comments; allow [@else](https://github.com/else) in [@isset](https://github.com/isset) ([7ecde95](https://github.com/meghjs/megh/commit/7ecde95b6e22cb8b126f09c232794b432bed52f7))
* **core:** reject mail addresses that would reach several recipients ([#134](https://github.com/meghjs/megh/issues/134)) ([42880df](https://github.com/meghjs/megh/commit/42880df88c935a9e75a19a28faf12de0b8ce9c3c))
* **core:** reject unimplemented kafka/rabbitmq socket transports ([#57](https://github.com/meghjs/megh/issues/57)) ([0df2d09](https://github.com/meghjs/megh/commit/0df2d09c1ef510f0efaf7c645c31c33a5284e1cc))
* **core:** share a route's rate-limit counter across URI versions ([#136](https://github.com/meghjs/megh/issues/136)) ([24a8976](https://github.com/meghjs/megh/commit/24a8976a44914080418ee525f12418898d545c2e))
* **core:** warn when rate limiting runs with trustProxy: true ([#133](https://github.com/meghjs/megh/issues/133)) ([e33ddf1](https://github.com/meghjs/megh/commit/e33ddf1aeaf92418c3eeede15f736389a76ddf60))
* setGlobalPrefix exclude should match inline routes without leading slash ([#138](https://github.com/meghjs/megh/issues/138)) ([3b42bb8](https://github.com/meghjs/megh/commit/3b42bb88fe493f5af6fdc1279e1d970163f05cd2))
* **vscode:** correct repository URL and add a Marketplace icon ([b121034](https://github.com/meghjs/megh/commit/b12103435780039e02f214ac1fd6b20fcdc61937))

### Features

* **cli:** add new --mvc and make:view ([a83c79d](https://github.com/meghjs/megh/commit/a83c79d6211c6c6d600109b9a731538493808b56))
* **cli:** new Megh CLI logo, shown only by --info ([63f27f7](https://github.com/meghjs/megh/commit/63f27f79d0498889409a54a657ef3f0628f54284))
* **core:** add [@react](https://github.com/react) islands to views ([8d429cd](https://github.com/meghjs/megh/commit/8d429cdeb911bc5e684984eec4bb4fa3206a2dee))
* **core:** add Blade-style view engine ([5761c29](https://github.com/meghjs/megh/commit/5761c29f3783a7b060f4f0391d789ad2a3767657))
* **core:** add useMethodOverride() for HTML forms ([e7b5d2d](https://github.com/meghjs/megh/commit/e7b5d2d04ed3e206424c4efdae2b81d41022e3d4))
* **core:** opt-in deny-by-default authorization with @Public() ([#142](https://github.com/meghjs/megh/issues/142)) ([55c2c64](https://github.com/meghjs/megh/commit/55c2c6483c88a51bba13244d293f4c5e405a76ff))
* **core:** request context API for per-request values ([#141](https://github.com/meghjs/megh/issues/141)) ([6570a46](https://github.com/meghjs/megh/commit/6570a46c0ad21bc1b16284dfe454cd059a549587))
* **mcp:** add @meghjs/mcp server package ([caf376d](https://github.com/meghjs/megh/commit/caf376d0e74c14d1fa7534e31af53b6526b25bf3))
* **vscode:** add Megh Templates extension for .megh.html ([0ade742](https://github.com/meghjs/megh/commit/0ade7427a822159daa8d9f68149998b9b94a4a62))



## [0.6.5](https://github.com/meghjs/megh/compare/v0.6.3...v0.6.5) (2026-11-17)

### Bug Fixes

* **cli:** alias @meghjs/core decorators that clash with a generated name ([e50bcad](https://github.com/meghjs/megh/commit/e50bcad6c42bade563268325f0a49746a9e0f93b))
* **cli:** megh doctor requires Node 22, like the packages ([6c3edb5](https://github.com/meghjs/megh/commit/6c3edb5dd8e8edb06b7bcefbc39ce494e1d22bc7)), closes [#101](https://github.com/meghjs/megh/issues/101)
* **cli:** run built migrations with megh migrate --compiled ([eadf1e7](https://github.com/meghjs/megh/commit/eadf1e71538bec53dfa59ae196128c854f11be0f)), closes [#107](https://github.com/meghjs/megh/issues/107)
* **core:** fix the core issues from the 1.0 checklist ([c8bf632](https://github.com/meghjs/megh/commit/c8bf63217665f84aa1f9c3da69ee325561e2a20a)), closes [#106](https://github.com/meghjs/megh/issues/106) [#105](https://github.com/meghjs/megh/issues/105) [#104](https://github.com/meghjs/megh/issues/104) [#100](https://github.com/meghjs/megh/issues/100) [#99](https://github.com/meghjs/megh/issues/99) [#98](https://github.com/meghjs/megh/issues/98) [#97](https://github.com/meghjs/megh/issues/97) [#69](https://github.com/meghjs/megh/issues/69) [#55](https://github.com/meghjs/megh/issues/55) [#54](https://github.com/meghjs/megh/issues/54) [#53](https://github.com/meghjs/megh/issues/53) [#52](https://github.com/meghjs/megh/issues/52) [#51](https://github.com/meghjs/megh/issues/51) [#16](https://github.com/meghjs/megh/issues/16) [#106](https://github.com/meghjs/megh/issues/106) [#105](https://github.com/meghjs/megh/issues/105) [#104](https://github.com/meghjs/megh/issues/104) [#100](https://github.com/meghjs/megh/issues/100) [#99](https://github.com/meghjs/megh/issues/99) [#98](https://github.com/meghjs/megh/issues/98) [#97](https://github.com/meghjs/megh/issues/97) [#69](https://github.com/meghjs/megh/issues/69) [#55](https://github.com/meghjs/megh/issues/55) [#54](https://github.com/meghjs/megh/issues/54) [#53](https://github.com/meghjs/megh/issues/53) [#52](https://github.com/meghjs/megh/issues/52) [#51](https://github.com/meghjs/megh/issues/51) [#16](https://github.com/meghjs/megh/issues/16)

### Features

* **cli:** generated unit tests, make:test, make:class and make:model --orm/--typeorm ([11a9ca6](https://github.com/meghjs/megh/commit/11a9ca6fbee8b688a4eb3a3e1968cbb29a03b0fe))
* **core:** compression, route prefix and versioning, redirects, config schemas, socket auth ([4f5617d](https://github.com/meghjs/megh/commit/4f5617d1376791e0abdb2eb49507db90b60d8cdb)), closes [#59](https://github.com/meghjs/megh/issues/59) [#60](https://github.com/meghjs/megh/issues/60) [#61](https://github.com/meghjs/megh/issues/61) [#62](https://github.com/meghjs/megh/issues/62) [#63](https://github.com/meghjs/megh/issues/63) [#59](https://github.com/meghjs/megh/issues/59) [#60](https://github.com/meghjs/megh/issues/60) [#61](https://github.com/meghjs/megh/issues/61) [#62](https://github.com/meghjs/megh/issues/62) [#63](https://github.com/meghjs/megh/issues/63)


## [0.6.3](https://github.com/meghjs/megh/compare/v0.6.2...v0.6.3) (2026-11-16)

### Bug Fixes

* **cli:** make the CLI tests pass under lerna and the module-first layout ([7d7b7fd](https://github.com/meghjs/megh/commit/7d7b7fdc1a0ee0c4f3c89eaf8f2903751390e8ff)), closes [#124](https://github.com/meghjs/megh/issues/124)

### Features

* **cli:** shrink the Megh logo to about 60% of its size ([3cf87ac](https://github.com/meghjs/megh/commit/3cf87acc3ed9e1524f5a02a3cf5bc8ac27b250d4))


## [0.6.2](https://github.com/meghjs/megh/compare/v0.6.1...v0.6.2) (2026-11-16)

### Bug Fixes

* **cli:** put the module folder before the type folder in make:* ([9dec4ee](https://github.com/meghjs/megh/commit/9dec4ee3e13969e4ffbcbacab5cfd251faf2e0be))

### Features

* **cli:** add make:event, make:listener, make:queue, make:worker and make:task ([2e55e46](https://github.com/meghjs/megh/commit/2e55e469e9e4a8edd5370ed6dde9d2f1d2752b37))
* **cli:** rename update:model to sync:model and review changes before writing ([bd97a70](https://github.com/meghjs/megh/commit/bd97a70115ff38dcbe084e8a9d290f230f6d73f9))
* **cli:** show the Megh logo on megh new and the root help ([5f57bd1](https://github.com/meghjs/megh/commit/5f57bd171ee7803e94e8a05439063f9292a8f025))
* **cli:** write each model decorator on its own line ([0e90f44](https://github.com/meghjs/megh/commit/0e90f44d7032ce211d292926ddcafa711c032cbf))


## [0.6.1](https://github.com/meghjs/megh/compare/v0.6.0...v0.6.1) (2026-11-16)

### Bug Fixes

* **cli:** install the OpenAPI packages in new projects ([2c04d2b](https://github.com/meghjs/megh/commit/2c04d2b636d1d20bb4127c2223e1933e10132c92))
* **core:** list every mailer in the "No mailer is set" error ([a0e0697](https://github.com/meghjs/megh/commit/a0e0697e8a55ef1c6ff324a05270e702f1d25ce8)), closes [#114](https://github.com/meghjs/megh/issues/114)

### Features

* **cli:** add make:mail and a mail feature for megh new ([cbfd672](https://github.com/meghjs/megh/commit/cbfd6722d32059c6f6716ab5f43399ed6faa3f48)), closes [#114](https://github.com/meghjs/megh/issues/114)
* **cli:** document generated resource services with JSDoc ([3368039](https://github.com/meghjs/megh/commit/3368039a1f03f29457a7468487dcae268d555bcd)), closes [#111](https://github.com/meghjs/megh/issues/111)
* **cli:** run git init in new projects ([a16a01c](https://github.com/meghjs/megh/commit/a16a01cbbd4c4bd12602a03dbac42518100137c2))
* **core:** add mail with SMTP, log and array mailers ([66e4603](https://github.com/meghjs/megh/commit/66e460324f2dc22b7875c87c9b5b0c01ed1f5498)), closes [#114](https://github.com/meghjs/megh/issues/114)
* **core:** add SendGrid, Mailgun, Postmark, Resend and failover mailers ([5062ff0](https://github.com/meghjs/megh/commit/5062ff039eff1a893ebbc04ee3e81ac9c700c743)), closes [#114](https://github.com/meghjs/megh/issues/114)
* **core:** add useSecurityHeaders(), useRateLimit() and @RateLimit() ([7e40bc0](https://github.com/meghjs/megh/commit/7e40bc0bd65af52c17a1584ca04b7362728223b4)), closes [#58](https://github.com/meghjs/megh/issues/58)
* **core:** merge a mailer's useMail() options over its .env settings ([510c079](https://github.com/meghjs/megh/commit/510c0798a993983dc36237215f8287c69f5e8489)), closes [#114](https://github.com/meghjs/megh/issues/114)
* **core:** queue mail with queue() and later() ([c706873](https://github.com/meghjs/megh/commit/c7068734478f85dfbb25fc57f24ef48a6828e403)), closes [#114](https://github.com/meghjs/megh/issues/114)



# [0.6.0](https://github.com/meghjs/megh/compare/v0.5.5...v0.6.0) (2026-11-12)

* feat(core)!: default run() to the PORT environment variable ([3261312](https://github.com/meghjs/megh/commit/3261312d2670baa079ee106973af73c98dbd8a07)), closes [#102](https://github.com/meghjs/megh/issues/102)
* feat(core)!: remove no-op and unused public APIs ([646187a](https://github.com/meghjs/megh/commit/646187a4f381bd090e042562b8101d7f254ea453)), closes [#86](https://github.com/meghjs/megh/issues/86) [#87](https://github.com/meghjs/megh/issues/87) [#88](https://github.com/meghjs/megh/issues/88) [#89](https://github.com/meghjs/megh/issues/89) [#90](https://github.com/meghjs/megh/issues/90) [#91](https://github.com/meghjs/megh/issues/91) [#92](https://github.com/meghjs/megh/issues/92) [#93](https://github.com/meghjs/megh/issues/93)

### Bug Fixes

* **cli:** keep NODE_ENV out of the scaffolded .env ([3294d86](https://github.com/meghjs/megh/commit/3294d86c7e50a93f241de7e9e5354243fb4f61c4)), closes [#103](https://github.com/meghjs/megh/issues/103)

### BREAKING CHANGES

* apps that call app.run() without a port and have PORT
  set to something other than 4000 now listen on PORT. Pass the port
  explicitly to keep the old behaviour.
* useHttps(), useSerialization(), mapFeatures(),
  MeghSocketIo, DuplicateRouteException, MeghRouter.mapRoute(),
  MeghRouter.registerMiddleware(), CreateSwaggerObjectSchema and
  GetObjectSchema are removed. They did nothing or duplicated another
  API. Use generateClassSchema in place of the schema aliases. The
  startup line is now a pino log entry instead of console.log.


## [0.5.5](https://github.com/meghjs/megh/compare/v0.5.4...v0.5.5) (2026-11-12)

* feat(core)!: one pipeline order, and complete inline routes ([e4aa8fa](https://github.com/meghjs/megh/commit/e4aa8fa0f664869232392a61b1498ba97444b285))

### Bug Fixes

* **core:** respect the declared type when casting path and query values ([dcebb02](https://github.com/meghjs/megh/commit/dcebb02ec626ff6d870f2400e00f159410bf23b1))
* **core:** runtime bugs from the 1.0 checklist ([255cc5d](https://github.com/meghjs/megh/commit/255cc5d688eeaa858c26b17e75946578ac296a75))

### Features

* **core:** compiled DTO validation and Megh's own validation decorators ([7415c00](https://github.com/meghjs/megh/commit/7415c00710bf6a631053140b7111a1b957db023a))
* **core:** health endpoints and request IDs ([fe01391](https://github.com/meghjs/megh/commit/fe01391d7e501560c65598df07ff685cbb2276a2))
* **core:** pluggable error handling with exception filters ([2e0c317](https://github.com/meghjs/megh/commit/2e0c317c071cd882236062ad09bd6dcad453a862))

### BREAKING CHANGES

* @UseMiddleware runs before authentication and
  @Authorized, so it can no longer read request.user.



## [0.5.4](https://github.com/meghjs/megh/compare/v0.5.3...v0.5.4) (2026-11-09)

### Bug Fixes

* **cli:** generate SQL Server-safe foreign keys ([a5712ac](https://github.com/meghjs/megh/commit/a5712ac1677e7bdcda6b5a2555dbf64d99c032ce))
* **openapi:** document @Query() parameters ([30d6a42](https://github.com/meghjs/megh/commit/30d6a42050a02dc823623948620d53f22ed442cf))

### Features

* **cli:** scaffold tables, domains, auth and RBAC from templates ([4817b02](https://github.com/meghjs/megh/commit/4817b022189b0bbea1c093f9cddf38655ad106ed))


## [0.5.3](https://github.com/meghjs/megh/compare/v0.5.2...v0.5.3) (2026-11-08)

### Bug Fixes

* **orm:** return inserted rows with OUTPUT on SQL Server ([2751a28](https://github.com/meghjs/megh/commit/2751a28b73b934b3475250c9488efbbbf0f2aa0c))
* **orm:** show the real SQL Server error when a transaction is aborted ([53c7e5b](https://github.com/meghjs/megh/commit/53c7e5bc91e4a9ee54ea13b4a1bc12b94f8b9fa7))
* **orm:** SQL Server inserts and column drops, plus a cross-database REST suite ([df9c175](https://github.com/meghjs/megh/commit/df9c175fbb1f24f281e966fc76a0b29f41b3ce68))

### Features

* **cli:** add update:model to sync a model with alter-table migrations ([09f43b8](https://github.com/meghjs/megh/commit/09f43b811086c18f4bd9e0b2cddacabba4d4277f))
* **cli:** document generated resources' responses; name nullable column types ([374fd2d](https://github.com/meghjs/megh/commit/374fd2d41c5b32a70319db0046342fc6231cec17))
* **cli:** make:factory with Faker values per column ([24cffde](https://github.com/meghjs/megh/commit/24cffdee82843960188f5cb20ef3ae626ab830b6))
* **cli:** make:seeder, db:seed and migrate --seed ([589ade5](https://github.com/meghjs/megh/commit/589ade5d9a0df24e9fc942f63ee6903d6503ef98))
* **openapi:** typed options and responses from DTOs and models ([fdf954f](https://github.com/meghjs/megh/commit/fdf954ff370ee78f0f93ac0594c567673c70cbaf))
* **orm:** model factories with Faker ([0886f4e](https://github.com/meghjs/megh/commit/0886f4e3fbdba95ca95671909ff424bd0654c7a1))
* **orm:** seeders with defineSeeder and a Seeders runner ([5e02c0f](https://github.com/meghjs/megh/commit/5e02c0f73422ff95ac62184ba25db9061d10269d))
* **orm:** type relation fields with the related model ([eb1f85d](https://github.com/meghjs/megh/commit/eb1f85d7bb842186c8ac8ad226e91e25254ec903))


## [0.5.2](https://github.com/meghjs/megh/compare/v0.5.1...v0.5.2) (2026-11-08)

### Bug Fixes

* **core:** resolve class middleware from @UseMiddleware through DI ([6896d9a](https://github.com/meghjs/megh/commit/6896d9aa9bebf5f334d55fe7bbf631151150f3b8))
* **orm:** page queries with top/offset-fetch on SQL Server ([e9b308b](https://github.com/meghjs/megh/commit/e9b308b9591c19489f32146cc85638845df206e1))


## [0.5.1](https://github.com/meghjs/megh/compare/v0.5.0...v0.5.1) (2026-11-08)

### Bug Fixes

* **core:** use the current Megh favicon in Swagger UI ([cf8bbcc](https://github.com/meghjs/megh/commit/cf8bbccb9721dc4ffd601e3b285f6a15a87dd7d7))
* derive resource routes from singularized names ([c30961a](https://github.com/meghjs/megh/commit/c30961afa8b05f6759213ea19effa56ce97668e8))

### Features

* **cli:** add make:resource and generate Megh ORM models from migrations ([9872959](https://github.com/meghjs/megh/commit/9872959a4fca8c3b5ee5faa72eb697e58642150a))
* **core:** extend the ORM query builder and models ([e2448fe](https://github.com/meghjs/megh/commit/e2448fe37bd6662477bcd20448f6fd90385039ca))
* **core:** inject() for field initializers, tokens and optional services ([9f55a7c](https://github.com/meghjs/megh/commit/9f55a7c8c5ec28da08c35f5e0344051bbd4cb5b8))
* **core:** MeghORM connects itself, decorators and a schema builder ([e351486](https://github.com/meghjs/megh/commit/e35148688ad6ca04b797e5cc24068e7ff374a0e2))
* **core:** replace typedi with Megh's own DI container ([82a8743](https://github.com/meghjs/megh/commit/82a87430ab689e06307368f2ff208f4a90cecd87))
* **core:** show the Megh logo and favicon in Swagger UI ([eff092e](https://github.com/meghjs/megh/commit/eff092eefdf8652799d3e123b82611dc7d9b6771))
* **orm:** DB query builder, decorator models from make:model, ORM in megh new ([d810a09](https://github.com/meghjs/megh/commit/d810a09bc617acbd3e50cc3ed41130996f419805))
* **orm:** map model properties to column names ([9cbebce](https://github.com/meghjs/megh/commit/9cbebce7ba369a123b3b755902e78769c66608a0))
* **rename:** rename Models (ORM) to MeghORM ([ac3369f](https://github.com/meghjs/megh/commit/ac3369f4244eb35fdbda0f86a30e1f4061db0f82))


# [0.5.0](https://github.com/meghjs/megh/compare/v0.4.1...v0.5.0) (2026-11-01)

* refactor!: rename Avleon to Megh ([e4239e0](https://github.com/meghjs/megh/commit/e4239e0b838b78115df655ccf8a25a5cb4c0c27a))

### BREAKING CHANGES

* install @meghjs/core, @meghjs/cli and @meghjs/data in
  place of the [@avleon](https://github.com/avleon) packages. Avleon.createApplication() is now
  Megh.createApplication() and every Avleon* export is renamed to Megh*.
  The CLI command is megh, the package.json config key is "megh" (was
  "avleon"), plugins declare "megh": { "plugin" }, the generated types
  file is megh-env.d.ts, AVLEON_QUEUE_DRIVER and AVLEON_SKIP_INSTALL are
  MEGH_QUEUE_DRIVER and MEGH_SKIP_INSTALL, MEGH_KNEX_DB replaces
  AVLEON_KNEX_DB, and the OpenAPI extension is x-megh-request-body.


## [0.4.1](https://github.com/avleonjs/avleon/compare/v0.4.0...v0.4.1) (2026-10-31)

### Bug Fixes

* **core:** document request bodies in the generated OpenAPI spec ([ab9ad42](https://github.com/avleonjs/avleon/commit/ab9ad42646780d76c1ca73d8c9dec2eebf4af47d))

### Features

* **cli:** add make:migration and migrate commands ([0fd29c5](https://github.com/avleonjs/avleon/commit/0fd29c5a02596fb756df364cf3b0de2fa95c668a))
* **core:** add type-safe models and migrations on top of Kysely ([c81dc88](https://github.com/avleonjs/avleon/commit/c81dc8820cd9b9422aa109b3dc176f19ddb919fc))


# [0.4.0](https://github.com/avleonjs/avleon/compare/v0.3.0...v0.4.0) (2026-10-30)

* feat!: add a plugin system and move TypeORM and Knex into @avleon/data ([ec444bc](https://github.com/avleonjs/avleon/commit/ec444bc2e97a0686f15c36805edac4cf2e8691e8))
* test!: replace jest with vitest ([ddff510](https://github.com/avleonjs/avleon/commit/ddff51057108b48084ef259c1cd82d6520429dd4))
* fix(core)!: upgrade dependencies with known vulnerabilities ([6a2781f](https://github.com/avleonjs/avleon/commit/6a2781f47143c00a96825f753d2122e16355754a))

### Features

* **cli:** scaffold @avleon/data for database projects ([9858bc9](https://github.com/avleonjs/avleon/commit/9858bc9d995cd8a7f9a2f09cc486d6c0435afb19))

### BREAKING CHANGES

* core no longer exports MockDB, which called the global
  jest.fn() and only worked under Jest. Projects generated by `avleon new`
  use Vitest; existing projects are unaffected.
* core's optional peer ranges move from @fastify/static
  ^8.0.0 to ^10.1.2 and from @fastify/swagger-ui ^5.0.0 to ^6.1.2. Every
  8.x and 9.x release of @fastify/static is vulnerable to path traversal.
  Apps that use static files or Swagger UI must upgrade those plugins.
* useTypeORM, useKnex, InjectRepository, KnexDB,
  AvleonRepository and the other database APIs move from @avleon/core to
  @avleon/data; install it to keep using them. useDatasource(), the
  dataSourceOptions app option, TestAppOptions.dataSource and the unused
  KnexHooks types are removed. AvleonContainer exposes only get, set, has
  and reset, and @Utility()/@Helper() no longer take typedi options.
