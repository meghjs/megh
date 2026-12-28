# Change Log

All notable changes to this project will be documented in this file.
See [Conventional Commits](https://conventionalcommits.org) for commit guidelines.

# [0.11.0-next.3](https://github.com/meghjs/megh/compare/v0.11.0-next.2...v0.11.0-next.3) (2026-12-28)

Adds the changes from 0.10.4 and 0.10.5.

In 0.11, the new `sc:auth` routes use camelCase JSON, such as `refreshToken`.

### Bug Fixes

* **cli:** say that the install in megh new can take a minute ([c014629](https://github.com/meghjs/megh/commit/c0146296f5adfa7c133a8f8b30e6074346874312))

### Features

* **cli:** refresh tokens, password reset and email verification in sc:auth ([2b71c4f](https://github.com/meghjs/megh/commit/2b71c4fee972513cf0377639b906550206513a9f)), closes [#254](https://github.com/meghjs/megh/issues/254) [#295](https://github.com/meghjs/megh/issues/295)
* **cli:** turn on strict in new apps and type-check their tests ([c99f8b1](https://github.com/meghjs/megh/commit/c99f8b1bb4a2a2d947675ad6d58399c3fc601782)), closes [#270](https://github.com/meghjs/megh/issues/270)

# [0.11.0-next.2](https://github.com/meghjs/megh/compare/v0.11.0-next.1...v0.11.0-next.2) (2026-12-27)

* feat(cli)!: camelCase auth JSON, plural controllers and single quotes ([b2d6d15](https://github.com/meghjs/megh/commit/b2d6d1542f95d051f8a32354463d2c05beaab2f2)), closes [#279](https://github.com/meghjs/megh/issues/279)
* feat(orm)!: columnNaming, with snake_case columns by default ([eba7553](https://github.com/meghjs/megh/commit/eba755310c944116a7020f6854b8bc593577abfb)), closes [#279](https://github.com/meghjs/megh/issues/279)
* feat(cli)!: noun:verb commands and one meaning per short flag ([3c0cc3c](https://github.com/meghjs/megh/commit/3c0cc3c5cfd62dfeff92b564dbc420fe78882ffa)), closes [#279](https://github.com/meghjs/megh/issues/279)
* feat(core)!: read REDIS_URL, MAIL_* and APP_NAME without the MEGH_ prefix ([7c88414](https://github.com/meghjs/megh/commit/7c884143126b3f30dcad6be2ff2d4090449502f8)), closes [#279](https://github.com/meghjs/megh/issues/279)
* feat(core)!: consistent names for core exports and errors ([c46e6a3](https://github.com/meghjs/megh/commit/c46e6a35f8db8eaa5bcf2cb726f09109cc6864ee)), closes [#279](https://github.com/meghjs/megh/issues/279)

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



## [0.10.4](https://github.com/meghjs/megh/compare/v0.10.3...v0.10.4) (2026-12-27)

### Bug Fixes

* **cli:** say that the install in megh new can take a minute ([c014629](https://github.com/meghjs/megh/commit/c0146296f5adfa7c133a8f8b30e6074346874312))



## [0.10.3](https://github.com/meghjs/megh/compare/v0.10.2...v0.10.3) (2026-12-26)

### Features

* **cli,core:** send security headers in new apps ([7609dfe](https://github.com/meghjs/megh/commit/7609dfe9b0ae49d08773630eb17377be50b09f79)), closes [#252](https://github.com/meghjs/megh/issues/252)



## [0.10.2](https://github.com/meghjs/megh/compare/v0.10.1...v0.10.2) (2026-12-22)

### Bug Fixes

* **cli:** accept a file path in make:test ([aea3a1d](https://github.com/meghjs/megh/commit/aea3a1d306cf0d32026411ecb42f837685261515)), closes [#267](https://github.com/meghjs/megh/issues/267)
* **cli:** create apps with Vitest 5 and the CLI as a dev dependency ([0f5a156](https://github.com/meghjs/megh/commit/0f5a156dfd31fe62809fa372e64a3f9bda3d6c9b)), closes [#251](https://github.com/meghjs/megh/issues/251)
* **cli:** generate relations for foreign keys and correct the templates ([f46b924](https://github.com/meghjs/megh/commit/f46b92449da8763991f5b61d66268fa1e5cd9ffc)), closes [#259](https://github.com/meghjs/megh/issues/259)
* **cli:** install sc:auth's packages and register make:resource's controller ([8151bc2](https://github.com/meghjs/megh/commit/8151bc275aa22d8199e17b9d4dec378608d4fd6a)), closes [#253](https://github.com/meghjs/megh/issues/253)
* **cli:** keep megh-env.d.ts in line with the installed plugins ([988e53e](https://github.com/meghjs/megh/commit/988e53e6cb36ef225b68034b18b9bfbd5fc365a7)), closes [#265](https://github.com/meghjs/megh/issues/265)
* **cli:** show full paths and duplicates in route:list ([656b8e0](https://github.com/meghjs/megh/commit/656b8e020f92d190c8d0c42f6f55df053ad0914c)), closes [#266](https://github.com/meghjs/megh/issues/266)
* **oauth:** start without a provider's keys in development and tests ([e51fd9e](https://github.com/meghjs/megh/commit/e51fd9eae3bdcd4a34a81b83dc049d05d0e9e347)), closes [#268](https://github.com/meghjs/megh/issues/268)

### Features

* **cli:** add make:notification, make:gate and make:policy ([cf61be5](https://github.com/meghjs/megh/commit/cf61be50d4a227a7aef44f9663cac0c6cdb0fa65)), closes [#269](https://github.com/meghjs/megh/issues/269)


## [0.10.1](https://github.com/meghjs/megh/compare/v0.10.0...v0.10.1) (2026-12-18)

### Bug Fixes

* **cli:** protect generated resource controllers ([0d4fb76](https://github.com/meghjs/megh/commit/0d4fb76df2e005038600dd36b6ca0e1705a7d679))
* **cli:** rate-limit the login and register routes sc:auth generates ([bbc9a5d](https://github.com/meghjs/megh/commit/bbc9a5da7a740c38ab1ace4df2bee8ae092df229))


# [0.10.0](https://github.com/meghjs/megh/compare/v0.10.0-next.3...v0.10.0) (2026-12-14)

* feat(core)!: rename registerFastifyPlugin to useFastifyPlugin, accept an array ([0044e8e](https://github.com/meghjs/megh/commit/0044e8e3acf74b952fc8a4ff4090f169cff7961b))

### BREAKING CHANGES

* app.registerFastifyPlugin() is removed. Use
  app.useFastifyPlugin(); the arguments are the same.



# [0.10.0-next.3](https://github.com/meghjs/megh/compare/v0.10.0-next.2...v0.10.0-next.3) (2026-12-12)

### Features

* **cli:** scaffold:auth --social for sign-in with Google, GitHub and others ([afd29be](https://github.com/meghjs/megh/commit/afd29befee01130116a22aeff64619001861c650))


# [0.10.0-next.2](https://github.com/meghjs/megh/compare/v0.10.0-next.1...v0.10.0-next.2) (2026-12-12)

* feat(core)!: load the Redis, RabbitMQ and BullMQ drivers as optional peers ([52f83b1](https://github.com/meghjs/megh/commit/52f83b1811becffe19bc9f51de04b7d9ca12bed7))

### Features

* **cli:** confirm megh new choices, ask the app type, add ai/mcp/assistant features ([9afe21d](https://github.com/meghjs/megh/commit/9afe21d38de8ef6786565c76cf336fb38bad6691))
* **cli:** generate @meghjs/orm imports, migrate through it, and upgrade apps to 0.10 ([ac86cb0](https://github.com/meghjs/megh/commit/ac86cb0a16c0b63ef582d586f7d6e031a9920bfe))

### BREAKING CHANGES

* apps on the redis or rabbitmq transports must install
  their driver: npm install bullmq @redis/client (redis), or
  npm install amqplib (rabbitmq). Without it, using the transport throws an
  error naming the install command.



# [0.10.0-next.1](https://github.com/meghjs/megh/compare/v0.10.0-next.0...v0.10.0-next.1) (2026-12-11)

### Bug Fixes

* load ESM user modules once and explain ESM setup problems ([bb24be6](https://github.com/meghjs/megh/commit/bb24be6f37c4278880ce4f57b9de8230f0654726))

### Features

* add ESM and CommonJS support with module choice in megh new ([99dc51a](https://github.com/meghjs/megh/commit/99dc51a70bd2c4a2b906deeab3325ad1de54f6f7))
* add Kafka messaging transport ([2517d2b](https://github.com/meghjs/megh/commit/2517d2b57379944c752a2b79eb1ab53d477af34e))



# [0.10.0-next.0](https://github.com/meghjs/megh/compare/v0.9.0...v0.10.0-next.0) (2026-12-11)

### Features

* update auth model, gates, CLI templates, and docs ([78a9bbf](https://github.com/meghjs/megh/commit/78a9bbf803c5daeafa8b410d19b291069842683a))



# [0.9.0](https://github.com/meghjs/megh/compare/v0.9.0-next.0...v0.9.0) (2026-12-10)

**Note:** Version bump only for package @meghjs/cli






# [0.9.0-next.0](https://github.com/meghjs/megh/compare/v0.8.0...v0.9.0-next.0) (2026-12-10)

* feat(cli)!: compile megh serve output to .megh/build ([6460520](https://github.com/meghjs/megh/commit/64605200da91edfe454c0bbe50dfd46950293843)), closes [#119](https://github.com/meghjs/megh/issues/119)

### Bug Fixes

* **cli:** make the project tsconfig build on TypeScript 6 ([00c99f6](https://github.com/meghjs/megh/commit/00c99f64be86985ce2604d9e30e1252764ff1312))
* **cli:** scaffold Vitest 4.0 so new projects install on npm 10 ([d3d474a](https://github.com/meghjs/megh/commit/d3d474a8b52c6e8fb2a980366f283e0df2eb2258)), closes [npm/cli#9787](https://github.com/npm/cli/issues/9787) [#206](https://github.com/meghjs/megh/issues/206)

### Features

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
* **monit:** Megh logo, icon buttons and log download ([da22b41](https://github.com/meghjs/megh/commit/da22b41fa19b4df1434d6f97f27ee1033a26b4f1))
* **monitor:** request traces with a waterfall in megh monit ([ffa0733](https://github.com/meghjs/megh/commit/ffa073321ae3651a97a23283033c2ee52164c571))

### BREAKING CHANGES

* megh serve no longer writes to dist/; it compiles into
  .megh/build. Add .megh/ to .gitignore (and .dockerignore). megh.entry
  pointing into dist/ keeps working under megh serve. Anything that relied
  on dist/ holding the dev build must run megh build first or read
  MEGH_BUILD_DIR.


# [0.8.0](https://github.com/meghjs/megh/compare/v0.7.3...v0.8.0) (2026-12-03)

* feat!: rename @ApiController to @Controller ([9202926](https://github.com/meghjs/megh/commit/9202926b844de1f84b5ffd3c7748e6f751cd198a))

### Bug Fixes

* **cli:** read Windows install paths the same on every platform ([03fae55](https://github.com/meghjs/megh/commit/03fae552401b6aaaeb50c15f90f16259dd9c184c))

### Features

* add app.useMonitor() and megh monit, a live dashboard ([2c2b99d](https://github.com/meghjs/megh/commit/2c2b99da0c85ce78bb794ed7164d71686b39fb30))
* **cli:** add make:agent ([6511601](https://github.com/meghjs/megh/commit/651160180ef661bf713c67b199b916da35a1631a))
* **cli:** add make:hash and hash scaffold:auth passwords with core's Hash ([bdc60e3](https://github.com/meghjs/megh/commit/bdc60e341612e76c5daa060c70a5ab8e9d36870d))
* **cli:** add megh upgrade, megh self-update and a doctor update notice ([51a4d64](https://github.com/meghjs/megh/commit/51a4d64a20c9b218ad69d81e6df13c95c060bd76)), closes [megh-upgrade](https://github.com/me/issues/upgrade)
* **cli:** Inertia.js projects, make:page and Vite in megh serve ([798dca2](https://github.com/meghjs/megh/commit/798dca2ea343cda858ee8d4d84c86ad37c365d00))
* **cli:** make:messaging and messaging:failed ([d2d74a7](https://github.com/meghjs/megh/commit/d2d74a751ba10c389256867a2bbc00bdfc713722))
* **cli:** megh add views|vite|inertia; browser code in frontend/ ([86c02b0](https://github.com/meghjs/megh/commit/86c02b07bbc399bcc6e810e34530f557c36496d5))
* **cli:** megh serve runs the Vite dev server for HMR ([aed91a5](https://github.com/meghjs/megh/commit/aed91a582bb6ff8a5a3806d0c1a9069219a998b3))
* **cli:** megh upgrade renames every @ApiController to @Controller ([c1927e3](https://github.com/meghjs/megh/commit/c1927e3ae0bcc65e5633812ada8eceb24dbed2ed)), closes [#194](https://github.com/meghjs/megh/issues/194)
* **core:** app.useVite() and [@vite](https://github.com/vite) for frontend builds ([4469b33](https://github.com/meghjs/megh/commit/4469b333bf572e3b992913b0b6d14a51188d3539))

### BREAKING CHANGES

* @ApiController is removed. Use @Controller, which takes the
  same arguments.



## [0.7.3](https://github.com/meghjs/megh/compare/v0.7.2...v0.7.3) (2026-11-27)

### Bug Fixes

* **cli:** approve pnpm build scripts in new projects ([ae14dbf](https://github.com/meghjs/megh/commit/ae14dbf1525c55035c1a2a00e8cefb242b55705b))



## [0.7.2](https://github.com/meghjs/megh/compare/v0.7.1...v0.7.2) (2026-11-24)

### Features

* AGENTS.md for new projects, llms.txt for the docs ([9a388c3](https://github.com/meghjs/megh/commit/9a388c39eb08573bf46eaf981ccd0a4dc0cb4046))
* **ai:** add @meghjs/ai with @Tool() LLM tools ([1aa19e4](https://github.com/meghjs/megh/commit/1aa19e4a6f2fa64d7e477641c45f87bc2147ad02)), closes [megh-add-ai-tools](https://github.com/me/issues/add-ai-tools)


## [0.7.1](https://github.com/meghjs/megh/compare/v0.7.0...v0.7.1) (2026-11-23)

### Features

* **core:** make class-validator and class-transformer optional ([6f1ba3f](https://github.com/meghjs/megh/commit/6f1ba3f09443beeec2e4405a806d90d1d6027791))

### BREAKING CHANGES

* **core:** IsArrayNotEmpty is now a Megh decorator, so a
  class-validator DTO that uses it fails at startup as a mixed DTO. Use
  class-validator's ArrayNotEmpty there.


# [0.7.0](https://github.com/meghjs/megh/compare/v0.6.5...v0.7.0) (2026-11-21)

### Features

* **cli:** add new --mvc and make:view ([a83c79d](https://github.com/meghjs/megh/commit/a83c79d6211c6c6d600109b9a731538493808b56))
* **cli:** new Megh CLI logo, shown only by --info ([63f27f7](https://github.com/meghjs/megh/commit/63f27f79d0498889409a54a657ef3f0628f54284))
* **core:** opt-in deny-by-default authorization with @Public() ([#142](https://github.com/meghjs/megh/issues/142)) ([55c2c64](https://github.com/meghjs/megh/commit/55c2c6483c88a51bba13244d293f4c5e405a76ff))



## [0.6.5](https://github.com/meghjs/megh/compare/v0.6.3...v0.6.5) (2026-11-17)

### Bug Fixes

* **cli:** alias @meghjs/core decorators that clash with a generated name ([e50bcad](https://github.com/meghjs/megh/commit/e50bcad6c42bade563268325f0a49746a9e0f93b))
* **cli:** megh doctor requires Node 22, like the packages ([6c3edb5](https://github.com/meghjs/megh/commit/6c3edb5dd8e8edb06b7bcefbc39ce494e1d22bc7)), closes [#101](https://github.com/meghjs/megh/issues/101)
* **cli:** run built migrations with megh migrate --compiled ([eadf1e7](https://github.com/meghjs/megh/commit/eadf1e71538bec53dfa59ae196128c854f11be0f)), closes [#107](https://github.com/meghjs/megh/issues/107)

### Features

* **cli:** generated unit tests, make:test, make:class and make:model --orm/--typeorm ([11a9ca6](https://github.com/meghjs/megh/commit/11a9ca6fbee8b688a4eb3a3e1968cbb29a03b0fe))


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

### Features

* **cli:** add make:mail and a mail feature for megh new ([cbfd672](https://github.com/meghjs/megh/commit/cbfd6722d32059c6f6716ab5f43399ed6faa3f48)), closes [#114](https://github.com/meghjs/megh/issues/114)
* **cli:** document generated resource services with JSDoc ([3368039](https://github.com/meghjs/megh/commit/3368039a1f03f29457a7468487dcae268d555bcd)), closes [#111](https://github.com/meghjs/megh/issues/111)
* **cli:** run git init in new projects ([a16a01c](https://github.com/meghjs/megh/commit/a16a01cbbd4c4bd12602a03dbac42518100137c2))



# [0.6.0](https://github.com/meghjs/megh/compare/v0.5.5...v0.6.0) (2026-11-12)

### Bug Fixes

* **cli:** keep NODE_ENV out of the scaffolded .env ([3294d86](https://github.com/meghjs/megh/commit/3294d86c7e50a93f241de7e9e5354243fb4f61c4)), closes [#103](https://github.com/meghjs/megh/issues/103)


## [0.5.5](https://github.com/meghjs/megh/compare/v0.5.4...v0.5.5) (2026-11-12)

**Note:** Version bump only for package @meghjs/cli






## [0.5.4](https://github.com/meghjs/megh/compare/v0.5.3...v0.5.4) (2026-11-09)

### Bug Fixes

* **cli:** generate SQL Server-safe foreign keys ([a5712ac](https://github.com/meghjs/megh/commit/a5712ac1677e7bdcda6b5a2555dbf64d99c032ce))

### Features

* **cli:** scaffold tables, domains, auth and RBAC from templates ([4817b02](https://github.com/meghjs/megh/commit/4817b022189b0bbea1c093f9cddf38655ad106ed))


## [0.5.3](https://github.com/meghjs/megh/compare/v0.5.2...v0.5.3) (2026-11-08)

### Features

* **cli:** add update:model to sync a model with alter-table migrations ([09f43b8](https://github.com/meghjs/megh/commit/09f43b811086c18f4bd9e0b2cddacabba4d4277f))
* **cli:** document generated resources' responses; name nullable column types ([374fd2d](https://github.com/meghjs/megh/commit/374fd2d41c5b32a70319db0046342fc6231cec17))
* **cli:** make:factory with Faker values per column ([24cffde](https://github.com/meghjs/megh/commit/24cffdee82843960188f5cb20ef3ae626ab830b6))
* **cli:** make:seeder, db:seed and migrate --seed ([589ade5](https://github.com/meghjs/megh/commit/589ade5d9a0df24e9fc942f63ee6903d6503ef98))


## [0.5.2](https://github.com/meghjs/megh/compare/v0.5.1...v0.5.2) (2026-11-08)

**Note:** Version bump only for package @meghjs/cli





## [0.5.1](https://github.com/meghjs/megh/compare/v0.5.0...v0.5.1) (2026-11-08)

### Bug Fixes

* derive resource routes from singularized names ([c30961a](https://github.com/meghjs/megh/commit/c30961afa8b05f6759213ea19effa56ce97668e8))

### Features

* **cli:** add make:resource and generate Megh ORM models from migrations ([9872959](https://github.com/meghjs/megh/commit/9872959a4fca8c3b5ee5faa72eb697e58642150a))
* **core:** MeghORM connects itself, decorators and a schema builder ([e351486](https://github.com/meghjs/megh/commit/e35148688ad6ca04b797e5cc24068e7ff374a0e2))
* **orm:** DB query builder, decorator models from make:model, ORM in megh new ([d810a09](https://github.com/meghjs/megh/commit/d810a09bc617acbd3e50cc3ed41130996f419805))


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

### Features

* **cli:** add make:migration and migrate commands ([0fd29c5](https://github.com/avleonjs/avleon/commit/0fd29c5a02596fb756df364cf3b0de2fa95c668a))


# [0.4.0](https://github.com/avleonjs/avleon/compare/v0.3.0...v0.4.0) (2026-10-30)

* test!: replace jest with vitest ([ddff510](https://github.com/avleonjs/avleon/commit/ddff51057108b48084ef259c1cd82d6520429dd4))

### Features

* **cli:** scaffold @avleon/data for database projects ([9858bc9](https://github.com/avleonjs/avleon/commit/9858bc9d995cd8a7f9a2f09cc486d6c0435afb19))

### BREAKING CHANGES

* core no longer exports MockDB, which called the global
  jest.fn() and only worked under Jest. Projects generated by `avleon new`
  use Vitest; existing projects are unaffected.
