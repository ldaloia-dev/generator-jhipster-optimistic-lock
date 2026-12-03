import { javaMainPackageTemplatesBlock } from 'generator-jhipster/generators/java/support';
import SpringBootGenerator from 'generator-jhipster/generators/spring-boot';

import {
  VERSION_FIELD,
  addPartialUpdateVersionCheck,
  addUpdateVersionRequiredCheck,
  addVersionToAngularFormService,
  addVersionToAngularModel,
  addVersionToDto,
  deleteInsertedEntityById,
  useSaveAndFlush,
} from './support/transforms.js';
/** JDL annotation `@OptimisticLock`, stored by JHipster as `annotations.optimisticLock`. */
export const OPTIMISTIC_LOCK_ANNOTATION = 'optimisticLock';
/** `databaseType` values with Spring Data `@Version` support implemented by the blueprint. */
const SUPPORTED_DATABASE_TYPES = ['sql', 'mongodb', 'neo4j'];
/** Translation of the `versionnull` error key, sent by the update endpoint when the version is missing. */
const VERSION_NULL_TRANSLATIONS = {
  en: 'The version is missing: reload the data and try again.',
  it: 'Versione mancante: ricarica i dati e riprova.',
};
const parseAnnotation = value => {
  if (value === undefined || value === null) return undefined;
  if (typeof value === 'boolean') return value;
  return String(value).toLowerCase() !== 'false';
};
/**
 * Entity annotation holding the date of the entity's dedicated database migration:
 * the Liquibase changelog `<date>_added_entity_lock_<Entity>.xml` (SQL), the Mongock change unit ordered by this date (MongoDB)
 * or the neo4j-migrations Java migration `V<date>__OptimisticLock<Entity>` (Neo4j).
 */
export const OPTIMISTIC_LOCK_CHANGELOG_DATE_ANNOTATION = 'optimisticLockChangelogDate';

export default class extends SpringBootGenerator {
  constructor(args, opts, features) {
    super(args, opts, { ...features, queueCommandTasks: true, sbsBlueprint: true });
  }

  /** `@OptimisticLock` / `@OptimisticLock(false)` win over the `optimisticLockAllEntities` option. */
  isOptimisticLockRequested(annotations) {
    return parseAnnotation(annotations?.[OPTIMISTIC_LOCK_ANNOTATION]) ?? Boolean(this.jhipsterConfigWithDefaults.optimisticLockAllEntities);
  }

  get [SpringBootGenerator.CONFIGURING_EACH_ENTITY]() {
    return this.asConfiguringEachEntityTaskGroup({
      configureOptimisticLockChangelogDate({ entityConfig }) {
        const { databaseType } = this.jhipsterConfigWithDefaults;
        if (!SUPPORTED_DATABASE_TYPES.includes(databaseType) || !this.isOptimisticLockRequested(entityConfig.annotations)) return;
        if (entityConfig.annotations?.[OPTIMISTIC_LOCK_CHANGELOG_DATE_ANNOTATION]) return;
        // Saved in .jhipster/<Entity>.json: regenerations write the same changelog instead of a new one.
        entityConfig.annotations = { ...entityConfig.annotations, [OPTIMISTIC_LOCK_CHANGELOG_DATE_ANNOTATION]: this.nextTimestamp() };
      },
    });
  }
  get [SpringBootGenerator.PREPARING_EACH_ENTITY]() {
    return this.asPreparingEachEntityTaskGroup({
      prepareOptimisticLock({ application, entity }) {
        const entityWithLock = entity;
        const annotation = parseAnnotation(entity.annotations?.[OPTIMISTIC_LOCK_ANNOTATION]);
        const requested = this.isOptimisticLockRequested(entity.annotations);
        entityWithLock.optimisticLock = false;
        if (!requested) return;
        // SQL (JPA or R2DBC), MongoDB and Neo4j applications, imperative or reactive.
        const supported =
          (application.databaseTypeSql || application.databaseTypeMongodb || application.databaseTypeNeo4j) &&
          !entity.builtIn &&
          !entity.embedded &&
          !entity.skipServer;
        if (!supported) {
          if (annotation) {
            this.log.warn(`@OptimisticLock ignored on ${entity.name}: only SQL, MongoDB and Neo4j entities are supported.`);
          }
          return;
        }
        if (entity.fields.some(field => field.fieldName === VERSION_FIELD)) {
          this.log.warn(`@OptimisticLock ignored on ${entity.name}: the entity already has a '${VERSION_FIELD}' field.`);
          return;
        }
        entityWithLock.optimisticLock = true;
        entityWithLock.optimisticLockChangelogDate =
          entity.annotations?.[OPTIMISTIC_LOCK_CHANGELOG_DATE_ANNOTATION] ?? entity.changelogDate;
        entityWithLock.optimisticLockChangelogName = `${entityWithLock.optimisticLockChangelogDate}_added_entity_lock_${entity.entityClass}`;
        // Spring Data Neo4j only supports Long versions.
        entityWithLock.optimisticLockVersionType = application.databaseTypeNeo4j ? 'Long' : 'Integer';
        entityWithLock.optimisticLockMigrationClass = `OptimisticLock${entity.entityClass}Migration`;
        // neo4j-migrations reads the version from the class name.
        entityWithLock.optimisticLockNeo4jMigrationClass = `V${entityWithLock.optimisticLockChangelogDate}__OptimisticLock${entity.entityClass}`;
      },
    });
  }
  get [SpringBootGenerator.WRITING_ENTITIES]() {
    return this.asWritingEntitiesTaskGroup({
      async writeOptimisticLockFragment({ application, entities }) {
        for (const entity of entities.filter(entity => entity.optimisticLock)) {
          // A fragment merged into JHipster's `_persistClass_.java.jhi` root template: the entity template is not replaced.
          await this.writeFiles({
            blocks: [
              javaMainPackageTemplatesBlock({
                templates: ['_entityPackage_/domain/_persistClass_.java.jhi.optimistic_lock'],
              }),
            ],
            context: { ...application, ...entity },
          });
        }
      },
      async writeOptimisticLockMongockMigration({ application, entities }) {
        if (!application.databaseTypeMongodb) return;
        for (const entity of entities.filter(entity => entity.optimisticLock)) {
          // A Mongock change unit, scanned by JHipster's `mongock.migration-scan-package` (config.dbmigrations).
          await this.writeFiles({
            blocks: [
              {
                path: 'src/main/java/_package_/config/dbmigrations/',
                renameTo: ctx => `${ctx.javaPackageSrcDir}config/dbmigrations/${ctx.optimisticLockMigrationClass}.java`,
                templates: ['OptimisticLockMigration.java'],
              },
            ],
            context: { ...application, ...entity },
          });
        }
      },
      async writeOptimisticLockNeo4jMigration({ application, entities }) {
        if (!application.databaseTypeNeo4j) return;
        for (const entity of entities.filter(entity => entity.optimisticLock)) {
          // A Java based migration, scanned by JHipster's `org.neo4j.migrations.packages-to-scan` (config.neo4j).
          await this.writeFiles({
            blocks: [
              {
                path: 'src/main/java/_package_/config/neo4j/',
                renameTo: ctx => `${ctx.javaPackageSrcDir}config/neo4j/${ctx.optimisticLockNeo4jMigrationClass}.java`,
                templates: ['OptimisticLockMigration.java'],
              },
            ],
            context: { ...application, ...entity },
          });
        }
      },
      async writeOptimisticLockChangelog({ application, entities }) {
        if (this.options.skipDbChangelog || !application.databaseTypeSql) return;
        for (const entity of entities.filter(entity => entity.optimisticLock)) {
          // A dedicated changelog: JHipster's added_entity changeset is left untouched, so databases where it already ran
          // keep a valid checksum and get the column through this changelog.
          await this.writeFiles({
            blocks: [
              {
                path: 'src/main/resources/config/liquibase/changelog/',
                renameTo: ctx => `${ctx.srcMainResources}config/liquibase/changelog/${ctx.optimisticLockChangelogName}.xml`,
                templates: ['added_entity_lock.xml'],
              },
            ],
            context: { ...application, ...entity },
          });
        }
      },
    });
  }
  get [SpringBootGenerator.POST_WRITING_ENTITIES]() {
    return this.asPostWritingEntitiesTaskGroup({
      addVersionNullTranslation({ application, entities }) {
        if (application.skipClient || !application.enableTranslation) return;
        if (!entities.some(entity => entity.optimisticLock)) return;
        for (const language of application.languages ?? []) {
          this.mergeDestinationJson(`${application.clientSrcDir}i18n/${language}/global.json`, {
            error: { versionnull: VERSION_NULL_TRANSLATIONS[language] ?? VERSION_NULL_TRANSLATIONS.en },
          });
        }
      },
      addOptimisticLockChangelogToMaster({ application, entities, source }) {
        if (this.options.skipDbChangelog || !application.databaseTypeSql) return;
        for (const entity of entities.filter(entity => entity.optimisticLock)) {
          // Incremental section: after the changelogs creating the tables and their constraints.
          source.addLiquibaseIncrementalChangelog?.({ changelogName: entity.optimisticLockChangelogName });
        }
      },
      addOptimisticLockToGeneratedFiles({ application, entities }) {
        for (const entity of entities.filter(entity => entity.optimisticLock)) {
          const { entityClass, entityAbsoluteFolder, entityInstance, primaryKey, restInstance } = entity;
          // Spring Data JPA: imperative SQL. R2DBC and MongoDB have no spring-orm, no persistence context and no saveAndFlush.
          const jpa = application.databaseTypeSql && !application.reactive;
          const javaFolder = `${application.srcMainJava}${entityAbsoluteFolder}/`;
          const primaryKeyName = primaryKey?.name ?? 'id';
          const primaryKeyGetter = primaryKey?.propertySupplierName ?? 'getId';
          if (entity.dtoMapstruct) {
            this.editFile(`${javaFolder}service/dto/${entity.dtoClass}.java`, { ignoreNonExisting: true }, content =>
              addVersionToDto(content, { primaryKeyName, versionType: entity.optimisticLockVersionType }),
            );
          }
          if (!entity.readOnly) {
            this.editFile(`${javaFolder}web/rest/${entityClass}Resource.java`, { ignoreNonExisting: true }, content =>
              addUpdateVersionRequiredCheck(content, { entityClass, restInstance }),
            );
            // The partial update lives in the service implementation, the service class or the resource.
            for (const file of [
              `service/impl/${entityClass}ServiceImpl.java`,
              `service/${entityClass}Service.java`,
              `web/rest/${entityClass}Resource.java`,
            ]) {
              this.editFile(`${javaFolder}${file}`, { ignoreNonExisting: true }, content => {
                content = addPartialUpdateVersionCheck(content, { entityClass, restInstance, primaryKeyGetter, jpa });
                // Without a persistence context `save` already returns the incremented version.
                return jpa ? useSaveAndFlush(content, { entityInstance }) : content;
              });
            }
            this.editFile(
              `${application.srcTestJava}${entityAbsoluteFolder}/web/rest/${entityClass}ResourceIT.java`,
              { ignoreNonExisting: true },
              content => deleteInsertedEntityById(content, { entityInstance, entityClass, primaryKeyGetter }),
            );
          }
          if (application.clientFrameworkAngular && !entity.skipClient) {
            const { entityFolderName, entityFileName, entityAngularName } = entity;
            const entityFolder = `${application.clientSrcDir}app/entities/${entityFolderName}/`;
            this.editFile(`${entityFolder}${entityFileName}.model.ts`, { ignoreNonExisting: true }, content =>
              addVersionToAngularModel(content, { entityAngularName }),
            );
            this.editFile(`${entityFolder}update/${entityFileName}-form.service.ts`, { ignoreNonExisting: true }, content =>
              addVersionToAngularFormService(content, { entityAngularName, entityInstance }),
            );
          }
        }
      },
    });
  }
}
