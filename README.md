# generator-jhipster-optimistic-lock

> JHipster blueprint that adds JPA optimistic locking (`@Version`) to the generated SQL entities

[![NPM version][npm-image]][npm-url]
[![Generator][github-generator-image]][github-generator-url]
[![Samples][github-samples-image]][github-samples-url]

# Introduction

This is a [JHipster](https://www.jhipster.tech/) blueprint. For the selected entities it generates:

| Layer             | Change                                                                                                                                                      |
| ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Entity            | `@Version @Column(name = "version", nullable = false) private Integer version;` with getter and setter                                                      |
| Liquibase         | `version` column (`integer`, not null, default `0`) in the entity changelog                                                                                 |
| DTO / MapStruct   | `version` property in the DTO, mapped by MapStruct by name in both directions                                                                               |
| REST `PUT`        | `version` required: `400 Bad Request` (`error.versionnull`) when missing, `409 Conflict` (`error.concurrencyFailure`) when it does not match the stored one |
| REST `PATCH`      | `version` optional: when sent and stale, `409 Conflict` (`error.concurrencyFailure`)                                                                        |
| Service/resource  | `saveAndFlush` on update, so the response contains the incremented version                                                                                  |
| Angular           | `version` in the entity model and kept in the update form, so it is sent back on save                                                                       |
| i18n              | `error.versionnull` translation in `global.json`                                                                                                            |
| Integration tests | the generated `<Entity>ResourceIT` deletes the inserted entity by id (its version is stale after an update)                                                 |

The `409 Conflict` response is produced by JHipster's own `ExceptionTranslator`, which maps any `ConcurrencyFailureException`
(Hibernate's `ObjectOptimisticLockingFailureException` included) to `409` with the `error.concurrencyFailure` message, already translated
in every JHipster language:

```json
{
  "type": "https://www.jhipster.tech/problem/problem-with-message",
  "title": "Conflict",
  "status": 409,
  "message": "error.concurrencyFailure"
}
```

## Compatibility with other blueprints

The blueprint does **not** replace JHipster templates. The field is added through a fragment
(`_persistClass_.java.jhi.optimistic_lock`, sections `classAdditionalFieldsSection` and `classAdditionalFieldsMethodsSection`) merged into
JHipster's entity root template, and the other changes edit the generated files. It can be combined with blueprints that replace the entity, DTO or
mapper templates (e.g. [generator-jhipster-lombok](https://github.com/ldaloia-dev/generator-jhipster-lombok)) as long as they keep JHipster's
fragment sections; with a Lombok DTO only the field is added and Lombok generates the accessors.

## Supported applications

- SQL databases with Spring Data JPA (imperative). Reactive (R2DBC) applications, MongoDB, Cassandra, Couchbase and Neo4j are ignored.
- The built-in `User` entity, embedded entities and entities with an existing `version` field are skipped (with a warning for the latter).
- Client: the server side works with every client; Angular needs the model/form change applied by the blueprint.
  React and Vue already send back every property of the loaded entity.

# Prerequisites

As this is a [JHipster](https://www.jhipster.tech/) blueprint, we expect you have JHipster basic knowledge:

- [JHipster](https://www.jhipster.tech/)

## Compatibility

| Blueprint | JHipster | Node.js                  | Java |
| --------- | -------- | ------------------------ | ---- |
| 0.x       | 9.4.0    | ^22.18.0 \|\| >= 24.11.0 | 21   |

# Installation

```bash
npm install -g generator-jhipster-optimistic-lock
```

# Usage

```bash
jhipster-optimistic-lock
```

or, with the global JHipster CLI:

```bash
jhipster --blueprints optimistic-lock
```

## Selecting the entities

By default optimistic locking is **opt-in**: only entities annotated with `@OptimisticLock` in JDL are changed.

```jdl
@OptimisticLock
entity Invoice {
  number String required
}

entity Country {
  name String required
}
```

The annotation is stored in `.jhipster/Invoice.json`:

```json
{
  "annotations": {
    "optimisticLock": true
  }
}
```

To lock **every** SQL entity, enable `optimisticLockAllEntities`; `@OptimisticLock(false)` then excludes an entity.

| Option                 | CLI                              | JDL `config`                     | Default |
| ---------------------- | -------------------------------- | -------------------------------- | ------- |
| Lock every SQL entity  | `--optimistic-lock-all-entities` | `optimisticLockAllEntities true` | `false` |
| Per entity (opt-in)    | -                                | `@OptimisticLock`                | -       |
| Per entity (exclusion) | -                                | `@OptimisticLock(false)`         | -       |

The option is saved in `.yo-rc.json` (`"optimisticLockAllEntities": true`), so regenerations keep it.

```jdl
application {
  config {
    baseName store
    blueprints [generator-jhipster-optimistic-lock]
    optimisticLockAllEntities true
  }
  entities *
}

@OptimisticLock(false)
entity AuditEntry {
  message String
}
```

## REST clients

Send back the `version` received from the server:

```http
PUT /api/invoices/1001
{ "id": 1001, "number": "INV-1", "version": 3 }
```

- same version as the database: `200 OK`, the response contains `"version": 4`;
- older version (somebody else updated the entity): `409 Conflict`, reload the entity and retry;
- no version: `400 Bad Request` (`error.versionnull`).

`PATCH` checks the version only when the request contains it.

## Existing applications

The column is added to the entity's `added_entity` changelog, like any other field. On a database where that changelog already ran,
regenerating changes its checksum: add the column with a new changeset instead (or use JHipster's incremental changelog), for example:

```xml
<changeSet id="20260101000000-add-version-invoice" author="me">
  <addColumn tableName="invoice">
    <column name="version" type="integer" defaultValueNumeric="0">
      <constraints nullable="false" />
    </column>
  </addColumn>
</changeSet>
```

# Development

```bash
npm install
npm test
```

Generate and build a sample (see [RELEASE.md](RELEASE.md)):

```bash
mkdir -p /tmp/optimistic-lock-sample && cd /tmp/optimistic-lock-sample
<path-to-blueprint>/cli/cli.cjs generate-sample sample-maven-app --skip-jhipster-dependencies --skip-install
./mvnw -ntp -P-webapp verify
```

## Pre-release

To use an unreleased version, install it using git.

```bash
npm install -g ldaloia-dev/generator-jhipster-optimistic-lock#main
jhipster --blueprints optimistic-lock --skip-jhipster-dependencies
```

[npm-image]: https://img.shields.io/npm/v/generator-jhipster-optimistic-lock.svg
[npm-url]: https://npmjs.org/package/generator-jhipster-optimistic-lock
[github-generator-image]: https://github.com/ldaloia-dev/generator-jhipster-optimistic-lock/actions/workflows/generator.yml/badge.svg
[github-generator-url]: https://github.com/ldaloia-dev/generator-jhipster-optimistic-lock/actions/workflows/generator.yml
[github-samples-image]: https://github.com/ldaloia-dev/generator-jhipster-optimistic-lock/actions/workflows/samples.yml/badge.svg
[github-samples-url]: https://github.com/ldaloia-dev/generator-jhipster-optimistic-lock/actions/workflows/samples.yml
