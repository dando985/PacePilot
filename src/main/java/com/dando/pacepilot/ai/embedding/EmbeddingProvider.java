package com.dando.pacepilot.ai.embedding;

public interface EmbeddingProvider {

    double[] createEmbedding(String text);
}