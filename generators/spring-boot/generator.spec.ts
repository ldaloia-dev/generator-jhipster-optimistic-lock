import { beforeAll, describe, expect, it } from 'vitest';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { createTestHelpers, result } from 'generator-jhipster/testing';

import type Generator from './generator.js';

const helpers = createTestHelpers<Generator>({
  importMeta: import.meta,
  defaultGenerator: 'jhipster:spring-boot',
});

const SRC = 'src/main/java/com/mycompany/myapp/';
const CHANGELOG = 'src/main/resources/config/liquibase/changelog/';
const WEBAPP = 'src/main/webapp/';

const VERSION_FIELD = /@Version\s+@Column\(name = "version", nullable = false\)\s+private Integer version;/;
const VERSION_COLUMN = '<column name="version" type="integer" defaultValueNumeric="0">';
const MASTER = 'src/main/resources/config/liquibase/master.xml';

const readEntityConfig = (entityName: string): any => result.fs.readJSON(join(result.cwd, '.jhipster', `${entityName}.json`));
const lockChangelogDate = (entityName: string): string | undefined => readEntityConfig(entityName).annotations?.optimisticLockChangelogDate;
const changelogDate = (entityName: string) => entities.find(e => e.name === entityName)!.changelogDate;

const entities: any[] = [
  {
    name: 'Blog',
    changelogDate: '20200101000001',
    annotations: { optimisticLock: true },
    fields: [{ fieldName: 'name', fieldType: 'String', fieldValidateRules: ['required'] }],
  },
  {
    name: 'Post',
    changelogDate: '20200101000002',
    annotations: { optimisticLock: true, optimisticLockChangelogDate: '20200101000010' },
    dto: 'mapstruct',
    service: 'serviceImpl',
    fields: [
      { fieldName: 'title', fieldType: 'String' },
      { fieldName: 'date', fieldType: 'Instant' },
    ],
  },
  {
    name: 'Tag',
    changelogDate: '20200101000003',
    service: 'serviceClass',
    fields: [{ fieldName: 'name', fieldType: 'String' }],
  },
  {
    name: 'Release',
    changelogDate: '20200101000004',
    annotations: { optimisticLock: 'false' },
    fields: [{ fieldName: 'name', fieldType: 'String' }],
  },
];

const runBlueprint = (config: Record<string, unknown> = {}, blueprintEntities: any[] = entities) =>
  helpers
    .runDefault()
    .withJHipsterConfig(config, blueprintEntities)
    .withOptions({ ignoreNeedlesError: true })
    .withJHipsterGenerators()
    .withConfiguredBlueprint();

const assertOptimisticLock = (entityName: string) => {
  result.assertFileContent(`${SRC}domain/${entityName}.java`, VERSION_FIELD);
  result.assertFileContent(`${SRC}domain/${entityName}.java`, 'public Integer getVersion()');
  result.assertFileContent(`${SRC}domain/${entityName}.java`, 'public void setVersion(Integer version)');
  // JHipster's changeset is left untouched: the column comes from a dedicated changelog.
  result.assertNoFileContent(`${CHANGELOG}${changelogDate(entityName)}_added_entity_${entityName}.xml`, 'name="version"');
  const date = lockChangelogDate(entityName);
  expect(date).toMatch(/^\d{14}$/);
  const changelogName = `${date}_added_entity_lock_${entityName}`;
  result.assertFileContent(`${CHANGELOG}${changelogName}.xml`, VERSION_COLUMN);
  result.assertFileContent(`${CHANGELOG}${changelogName}.xml`, `<addColumn tableName="${entityName.toLowerCase()}">`);
  result.assertFileContent(
    `${CHANGELOG}${changelogName}.xml`,
    `<columnExists tableName="${entityName.toLowerCase()}" columnName="version"/>`,
  );
  result.assertFileContent(
    MASTER,
    new RegExp(
      `jhipster-needle-liquibase-add-constraints-changelog[\\s\\S]*<include file="config/liquibase/changelog/${changelogName}.xml" relativeToChangelogFile="false"/>`,
    ),
  );
};

const assertNoOptimisticLock = (entityName: string) => {
  result.assertNoFileContent(`${SRC}domain/${entityName}.java`, '@Version');
  result.assertNoFileContent(`${CHANGELOG}${changelogDate(entityName)}_added_entity_${entityName}.xml`, 'name="version"');
  result.assertNoFileContent(MASTER, `_added_entity_lock_${entityName}.xml`);
  expect(lockChangelogDate(entityName)).toBeUndefined();
  result.assertNoFileContent(`${SRC}web/rest/${entityName}Resource.java`, 'getVersion()');
};

describe('SubGenerator spring-boot of optimistic-lock JHipster blueprint', () => {
  it('should not replace the JHipster entity template', () => {
    const templates = fileURLToPath(new URL('./templates/src/main/java/_package_/_entityPackage_/domain/', import.meta.url));
    expect(existsSync(`${templates}_persistClass_.java.jhi.ejs`)).toBe(false);
    expect(existsSync(`${templates}_persistClass_.java.jhi.optimistic_lock.ejs`)).toBe(true);
  });

  describe('with @OptimisticLock annotated entities', () => {
    beforeAll(async () => {
      await runBlueprint();
    });

    it('should add the @Version field and the Liquibase column to annotated entities', () => {
      assertOptimisticLock('Blog');
      assertOptimisticLock('Post');
    });

    it('should keep an existing changelog date', () => {
      expect(lockChangelogDate('Post')).toBe('20200101000010');
      result.assertFile(`${CHANGELOG}20200101000010_added_entity_lock_Post.xml`);
    });

    it('should not change entities without the annotation or with @OptimisticLock(false)', () => {
      assertNoOptimisticLock('Tag');
      assertNoOptimisticLock('Release');
      result.assertNoFileContent(`${SRC}service/TagService.java`, 'getVersion()');
    });

    it('should add the version to the DTO', () => {
      result.assertFileContent(`${SRC}service/dto/PostDTO.java`, /private Long id;\s+private Integer version;/);
      result.assertFileContent(`${SRC}service/dto/PostDTO.java`, /public Integer getVersion\(\) \{\s+return version;\s+\}/);
      result.assertFileContent(
        `${SRC}service/dto/PostDTO.java`,
        /public void setVersion\(Integer version\) \{\s+this\.version = version;\s+\}/,
      );
    });

    it('should require the version on full update', () => {
      result.assertFileContent(
        `${SRC}web/rest/BlogResource.java`,
        /"idnotfound"\);\s+\}\s+if \(blog\.getVersion\(\) == null\) \{\s+throw new BadRequestAlertException\("A version is required to update an entity", ENTITY_NAME, "versionnull"\);/,
      );
      result.assertFileContent(`${SRC}web/rest/PostResource.java`, /if \(postDTO\.getVersion\(\) == null\) \{/);
    });

    it('should reject a stale version on partial update', () => {
      const staleCheck = (instance: string, existing: string) =>
        new RegExp(
          `\\.map\\(${existing} -> \\{\\s+if \\(${instance}\\.getVersion\\(\\) != null && !${instance}\\.getVersion\\(\\)\\.equals\\(${existing}\\.getVersion\\(\\)\\)\\) \\{\\s+throw new ObjectOptimisticLockingFailureException\\(${existing}\\.getClass\\(\\), ${existing}\\.getId\\(\\)\\);`,
        );
      result.assertFileContent(`${SRC}web/rest/BlogResource.java`, staleCheck('blog', 'existingBlog'));
      result.assertFileContent(
        `${SRC}web/rest/BlogResource.java`,
        'import org.springframework.orm.ObjectOptimisticLockingFailureException;',
      );
      result.assertFileContent(`${SRC}service/impl/PostServiceImpl.java`, staleCheck('postDTO', 'existingPost'));
      result.assertFileContent(
        `${SRC}service/impl/PostServiceImpl.java`,
        'import org.springframework.orm.ObjectOptimisticLockingFailureException;',
      );
      result.assertNoFileContent(`${SRC}web/rest/PostResource.java`, 'ObjectOptimisticLockingFailureException');
    });

    it('should flush on save so that responses contain the incremented version', () => {
      result.assertFileContent(`${SRC}service/impl/PostServiceImpl.java`, 'post = postRepository.saveAndFlush(post);');
      result.assertFileContent(`${SRC}service/impl/PostServiceImpl.java`, '.map(postRepository::saveAndFlush)');
      result.assertFileContent(`${SRC}web/rest/BlogResource.java`, 'blog = blogRepository.saveAndFlush(blog);');
      result.assertNoFileContent(`${SRC}service/TagService.java`, 'saveAndFlush');
    });

    it('should delete the inserted entity by id in generated integration tests', () => {
      result.assertFileContent(
        `src/test/java/com/mycompany/myapp/web/rest/BlogResourceIT.java`,
        'blogRepository.deleteById(insertedBlog.getId());',
      );
      result.assertNoFileContent(`src/test/java/com/mycompany/myapp/web/rest/TagResourceIT.java`, 'deleteById(insertedTag');
    });
  });

  describe('with optimisticLockAllEntities', () => {
    beforeAll(async () => {
      await runBlueprint({ optimisticLockAllEntities: true });
    });

    it('should add optimistic locking to every entity', () => {
      assertOptimisticLock('Blog');
      assertOptimisticLock('Post');
      assertOptimisticLock('Tag');
      result.assertFileContent(`${SRC}service/TagService.java`, /\.map\(existingTag -> \{\s+if \(tag\.getVersion\(\) != null/);
    });

    it('should skip entities annotated with @OptimisticLock(false)', () => {
      assertNoOptimisticLock('Release');
    });

    it('should not add optimistic locking to the built-in User entity', () => {
      result.assertNoFileContent(`${SRC}domain/User.java`, '@Version');
    });
  });

  describe('with an entity that already has a version field', () => {
    beforeAll(async () => {
      await runBlueprint({}, [
        {
          name: 'Blog',
          changelogDate: '20200101000001',
          annotations: { optimisticLock: true },
          fields: [{ fieldName: 'version', fieldType: 'Long' }],
        },
      ]);
    });

    it('should skip the entity', () => {
      result.assertNoFileContent(`${SRC}domain/Blog.java`, '@Version');
      result.assertNoFileContent(`${SRC}web/rest/BlogResource.java`, 'versionnull');
    });
  });

  describe('with a reactive (R2DBC) application', () => {
    beforeAll(async () => {
      await runBlueprint({ reactive: true });
    });

    it('should add the Spring Data @Version field and the Liquibase column to annotated entities', () => {
      for (const entityName of ['Blog', 'Post']) {
        result.assertFileContent(
          `${SRC}domain/${entityName}.java`,
          /@org\.springframework\.data\.annotation\.Version\s+@Column\("version"\)\s+private Integer version;/,
        );
        result.assertNoFileContent(`${SRC}domain/${entityName}.java`, '@Column(name = "version"');
        result.assertFileContent(`${SRC}domain/${entityName}.java`, 'public Integer getVersion()');
        result.assertFileContent(`${CHANGELOG}${lockChangelogDate(entityName)}_added_entity_lock_${entityName}.xml`, VERSION_COLUMN);
      }
      assertNoOptimisticLock('Tag');
      assertNoOptimisticLock('Release');
    });

    it('should add the version to the DTO', () => {
      result.assertFileContent(`${SRC}service/dto/PostDTO.java`, /private Long id;\s+private Integer version;/);
    });

    it('should require the version on full update', () => {
      const versionRequired = (instance: string) =>
        new RegExp(
          `"idnotfound"\\)\\);\\s+\\}\\s+if \\(${instance}\\.getVersion\\(\\) == null\\) \\{\\s+return Mono\\.error\\(new BadRequestAlertException\\("A version is required to update an entity", ENTITY_NAME, "versionnull"\\)\\);`,
        );
      result.assertFileContent(`${SRC}web/rest/BlogResource.java`, versionRequired('blog'));
      result.assertFileContent(`${SRC}web/rest/PostResource.java`, versionRequired('postDTO'));
    });

    it('should reject a stale version on partial update with a Spring DAO exception', () => {
      const staleCheck = (instance: string, entityClass: string) =>
        new RegExp(
          `\\.map\\(existing${entityClass} -> \\{\\s+if \\(${instance}\\.getVersion\\(\\) != null && !${instance}\\.getVersion\\(\\)\\.equals\\(existing${entityClass}\\.getVersion\\(\\)\\)\\) \\{\\s+throw new OptimisticLockingFailureException\\("Stale version of ${entityClass} " \\+ existing${entityClass}\\.getId\\(\\)\\);`,
        );
      result.assertFileContent(`${SRC}web/rest/BlogResource.java`, staleCheck('blog', 'Blog'));
      result.assertFileContent(`${SRC}service/impl/PostServiceImpl.java`, staleCheck('postDTO', 'Post'));
      for (const file of ['web/rest/BlogResource.java', 'service/impl/PostServiceImpl.java']) {
        result.assertFileContent(`${SRC}${file}`, 'import org.springframework.dao.OptimisticLockingFailureException;');
        result.assertNoFileContent(`${SRC}${file}`, 'ObjectOptimisticLockingFailureException');
      }
    });

    it('should not use saveAndFlush, which R2DBC repositories do not have', () => {
      result.assertNoFileContent(`${SRC}web/rest/BlogResource.java`, 'saveAndFlush');
      result.assertNoFileContent(`${SRC}service/impl/PostServiceImpl.java`, 'saveAndFlush');
    });

    it('should delete the inserted entity by id in generated integration tests', () => {
      result.assertFileContent(
        `src/test/java/com/mycompany/myapp/web/rest/BlogResourceIT.java`,
        'blogRepository.deleteById(insertedBlog.getId()).block();',
      );
    });
  });

  for (const [title, config] of [
    ['a MongoDB application', { databaseType: 'mongodb' }],
    ['a reactive MongoDB application', { databaseType: 'mongodb', reactive: true }],
  ] as const) {
    describe(`with ${title}`, () => {
      beforeAll(async () => {
        await runBlueprint(config);
      });

      it('should add the Spring Data @Version field mapped with @Field', () => {
        for (const entityName of ['Blog', 'Post']) {
          result.assertFileContent(
            `${SRC}domain/${entityName}.java`,
            /@org\.springframework\.data\.annotation\.Version\s+@Field\("version"\)\s+private Integer version;/,
          );
          result.assertFileContent(`${SRC}domain/${entityName}.java`, 'public Integer getVersion()');
        }
        result.assertNoFileContent(`${SRC}domain/Tag.java`, 'getVersion()');
        result.assertNoFileContent(`${SRC}domain/Release.java`, 'getVersion()');
      });

      it('should write a Mongock change unit initializing the version of existing documents', () => {
        const date = lockChangelogDate('Post');
        expect(date).toBe('20200101000010');
        const migration = `${SRC}config/dbmigrations/OptimisticLockPostMigration.java`;
        result.assertFileContent(migration, `@ChangeUnit(id = "${date}-optimistic-lock-post", order = "${date}")`);
        result.assertFileContent(
          migration,
          'template.updateMulti(Query.query(Criteria.where("version").exists(false)), Update.update("version", 0), "post");',
        );
        expect(lockChangelogDate('Blog')).toMatch(/^\d{14}$/);
        result.assertFile(`${SRC}config/dbmigrations/OptimisticLockBlogMigration.java`);
        result.assertNoFile(`${SRC}config/dbmigrations/OptimisticLockTagMigration.java`);
        expect(lockChangelogDate('Tag')).toBeUndefined();
      });

      it('should not write Liquibase changelogs', () => {
        result.assertNoFile(`${CHANGELOG}20200101000010_added_entity_lock_Post.xml`);
      });

      it('should check the version on full and partial updates', () => {
        result.assertFileContent(`${SRC}web/rest/BlogResource.java`, /if \(blog\.getVersion\(\) == null\) \{/);
        result.assertFileContent(`${SRC}web/rest/PostResource.java`, /if \(postDTO\.getVersion\(\) == null\) \{/);
        result.assertFileContent(
          `${SRC}web/rest/BlogResource.java`,
          'throw new OptimisticLockingFailureException("Stale version of Blog " + existingBlog.getId());',
        );
        result.assertFileContent(
          `${SRC}service/impl/PostServiceImpl.java`,
          'throw new OptimisticLockingFailureException("Stale version of Post " + existingPost.getId());',
        );
        result.assertNoFileContent(`${SRC}web/rest/BlogResource.java`, 'saveAndFlush');
        result.assertNoFileContent(`${SRC}web/rest/BlogResource.java`, 'ObjectOptimisticLockingFailureException');
      });

      it('should add the version to the DTO', () => {
        result.assertFileContent(`${SRC}service/dto/PostDTO.java`, /private String id;\s+private Integer version;/);
      });

      it('should delete the inserted entity by id in generated integration tests', () => {
        result.assertFileContent(
          `src/test/java/com/mycompany/myapp/web/rest/BlogResourceIT.java`,
          'blogRepository.deleteById(insertedBlog.getId())',
        );
      });
    });
  }

  for (const [title, config] of [
    ['a Neo4j application', { databaseType: 'neo4j' }],
    ['a reactive Neo4j application', { databaseType: 'neo4j', reactive: true }],
  ] as const) {
    describe(`with ${title}`, () => {
      beforeAll(async () => {
        await runBlueprint(config);
      });

      it('should add the Spring Data @Version field mapped with @Property', () => {
        for (const entityName of ['Blog', 'Post']) {
          result.assertFileContent(
            `${SRC}domain/${entityName}.java`,
            /@org\.springframework\.data\.annotation\.Version\s+@Property\("version"\)\s+private Long version;/,
          );
        }
        result.assertFileContent(`${SRC}domain/Blog.java`, 'public Long getVersion()');
        result.assertFileContent(`${SRC}service/dto/PostDTO.java`, /private String id;\s+private Long version;/);
        result.assertFileContent(`${SRC}service/dto/PostDTO.java`, 'public void setVersion(Long version)');
        result.assertNoFileContent(`${SRC}domain/Tag.java`, 'getVersion()');
      });

      it('should write a neo4j-migrations Java migration initializing the version of existing nodes', () => {
        const migration = `${SRC}config/neo4j/V20200101000010__OptimisticLockPost.java`;
        result.assertFileContent(migration, 'public class V20200101000010__OptimisticLockPost implements JavaBasedMigration {');
        result.assertFileContent(migration, '"MATCH (n:post) WHERE n.version IS NULL SET n.version = 0"');
        result.assertFile(`${SRC}config/neo4j/V${lockChangelogDate('Blog')}__OptimisticLockBlog.java`);
        result.assertNoFile(`${CHANGELOG}20200101000010_added_entity_lock_Post.xml`);
        result.assertNoFile(`${SRC}config/dbmigrations/OptimisticLockPostMigration.java`);
      });

      it('should check the version on full and partial updates', () => {
        result.assertFileContent(`${SRC}web/rest/BlogResource.java`, /if \(blog\.getVersion\(\) == null\) \{/);
        result.assertFileContent(
          `${SRC}web/rest/BlogResource.java`,
          'throw new OptimisticLockingFailureException("Stale version of Blog " + existingBlog.getId());',
        );
        result.assertNoFileContent(`${SRC}web/rest/BlogResource.java`, 'saveAndFlush');
      });
    });
  }

  for (const [title, config] of [
    ['a Cassandra application', { databaseType: 'cassandra' }],
    ['a Couchbase application', { databaseType: 'couchbase' }],
  ] as const) {
    describe(`with ${title}`, () => {
      beforeAll(async () => {
        await runBlueprint({ ...config, optimisticLockAllEntities: true });
      });

      it('should not add optimistic locking', () => {
        result.assertNoFileContent(`${SRC}domain/Blog.java`, 'getVersion()');
        result.assertNoFileContent(`${SRC}web/rest/BlogResource.java`, 'getVersion()');
      });
    });
  }

  describe('with an Angular application', () => {
    beforeAll(async () => {
      await helpers
        .runJHipster('app')
        .withJHipsterConfig({ clientFramework: 'angular', languages: ['en', 'it'] }, entities)
        .withOptions({ skipInstall: true })
        .withJHipsterGenerators()
        .withConfiguredBlueprint();
    });

    it('should add the version to the Angular model', () => {
      result.assertFileContent(`${WEBAPP}app/entities/post/post.model.ts`, /export interface IPost \{\s+version\?: number \| null;/);
      result.assertNoFileContent(`${WEBAPP}app/entities/tag/tag.model.ts`, 'version');
    });

    it('should keep the version in the Angular form', () => {
      const formService = `${WEBAPP}app/entities/post/update/post-form.service.ts`;
      result.assertFileContent(formService, "version: FormControl<IPost['version']>;");
      result.assertFileContent(formService, 'version: new FormControl(postRawValue.version),');
      result.assertNoFileContent(`${WEBAPP}app/entities/tag/update/tag-form.service.ts`, 'version');
    });

    it('should translate the versionnull error key', () => {
      result.assertJsonFileContent(`${WEBAPP}i18n/en/global.json`, {
        error: { versionnull: 'The version is missing: reload the data and try again.' },
      });
      result.assertJsonFileContent(`${WEBAPP}i18n/it/global.json`, {
        error: { versionnull: 'Versione mancante: ricarica i dati e riprova.' },
      });
    });
  });
});
