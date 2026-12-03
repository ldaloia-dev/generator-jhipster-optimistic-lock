import { describe, expect, it } from 'vitest';

import {
  addJavaImport,
  addPartialUpdateVersionCheck,
  addUpdateVersionRequiredCheck,
  addVersionToAngularFormService,
  addVersionToAngularModel,
  addVersionToDto,
  deleteInsertedEntityById,
  useSaveAndFlush,
} from './transforms.js';

const DTO = `package com.mycompany.myapp.service.dto;

import java.io.Serializable;

public class PostDTO implements Serializable {

    private Long id;

    private String title;

    public Long getId() {
        return id;
    }

    public void setId(Long id) {
        this.id = id;
    }
}
`;

const LOMBOK_DTO = `package com.mycompany.myapp.service.dto;

import lombok.*;

@Data
public class PostDTO implements Serializable {

    private Long id;

    private String title;
}
`;

const RESOURCE = `package com.mycompany.myapp.web.rest;

import com.mycompany.myapp.domain.Blog;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

public class BlogResource {

    public ResponseEntity<Blog> createBlog(@Valid @RequestBody Blog blog) {
        if (!blogRepository.existsById(id)) {
            throw new BadRequestAlertException("Entity not found", ENTITY_NAME, "idnotfound");
        }
    }

    public ResponseEntity<Blog> updateBlog(final Long id, @Valid @RequestBody Blog blog) {
        if (!blogRepository.existsById(id)) {
            throw new BadRequestAlertException("Entity not found", ENTITY_NAME, "idnotfound");
        }

        blog = blogRepository.save(blog);
    }

    public ResponseEntity<Blog> partialUpdateBlog(final Long id, @NotNull @RequestBody Blog blog) {
        if (!blogRepository.existsById(id)) {
            throw new BadRequestAlertException("Entity not found", ENTITY_NAME, "idnotfound");
        }

        Optional<Blog> result = blogRepository
            .findById(blog.getId())
            .map(existingBlog -> {
                updateIfPresent(existingBlog::setName, blog.getName());

                return existingBlog;
            })
            .map(blogRepository::save);
    }
}
`;

const ANGULAR_MODEL = `export interface IPost {
  id: number;
  title?: string | null;
}
`;

const ANGULAR_FORM_SERVICE = `type PostFormGroupContent = {
  id: FormControl<IPost['id'] | NewPost['id']>;
  title: FormControl<IPost['title']>;
};

export class PostFormService {
  createPostFormGroup(post?: PostFormGroupInput): PostFormGroup {
    const postRawValue = { ...post };
    return new FormGroup<PostFormGroupContent>({
      id: new FormControl({ value: postRawValue.id, disabled: true }),
      title: new FormControl(postRawValue.title),
    });
  }
}
`;

const REACTIVE_RESOURCE = `package com.mycompany.myapp.web.rest;

import org.springframework.web.bind.annotation.*;
import reactor.core.publisher.Mono;

public class BlogResource {

    @PutMapping("/{id}")
    public Mono<ResponseEntity<Blog>> updateBlog(@PathVariable(value = "id", required = false) final Long id, @Valid @RequestBody Blog blog)
        throws URISyntaxException {
        if (blog.getId() == null) {
            throw new BadRequestAlertException("Invalid id", ENTITY_NAME, "idnull");
        }

        return blogRepository.existsById(id).flatMap(exists -> {
            if (!exists) {
                return Mono.error(new BadRequestAlertException("Entity not found", ENTITY_NAME, "idnotfound"));
            }

            return blogRepository
                .save(blog)
                .map(result -> ResponseEntity.ok().body(result));
        });
    }

    @PatchMapping(value = "/{id}", consumes = { "application/json", "application/merge-patch+json" })
    public Mono<ResponseEntity<Blog>> partialUpdateBlog(@PathVariable(value = "id", required = false) final Long id, @NotNull @RequestBody Blog blog) {
        return blogRepository.existsById(id).flatMap(exists -> {
            Mono<Blog> result = blogRepository
                .findById(blog.getId())
                .map(existingBlog -> {
                    updateIfPresent(existingBlog::setName, blog.getName());

                    return existingBlog;
                })
                .flatMap(blogRepository::save);
            return result;
        });
    }
}
`;

describe('optimistic-lock transforms', () => {
  describe('addJavaImport', () => {
    it('should add the import after the last Spring import', () => {
      expect(addJavaImport(RESOURCE, 'import org.springframework.orm.Foo;')).toContain(
        'import org.springframework.web.bind.annotation.*;\nimport org.springframework.orm.Foo;\n',
      );
    });

    it('should add the import before the first import without Spring imports', () => {
      expect(addJavaImport(DTO, 'import org.springframework.orm.Foo;')).toContain(
        'import org.springframework.orm.Foo;\nimport java.io.Serializable;',
      );
    });

    it('should be idempotent', () => {
      const once = addJavaImport(RESOURCE, 'import org.springframework.orm.Foo;');
      expect(addJavaImport(once, 'import org.springframework.orm.Foo;')).toBe(once);
    });
  });

  describe('addVersionToDto', () => {
    it('should add field, getter and setter', () => {
      const content = addVersionToDto(DTO, { primaryKeyName: 'id' });
      expect(content).toContain('    private Long id;\n\n    private Integer version;\n');
      expect(content).toContain('    public Integer getVersion() {\n        return version;\n    }\n');
      expect(content).toContain('    public void setVersion(Integer version) {\n        this.version = version;\n    }\n');
      expect(addVersionToDto(content, { primaryKeyName: 'id' })).toBe(content);
    });

    it('should only add the field to a Lombok DTO', () => {
      const content = addVersionToDto(LOMBOK_DTO, { primaryKeyName: 'id' });
      expect(content).toContain('    private Long id;\n\n    private Integer version;\n');
      expect(content).not.toContain('getVersion');
    });

    it('should leave the DTO unchanged without primary key field', () => {
      expect(addVersionToDto(DTO, { primaryKeyName: 'code' })).toBe(DTO);
    });
  });

  describe('addUpdateVersionRequiredCheck', () => {
    it('should require the version in the update method only', () => {
      const content = addUpdateVersionRequiredCheck(RESOURCE, { entityClass: 'Blog', restInstance: 'blog' });
      expect(content.match(/versionnull/g)).toHaveLength(1);
      expect(content).toContain(`"idnotfound");
        }

        if (blog.getVersion() == null) {
            throw new BadRequestAlertException("A version is required to update an entity", ENTITY_NAME, "versionnull");
        }

        blog = blogRepository.save(blog);`);
      expect(addUpdateVersionRequiredCheck(content, { entityClass: 'Blog', restInstance: 'blog' })).toBe(content);
    });

    it('should leave the resource unchanged without update method', () => {
      expect(addUpdateVersionRequiredCheck(RESOURCE, { entityClass: 'Post', restInstance: 'post' })).toBe(RESOURCE);
    });
  });

  describe('addUpdateVersionRequiredCheck in a reactive resource', () => {
    it('should return a Mono error after the idnotfound check', () => {
      const content = addUpdateVersionRequiredCheck(REACTIVE_RESOURCE, { entityClass: 'Blog', restInstance: 'blog' });
      expect(content).toContain(`"idnotfound"));
            }

            if (blog.getVersion() == null) {
                return Mono.error(new BadRequestAlertException("A version is required to update an entity", ENTITY_NAME, "versionnull"));
            }

            return blogRepository`);
      expect(addUpdateVersionRequiredCheck(content, { entityClass: 'Blog', restInstance: 'blog' })).toBe(content);
    });
  });

  describe('addPartialUpdateVersionCheck', () => {
    it('should reject a stale version before copying the properties', () => {
      const content = addPartialUpdateVersionCheck(RESOURCE, { entityClass: 'Blog', restInstance: 'blog', primaryKeyGetter: 'getId' });
      expect(content).toContain(`.map(existingBlog -> {
                if (blog.getVersion() != null && !blog.getVersion().equals(existingBlog.getVersion())) {
                    throw new ObjectOptimisticLockingFailureException(existingBlog.getClass(), existingBlog.getId());
                }
                updateIfPresent(existingBlog::setName, blog.getName());`);
      expect(content).toContain('import org.springframework.orm.ObjectOptimisticLockingFailureException;');
      expect(addPartialUpdateVersionCheck(content, { entityClass: 'Blog', restInstance: 'blog', primaryKeyGetter: 'getId' })).toBe(content);
    });

    it('should throw Spring DAO OptimisticLockingFailureException in reactive applications', () => {
      const content = addPartialUpdateVersionCheck(REACTIVE_RESOURCE, {
        entityClass: 'Blog',
        restInstance: 'blog',
        primaryKeyGetter: 'getId',
        reactive: true,
      });
      expect(content).toContain(`.map(existingBlog -> {
                    if (blog.getVersion() != null && !blog.getVersion().equals(existingBlog.getVersion())) {
                        throw new OptimisticLockingFailureException("Stale version of Blog " + existingBlog.getId());
                    }
                    updateIfPresent(existingBlog::setName, blog.getName());`);
      expect(content).toContain('import org.springframework.dao.OptimisticLockingFailureException;');
      expect(content).not.toContain('ObjectOptimisticLockingFailureException');
    });

    it('should leave files without partial update unchanged', () => {
      expect(addPartialUpdateVersionCheck(DTO, { entityClass: 'Post', restInstance: 'postDTO', primaryKeyGetter: 'getId' })).toBe(DTO);
    });
  });

  describe('Angular', () => {
    it('should add the version to the model', () => {
      const content = addVersionToAngularModel(ANGULAR_MODEL, { entityAngularName: 'Post' });
      expect(content).toContain('export interface IPost {\n  version?: number | null;\n  id: number;');
      expect(addVersionToAngularModel(content, { entityAngularName: 'Post' })).toBe(content);
    });

    it('should keep the version in the form group', () => {
      const content = addVersionToAngularFormService(ANGULAR_FORM_SERVICE, { entityAngularName: 'Post', entityInstance: 'post' });
      expect(content).toContain("type PostFormGroupContent = {\n  version: FormControl<IPost['version']>;\n");
      expect(content).toContain('return new FormGroup<PostFormGroupContent>({\n      version: new FormControl(postRawValue.version),\n');
      expect(addVersionToAngularFormService(content, { entityAngularName: 'Post', entityInstance: 'post' })).toBe(content);
    });
  });

  describe('useSaveAndFlush', () => {
    it('should flush on save and in partial updates', () => {
      const content = useSaveAndFlush(RESOURCE, { entityInstance: 'blog' });
      expect(content).toContain('blog = blogRepository.saveAndFlush(blog);');
      expect(content).toContain('.map(blogRepository::saveAndFlush);');
      expect(useSaveAndFlush(content, { entityInstance: 'blog' })).toBe(content);
    });
  });

  describe('deleteInsertedEntityById', () => {
    it('should delete the inserted entity by id', () => {
      const content = 'blogRepository.delete(insertedBlog);';
      expect(deleteInsertedEntityById(content, { entityInstance: 'blog', entityClass: 'Blog', primaryKeyGetter: 'getId' })).toBe(
        'blogRepository.deleteById(insertedBlog.getId());',
      );
    });

    it('should delete the inserted entity by id in reactive tests', () => {
      const content = 'blogRepository.delete(insertedBlog).block();';
      expect(deleteInsertedEntityById(content, { entityInstance: 'blog', entityClass: 'Blog', primaryKeyGetter: 'getId' })).toBe(
        'blogRepository.deleteById(insertedBlog.getId()).block();',
      );
    });
  });
});
