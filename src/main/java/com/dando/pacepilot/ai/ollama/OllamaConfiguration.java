package com.dando.pacepilot.ai.ollama;

import com.dando.pacepilot.ai.embedding.EmbeddingProvider;
import com.dando.pacepilot.ai.generation.TextGenerationProvider;
import com.dando.pacepilot.ai.generation.StructuredGenerationProperties;
import com.dando.pacepilot.ai.generation.StructuredGenerationProvider;

import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.client.RestClient;

@Configuration
public class OllamaConfiguration {

    @Bean
    public RestClient ollamaRestClient(OllamaProperties properties) {
        return RestClient.builder().baseUrl(properties.baseUrl().toString()).build();
    }

    @Bean
    public EmbeddingProvider embeddingProvider(@Qualifier("ollamaRestClient") RestClient restClient, OllamaProperties properties) {
        return new OllamaEmbeddingProvider(restClient, properties.embeddingModel());
    }

    @Bean
    public TextGenerationProvider textGenerationProvider(@Qualifier("ollamaRestClient") RestClient restClient, OllamaProperties properties) {
        return new OllamaTextGenerationProvider(restClient, properties.chatModel(), properties.maxOutputTokens());
    }

    @Bean
    public StructuredGenerationProvider structuredGenerationProvider(@Qualifier("ollamaRestClient") RestClient restClient, OllamaProperties properties, StructuredGenerationProperties structuredProperties) {
        return new OllamaStructuredGenerationProvider(restClient, properties.chatModel(), structuredProperties.maxOutputTokens());
    }
}