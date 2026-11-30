package com.dando.pacepilot.ai.generation;

public interface TextGenerationProvider {

    String generate(String systemMessage, String userMessage);
}