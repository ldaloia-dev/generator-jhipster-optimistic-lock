package com.mycompany.myapp.web.rest;

import static org.assertj.core.api.Assertions.assertThat;

import com.mycompany.myapp.IntegrationTest;
import com.mycompany.myapp.domain.Author;
import com.mycompany.myapp.domain.Blog;
import com.mycompany.myapp.domain.Tag;
import com.mycompany.myapp.repository.BlogRepository;
import com.mycompany.myapp.repository.PostRepository;
import java.lang.reflect.Field;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.Map;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webtestclient.autoconfigure.AutoConfigureWebTestClient;
import org.springframework.http.MediaType;
import org.springframework.security.test.context.support.WithMockUser;
import org.springframework.test.web.reactive.server.WebTestClient;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/**
 * Added by the generator-jhipster-optimistic-lock samples: verifies the optimistic locking of the reactive (R2DBC) REST API.
 */
@IntegrationTest
@AutoConfigureWebTestClient(timeout = IntegrationTest.DEFAULT_ENTITY_TIMEOUT)
@WithMockUser
class OptimisticLockIT {

    private static final MediaType MERGE_PATCH_JSON = MediaType.valueOf("application/merge-patch+json");

    @Autowired
    private ObjectMapper om;

    @Autowired
    private WebTestClient webTestClient;

    @Autowired
    private BlogRepository blogRepository;

    @Autowired
    private PostRepository postRepository;

    private Long blogId;

    private Long postId;

    @AfterEach
    void cleanup() {
        if (postId != null) {
            postRepository.deleteById(postId).block();
        }
        if (blogId != null) {
            blogRepository.deleteById(blogId).block();
        }
    }

    @Test
    void shouldStartFromVersionZero() {
        Blog blog = blogRepository.save(new Blog().name("blog")).block();
        blogId = blog.getId();
        assertThat(blog.getVersion()).isZero();
        assertThat(blogRepository.findById(blogId).block().getVersion()).isZero();
    }

    @Test
    void entityPutWithStaleVersionShouldReturnConflict() {
        blogId = blogRepository.save(new Blog().name("blog")).block().getId();

        update("/api/blogs/" + blogId, body(blogId, "name", "first update", 0)).expectStatus().isOk().expectBody().jsonPath("$.version").isEqualTo(1);

        update("/api/blogs/" + blogId, body(blogId, "name", "stale update", 0))
            .expectStatus()
            .isEqualTo(409)
            .expectBody()
            .jsonPath("$.message")
            .isEqualTo("error.concurrencyFailure");

        assertThat(blogRepository.findById(blogId).block().getName()).isEqualTo("first update");
    }

    @Test
    void entityPutWithoutVersionShouldReturnBadRequest() {
        blogId = blogRepository.save(new Blog().name("blog")).block().getId();

        update("/api/blogs/" + blogId, body(blogId, "name", "no version", null))
            .expectStatus()
            .isBadRequest()
            .expectBody()
            .jsonPath("$.message")
            .isEqualTo("error.versionnull");
    }

    @Test
    void entityPatchShouldCheckTheVersionWhenProvided() {
        blogId = blogRepository.save(new Blog().name("blog")).block().getId();
        update("/api/blogs/" + blogId, body(blogId, "name", "first update", 0)).expectStatus().isOk();

        partialUpdate("/api/blogs/" + blogId, body(blogId, "name", "stale patch", 0))
            .expectStatus()
            .isEqualTo(409)
            .expectBody()
            .jsonPath("$.message")
            .isEqualTo("error.concurrencyFailure");
        partialUpdate("/api/blogs/" + blogId, body(blogId, "name", "current patch", 1))
            .expectStatus()
            .isOk()
            .expectBody()
            .jsonPath("$.version")
            .isEqualTo(2);
        partialUpdate("/api/blogs/" + blogId, body(blogId, "name", "unchecked patch", null)).expectStatus().isOk();

        assertThat(blogRepository.findById(blogId).block().getName()).isEqualTo("unchecked patch");
    }

    @Test
    void dtoShouldExposeAndCheckTheVersion() throws Exception {
        byte[] response = webTestClient
            .post()
            .uri("/api/posts")
            .contentType(MediaType.APPLICATION_JSON)
            .bodyValue(om.writeValueAsBytes(Map.of("title", "post")))
            .exchange()
            .expectStatus()
            .isCreated()
            .expectBody()
            .returnResult()
            .getResponseBody();
        JsonNode created = om.readTree(response);
        postId = created.get("id").asLong();
        assertThat(created.get("version").asInt()).isZero();

        update("/api/posts/" + postId, body(postId, "title", "first update", 0)).expectStatus().isOk().expectBody().jsonPath("$.version").isEqualTo(1);
        update("/api/posts/" + postId, body(postId, "title", "stale update", 0)).expectStatus().isEqualTo(409);
        update("/api/posts/" + postId, body(postId, "title", "no version", null)).expectStatus().isBadRequest();
        partialUpdate("/api/posts/" + postId, body(postId, "title", "stale patch", 0)).expectStatus().isEqualTo(409);

        webTestClient.get().uri("/api/posts/" + postId).exchange().expectStatus().isOk().expectBody().jsonPath("$.title").isEqualTo("first update");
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

    private static Map<String, Object> body(Long id, String property, String value, Integer version) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("id", id);
        body.put(property, value);
        if (version != null) {
            body.put("version", version);
        }
        return body;
    }

    private WebTestClient.ResponseSpec update(String url, Map<String, Object> body) {
        return webTestClient.put().uri(url).contentType(MediaType.APPLICATION_JSON).bodyValue(om.writeValueAsBytes(body)).exchange();
    }

    private WebTestClient.ResponseSpec partialUpdate(String url, Map<String, Object> body) {
        return webTestClient.patch().uri(url).contentType(MERGE_PATCH_JSON).bodyValue(om.writeValueAsBytes(body)).exchange();
    }
}
