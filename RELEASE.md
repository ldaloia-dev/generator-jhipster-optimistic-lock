# Release process

How a new version of `generator-jhipster-optimistic-lock` is prepared and published to npm.

Publishing is automated: the [Publish workflow](.github/workflows/publish.yml) runs when a **GitHub Release is published**,
runs the tests and **stages** the version on npm with `npm stage publish`, authenticated through npm **trusted publishing** (GitHub OIDC):
no npm token is stored in the repository. A staged version is not public until a maintainer approves it with 2FA (step 6).
Nobody runs `npm publish` from a local machine.

## Prerequisites

- Node.js `^22.18.0 || >= 24.11.0` (`nvm use 24`) and Java 21.
- Push rights on `main` in `ldaloia-dev/generator-jhipster-optimistic-lock`.
- Trusted publisher configured on npmjs.com (one-time setup): package `generator-jhipster-optimistic-lock` → Settings → Trusted Publisher →
  GitHub Actions, repository `ldaloia-dev/generator-jhipster-optimistic-lock`, workflow `publish.yml`. `npm stage publish` is always allowed;
  **publish directly** and **manage dist-tags** can stay disabled.
- 2FA enabled on the npm account of the maintainer who approves the release, and npm 11 locally (`npm stage --help` must work).

## Versioning

[Semantic Versioning](https://semver.org/):

- **major**: new JHipster major (e.g. 8 → 9), raised Node.js/Java requirements, removed options.
- **minor**: new options or features, JHipster minor upgrades without breaking changes.
- **patch**: fixes.

## 1. Upgrade JHipster (only when changing the JHipster version)

Work on a branch.

```bash
npm install --save-exact generator-jhipster@X.Y.Z
```

1. Update `engines` in `package.json` (`generator-jhipster` and, if JHipster raised them, `node`/`npm`).
2. Run the tests. The blueprint does not override JHipster templates: it adds an entity fragment and edits generated files
   (anchors: `update<Entity>(`, `.map(existing<Entity> -> {`, the `idnotfound` check, `<entity>Repository.save(`, the DTO primary key
   and its setter, the Angular model and form service, the `jhipster-needle-liquibase-add-incremental-changelog` needle of `master.xml`,
   the reactive `if (!exists)` / `return Mono.error(...)` check, the `config/dbmigrations` (Mongock) and `config/neo4j` (neo4j-migrations) packages).
   A failing assertion in `generators/spring-boot/generator.spec.ts` means one of these anchors changed upstream:
   update `generators/spring-boot/support/transforms.js` and its tests.
3. Update `jhipsterVersion` in `.yo-rc.json` and in `.blueprint/generate-sample/templates/samples/*/.yo-rc.json`.
4. Check Java/Node versions used by `.github/workflows/*.yml`.
5. Update the compatibility table in `README.md`.

## 2. Validate

```bash
npm ci
npm test
```

`npm test` runs Prettier, ESLint and Vitest (`pretest` + `test`). Snapshots are refreshed with `npm run update-snapshot`: review the diff before committing it.

Generate and build at least one sample app (each sample contains `OptimisticLockIT`):

```bash
mkdir -p /tmp/optimistic-lock-sample && cd /tmp/optimistic-lock-sample
<path-to-blueprint>/cli/cli.cjs generate-sample sample-maven-app --skip-jhipster-dependencies --skip-install
./mvnw -ntp -P-webapp verify
```

Available samples: `sample-maven-app` (Angular, `@OptimisticLock` annotations), `sample-gradle-app` (React, `optimisticLockAllEntities`),
`sample-reactive-app` (R2DBC), `sample-mongodb-app` (MongoDB) and `sample-neo4j-app` (Neo4j).
The [Verify Sample Projects](.github/workflows/samples.yml) workflow builds all of them on every pull request.

## 3. Merge to `main`

Open a pull request, wait for the **Generator** and **Verify Sample Projects** workflows to be green, then merge.

## 4. Bump the version and tag

From an up to date `main`, with a clean working tree:

```bash
git checkout main
git pull --ff-only origin main
npm version minor   # or major / patch, or an explicit version: npm version 1.0.0
```

`npm version` updates `package.json` and `package-lock.json`, creates the commit `X.Y.Z` and the tag `vX.Y.Z`.

```bash
git push origin main --follow-tags
```

## 5. Publish the GitHub Release

1. GitHub → **Releases** → **Draft a new release**.
2. Choose the tag `vX.Y.Z`, title `vX.Y.Z`.
3. Write the release notes (**Generate release notes** is a good starting point) using these sections when relevant:
   `Added`, `Changed`, `Deprecated`, `Removed`, `Fixed`, `Security`. Breaking changes and new requirements go first.
4. **Publish release**: this starts the Publish workflow, which stages `X.Y.Z` on npm.

## 6. Approve the staged version

GitHub → **Actions** → **Publish**: the run must be green (its log shows `staged with id <stage-id>`).
Then approve the staged version with the maintainer account, in one of these ways (both ask for 2FA):

- **npmjs.com**: open the `generator-jhipster-optimistic-lock` package page while logged in, find the staged `X.Y.Z` and approve it.
- **CLI**, from a machine logged in to npm (`npm login`):

```bash
npm stage list generator-jhipster-optimistic-lock
npm stage view <stage-id>       # optional: check version, tag and files
npm stage approve <stage-id>    # asks for 2FA and publishes the version
```

Reject a wrong staged version with `npm stage reject <stage-id>` (2FA): its version number can then be staged again.

## 7. Verify

- `npm view generator-jhipster-optimistic-lock version` shows `X.Y.Z`.
- Install the published version in a test app and generate once:

```bash
npm install -D generator-jhipster-optimistic-lock@X.Y.Z
npx jhipster-optimistic-lock --skip-install
```

## If publishing fails

- `401`/`403`/`404` from npm: check the trusted publisher on npmjs.com (repository, workflow file name `publish.yml`),
  then use **Re-run jobs** on the failed workflow run.
- Version already staged (the workflow was re-run): approve or reject the existing staged version with `npm stage list` / `approve` / `reject`.
- Tests failing in the workflow: fix on `main`, then release a new patch version. A version already published or staged on npm cannot be staged again.
- Wrong version published: `npm deprecate generator-jhipster-optimistic-lock@X.Y.Z "<reason>"` and release a new version. Avoid `npm unpublish`.
