package com.mycompany.myapp.web.rest;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import com.mycompany.myapp.IntegrationTest;
import com.mycompany.myapp.config.neo4j.V20211001000001__OptimisticLockBlog;
import com.mycompany.myapp.domain.Author;
import com.mycompany.myapp.domain.Blog;
import com.mycompany.myapp.domain.Tag;
import com.mycompany.myapp.repository.BlogRepository;
import com.mycompany.myapp.repository.PostRepository;
import java.lang.reflect.Field;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.Map;
import ac.simons.neo4j.migrations.core.MigrationContext;
import java.util.UUID;
import org.neo4j.driver.Driver;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.security.test.context.support.WithMockUser;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/**
 * Added by the generator-jhipster-optimistic-lock samples: verifies the optimistic locking of the Neo4j REST API.
 */
@IntegrationTest
@AutoConfigureMockMvc
@WithMockUser
class OptimisticLockIT {

    private static final MediaType MERGE_PATCH_JSON = MediaType.valueOf("application/merge-patch+json");

    @Autowired
    private ObjectMapper om;

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private Driver driver;

    @Autowired
    private BlogRepository blogRepository;

    @Autowired
    private PostRepository postRepository;

    private String blogId;

    private String postId;

    @AfterEach
    void cleanup() {
        if (postId != null) {
            postRepository.deleteById(postId);
        }
        if (blogId != null) {
            blogRepository.deleteById(blogId);
        }
    }

    @Test
    void shouldStartFromVersionZero() {
        Blog blog = blogRepository.save(new Blog().name("blog"));
        blogId = blog.getId();
        assertThat(blog.getVersion()).isZero();
    }

    @Test
    void migrationShouldInitializeTheVersionOfExistingNodes() throws Exception {
        // A node saved before the blueprint was applied has no version property.
        blogId = UUID.randomUUID().toString();
        driver.executableQuery("CREATE (:blog {id: $id, name: 'legacy blog'})").withParameters(Map.of("id", blogId)).execute();

        long nodes = blogRepository.count();

        MigrationContext context = mock(MigrationContext.class);
        when(context.getSession()).thenAnswer(invocation -> driver.session());
        new V20211001000001__OptimisticLockBlog().apply(context);

        assertThat(blogRepository.findById(blogId).orElseThrow().getVersion()).isZero();
        update("/api/blogs/" + blogId, body(blogId, "name", "first update", 0)).andExpect(status().isOk()).andExpect(
            jsonPath("$.version").value(1)
        );
        // Updated in place, not created again.
        assertThat(blogRepository.count()).isEqualTo(nodes);
    }

    @Test
    void entityPutWithStaleVersionShouldReturnConflict() throws Exception {
        blogId = blogRepository.save(new Blog().name("blog")).getId();

        update("/api/blogs/" + blogId, body(blogId, "name", "first update", 0)).andExpect(status().isOk()).andExpect(
            jsonPath("$.version").value(1)
        );

        update("/api/blogs/" + blogId, body(blogId, "name", "stale update", 0))
            .andExpect(status().isConflict())
            .andExpect(jsonPath("$.message").value("error.concurrencyFailure"));

        assertThat(blogRepository.findById(blogId).orElseThrow().getName()).isEqualTo("first update");
    }

    @Test
    void entityPutWithoutVersionShouldReturnBadRequest() throws Exception {
        blogId = blogRepository.save(new Blog().name("blog")).getId();

        update("/api/blogs/" + blogId, body(blogId, "name", "no version", null))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.message").value("error.versionnull"));
    }

    @Test
    void entityPatchShouldCheckTheVersionWhenProvided() throws Exception {
        blogId = blogRepository.save(new Blog().name("blog")).getId();
        update("/api/blogs/" + blogId, body(blogId, "name", "first update", 0)).andExpect(status().isOk());

        partialUpdate("/api/blogs/" + blogId, body(blogId, "name", "stale patch", 0))
            .andExpect(status().isConflict())
            .andExpect(jsonPath("$.message").value("error.concurrencyFailure"));
        partialUpdate("/api/blogs/" + blogId, body(blogId, "name", "current patch", 1)).andExpect(status().isOk()).andExpect(
            jsonPath("$.version").value(2)
        );
        partialUpdate("/api/blogs/" + blogId, body(blogId, "name", "unchecked patch", null)).andExpect(status().isOk());

        assertThat(blogRepository.findById(blogId).orElseThrow().getName()).isEqualTo("unchecked patch");
    }

    @Test
    void dtoShouldExposeAndCheckTheVersion() throws Exception {
        JsonNode created = read(
            mockMvc
                .perform(post("/api/posts").contentType(MediaType.APPLICATION_JSON).content(om.writeValueAsBytes(Map.of("title", "post"))))
                .andExpect(status().isCreated())
        );
        postId = created.get("id").asString();
        assertThat(created.get("version").asInt()).isZero();

        update("/api/posts/" + postId, body(postId, "title", "first update", 0)).andExpect(status().isOk()).andExpect(
            jsonPath("$.version").value(1)
        );
        update("/api/posts/" + postId, body(postId, "title", "stale update", 0)).andExpect(status().isConflict());
        update("/api/posts/" + postId, body(postId, "title", "no version", null)).andExpect(status().isBadRequest());
        partialUpdate("/api/posts/" + postId, body(postId, "title", "stale patch", 0)).andExpect(status().isConflict());

        mockMvc.perform(get("/api/posts/" + postId)).andExpect(status().isOk()).andExpect(jsonPath("$.title").value("first update"));
    }

    @Test
    void shouldOnlyLockAnnotatedEntities() {
        assertThat(hasVersionField(Blog.class)).isTrue();
        assertThat(hasVersionField(Author.class)).isFalse();
        assertThat(hasVersionField(Tag.class)).isFalse();
    }

    private static boolean hasVersionField(Class<?> type) {
        return Arrays.stream(type.getDeclaredFields())
            .map(Field::getName)
            .anyMatch("version"::equals);
    }

    private static Map<String, Object> body(String id, String property, String value, Integer version) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("id", id);
        body.put(property, value);
        if (version != null) {
            body.put("version", version);
        }
        return body;
    }

    private ResultActions update(String url, Map<String, Object> body) throws Exception {
        return mockMvc.perform(put(url).contentType(MediaType.APPLICATION_JSON).content(om.writeValueAsBytes(body)));
    }

    private ResultActions partialUpdate(String url, Map<String, Object> body) throws Exception {
        return mockMvc.perform(patch(url).contentType(MERGE_PATCH_JSON).content(om.writeValueAsBytes(body)));
    }

    private JsonNode read(ResultActions result) throws Exception {
        return om.readTree(result.andReturn().getResponse().getContentAsString());
    }
}
