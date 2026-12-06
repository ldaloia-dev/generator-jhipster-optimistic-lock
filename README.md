# generator-jhipster-optimistic-lock

> JHipster blueprint that adds optimistic locking (`@Version`) to the generated SQL (JPA, R2DBC), MongoDB and Neo4j entities

[![NPM version][npm-image]][npm-url]
[![Generator][github-generator-image]][github-generator-url]
[![Samples][github-samples-image]][github-samples-url]

# Introduction

This is a [JHipster](https://www.jhipster.tech/) blueprint. For the selected entities of a JPA application it generates the changes below;
R2DBC, MongoDB and Neo4j applications get the same REST behavior with the differences listed in [Supported applications](#supported-applications).

| Layer             | Change                                                                                                                                                      |
| ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Entity            | `@Version @Column(name = "version", nullable = false) private Integer version;` with getter and setter                                                      |
| Liquibase         | dedicated changelog `<date>_added_entity_lock_<Entity>.xml` adding the `version` column (`integer`, not null, default `0`)                                  |
| DTO / MapStruct   | `version` property in the DTO, mapped by MapStruct by name in both directions                                                                               |
| REST `PUT`        | `version` required: `400 Bad Request` (`error.versionnull`) when missing, `409 Conflict` (`error.concurrencyFailure`) when it does not match the stored one |
| REST `PATCH`      | `version` optional: when sent and stale, `409 Conflict` (`error.concurrencyFailure`)                                                                        |
| Service/resource  | `saveAndFlush` on update, so the response contains the incremented version                                                                                  |
| Angular           | `version` in the entity model and kept in the update form, so it is sent back on save                                                                       |
| i18n              | `error.versionnull` translation in `global.json`                                                                                                            |
| Integration tests | the generated `<Entity>ResourceIT` deletes the inserted entity by id (its version is stale after an update)                                                 |

The `409 Conflict` response is produced by JHipster's own `ExceptionTranslator`, which maps any `ConcurrencyFailureException`
(Hibernate's `ObjectOptimisticLockingFailureException` and Spring's `OptimisticLockingFailureException` included) to `409` with the `error.concurrencyFailure` message, already translated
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
mapper templates as long as they keep JHipster's fragment sections.

## Supported applications

- SQL databases, imperative (Spring Data JPA) and reactive (Spring Data R2DBC).
- MongoDB and Neo4j, imperative and reactive.
- Cassandra and Couchbase are ignored: Cassandra cannot initialize the version of the existing rows with a single statement and checks it through
  lightweight transactions, Couchbase maps `@Version` to the document CAS, a 64-bit value that JavaScript clients cannot send back exactly.
- Reactive applications get Spring Data's `@org.springframework.data.annotation.Version` with `@Column("version")` and the same Liquibase changelog.
  Spring Data R2DBC increments the version and checks it on update, so `save` is used as is (no `saveAndFlush`), and a stale `PATCH` raises Spring's
  `OptimisticLockingFailureException`, translated to `409 Conflict` like the JPA one.
- MongoDB applications get `@org.springframework.data.annotation.Version` with `@Field("version")`. Instead of a Liquibase changelog, a Mongock
  change unit `config/dbmigrations/OptimisticLock<Entity>Migration.java` sets `version` to `0` on the existing documents that have none, otherwise
  Spring Data would consider them new and insert them again on update. As with R2DBC, `save` is used as is and a stale `PATCH` raises
  `OptimisticLockingFailureException`.
- Neo4j applications get `@org.springframework.data.annotation.Version` with `@Property("version")` and a neo4j-migrations Java migration
  `config/neo4j/V<date>__OptimisticLock<Entity>.java` that sets `version` to `0` on the existing nodes that have none.
- The built-in `User` entity, embedded entities and entities with an existing `version` field are skipped (with a warning for the latter).
- Client: the server side works with every client; Angular needs the model/form change applied by the blueprint.
  React and Vue already send back every property of the loaded entity.

# Prerequisites

As this is a [JHipster](https://www.jhipster.tech/) blueprint, we expect you have JHipster basic knowledge:

- [JHipster](https://www.jhipster.tech/)

## Compatibility

| Blueprint | JHipster | Node.js                  | Java |
| --------- | -------- | ------------------------ | ---- |
| 0.1       | 9.4.0    | ^22.18.0 \|\| >= 24.11.0 | 21   |
| 0.2       | 9.5.0    | ^22.18.0 \|\| >= 24.11.0 | 21   |

| Blueprint | Supported databases                                          |
| --------- | ------------------------------------------------------------ |
| 0.1       | SQL (JPA)                                                    |
| 0.2       | SQL (JPA, R2DBC), MongoDB and Neo4j, imperative and reactive |

JHipster 9.5.0 pins `mongo:8.3.17`, which refuses to start on Linux kernels 6.19 and newer
([SERVER-121912](https://jira.mongodb.org/browse/SERVER-121912)). This does not depend on the blueprint: on such hosts use another MongoDB image
in `src/main/docker/mongodb.yml` and `src/test/java/**/config/MongoDbTestContainer.java` (the samples workflow uses `mongo:8.0`).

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

## Liquibase changelog

The column is **not** added to JHipster's `<changelogDate>_added_entity_<Entity>.xml` changeset. Every locked entity gets its own changelog,
included in the incremental section of `master.xml` (after the changelogs creating the tables and their constraints):

```xml
<!-- src/main/resources/config/liquibase/changelog/20261202013850_added_entity_lock_Invoice.xml -->
<changeSet id="20261202013850-optimistic-lock-invoice" author="jhipster">
  <preConditions onFail="MARK_RAN">
    <not>
      <columnExists tableName="invoice" columnName="version" />
    </not>
  </preConditions>
  <addColumn tableName="invoice">
    <column name="version" type="integer" defaultValueNumeric="0">
      <constraints nullable="false" />
    </column>
  </addColumn>
</changeSet>
```

- **New entities**: the table is created by JHipster's changelog, then the column is added by this one.
- **Existing entities and databases**: JHipster's changeset is untouched, so its checksum stays valid; the new changeset adds the column and
  sets `0` on the existing rows. It works with and without JHipster's `incrementalChangelog`.
- The date is generated once and saved in the entity configuration (`.jhipster/Invoice.json`), so regenerations rewrite the same file:

  ```json
  {
    "annotations": {
      "optimisticLock": true,
      "optimisticLockChangelogDate": "20261202013850"
    }
  }
  ```

- Removing `@OptimisticLock` later stops generating the changelog and the `@Version` field, but does not drop the column: add a `dropColumn`
  changeset if needed.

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
