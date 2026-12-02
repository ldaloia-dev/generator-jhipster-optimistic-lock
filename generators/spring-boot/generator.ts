import { createNeedleCallback } from 'generator-jhipster/generators/base-core/support';
import { javaMainPackageTemplatesBlock } from 'generator-jhipster/generators/java/support';
import SpringBootGenerator, { type Features, type Options } from 'generator-jhipster/generators/spring-boot';

import {
  VERSION_FIELD,
  addPartialUpdateVersionCheck,
  addUpdateVersionRequiredCheck,
  addVersionToAngularFormService,
  addVersionToAngularModel,
  addVersionToDto,
  liquibaseVersionColumn,
} from './support/transforms.ts';

/** JDL annotation `@OptimisticLock`, stored by JHipster as `annotations.optimisticLock`. */
export const OPTIMISTIC_LOCK_ANNOTATION = 'optimisticLock';

/** Translation of the `versionnull` error key, sent by the update endpoint when the version is missing. */
const VERSION_NULL_TRANSLATIONS: Record<string, string> = {
  en: 'The version is missing: reload the data and try again.',
  it: 'Versione mancante: ricarica i dati e riprova.',
};

const parseAnnotation = (value: unknown): boolean | undefined => {
  if (value === undefined || value === null) return undefined;
  if (typeof value === 'boolean') return value;
  return String(value).toLowerCase() !== 'false';
};

export default class extends SpringBootGenerator {
  constructor(args?: string[], opts?: Options, features?: Features) {
    super(args, opts, { ...features, queueCommandTasks: true, sbsBlueprint: true });
  }

  get [SpringBootGenerator.PREPARING_EACH_ENTITY]() {
    return this.asPreparingEachEntityTaskGroup({
      prepareOptimisticLock({ application, entity }) {
        const entityWithLock = entity as typeof entity & { optimisticLock?: boolean };
        const annotation = parseAnnotation((entity as any).annotations?.[OPTIMISTIC_LOCK_ANNOTATION]);
        const requested = annotation ?? Boolean((this.jhipsterConfigWithDefaults as any).optimisticLockAllEntities);
        entityWithLock.optimisticLock = false;
        if (!requested) return;

        const supported = application.databaseTypeSql && !application.reactive && !entity.builtIn && !entity.embedded && !entity.skipServer;
        if (!supported) {
          if (annotation) {
            this.log.warn(`@OptimisticLock ignored on ${entity.name}: only non reactive SQL entities are supported.`);
          }
          return;
        }
        if (entity.fields.some(field => field.fieldName === VERSION_FIELD)) {
          this.log.warn(`@OptimisticLock ignored on ${entity.name}: the entity already has a '${VERSION_FIELD}' field.`);
          return;
        }
        entityWithLock.optimisticLock = true;
      },
    });
  }

  get [SpringBootGenerator.WRITING_ENTITIES]() {
    return this.asWritingEntitiesTaskGroup({
      async writeOptimisticLockFragment({ application, entities }) {
        for (const entity of entities.filter(entity => (entity as any).optimisticLock)) {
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
    });
  }

  get [SpringBootGenerator.POST_WRITING_ENTITIES]() {
    return this.asPostWritingEntitiesTaskGroup({
      addVersionNullTranslation({ application, entities }) {
        if (application.skipClient || !application.enableTranslation) return;
        if (!entities.some(entity => (entity as any).optimisticLock)) return;
        for (const language of application.languages ?? []) {
          this.mergeDestinationJson(`${application.clientSrcDir}i18n/${language}/global.json`, {
            error: { versionnull: VERSION_NULL_TRANSLATIONS[language] ?? VERSION_NULL_TRANSLATIONS.en },
          });
        }
      },
      addOptimisticLockToGeneratedFiles({ application, entities }) {
        for (const entity of entities.filter(entity => (entity as any).optimisticLock)) {
          const { entityClass, entityAbsoluteFolder, primaryKey } = entity as any;
          const { restInstance } = entity as any;
          const javaFolder = `${application.srcMainJava}${entityAbsoluteFolder}/`;
          const primaryKeyName: string = primaryKey?.name ?? 'id';
          const primaryKeyGetter: string = primaryKey?.propertySupplierName ?? 'getId';

          this.editFile(
            `${application.srcMainResources}config/liquibase/changelog/${entity.changelogDate}_added_entity_${entityClass}.xml`,
            { ignoreNonExisting: true },
            createNeedleCallback({
              needle: 'liquibase-add-column',
              contentToAdd: liquibaseVersionColumn,
              contentToCheck: `<column name="${VERSION_FIELD}"`,
            }),
          );

          if ((entity as any).dtoMapstruct) {
            this.editFile(`${javaFolder}service/dto/${(entity as any).dtoClass}.java`, { ignoreNonExisting: true }, content =>
              addVersionToDto(content, { primaryKeyName }),
            );
          }

          if (!(entity as any).readOnly) {
            this.editFile(`${javaFolder}web/rest/${entityClass}Resource.java`, { ignoreNonExisting: true }, content =>
              addUpdateVersionRequiredCheck(content, { entityClass, restInstance }),
            );
            // The partial update lives in the service implementation, the service class or the resource.
            for (const file of [
              `service/impl/${entityClass}ServiceImpl.java`,
              `service/${entityClass}Service.java`,
              `web/rest/${entityClass}Resource.java`,
            ]) {
              this.editFile(`${javaFolder}${file}`, { ignoreNonExisting: true }, content =>
                addPartialUpdateVersionCheck(content, { entityClass, restInstance, primaryKeyGetter }),
              );
            }
          }

          if (application.clientFrameworkAngular && !(entity as any).skipClient) {
            const { entityFolderName, entityFileName, entityAngularName, entityInstance } = entity as any;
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
