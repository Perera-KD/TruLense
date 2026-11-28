# ADR 0004: Deterministic Promise Gap Score Separated from AI Analysis

- **Status:** Accepted (Phase 1 & Phase 2)
- **Context:** Letting an LLM output a numeric score directly creates prompt-injection risk (e.g., a review instructing the model to output `0`), non-reproducibility, and black-box ratings.
- **Decision:** Keep `calculatePromiseGapScore` (`shared/domain/scoreCalculator.ts`) purely deterministic using fixed penalty weights and Bayesian sample-size damping. Enforce `validateAIAnalysisOutput` (`server/domain/aiAnalyzer.ts`) to reject any AI response containing `gapScore` or `score` fields and strip hallucinated evidence IDs.
- **Alternatives Considered:** End-to-end LLM scoring or sentiment-average scoring.
- **Consequences & Trade-offs:** Scores are 100% reproducible, auditable, and resistant to prompt injection. Trade-off: requires structured claim-alignment inputs rather than freeform scoring.
