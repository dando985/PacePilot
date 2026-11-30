package com.dando.pacepilot.ai.retrieval;

import java.util.List;

public interface SemanticRetriever {

    List<SemanticSearchResult> search(String query, int limit);
}