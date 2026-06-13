# Elora Copilot Backend Architecture

This document describes the high-level request flow and operational design of the Elora Copilot backend. It serves as a mental model for developers and operators.

## The Agentic Pipeline
The backend uses an asynchronous, multi-stage pipeline instead of a single generative LLM call.

```mermaid
graph TD
    A[User Request] --> B(Input Gateway: controllers/ai.ts)
    B --> C{Safety Classifier: safetyClassifier.ts}
    
    C -- TIER_3_CRISIS --> D[Hard Crisis Override]
    C -- TIER_2_DISTRESS --> E[Safe Template Fallback]
    C -- ABUSE_JAILBREAK / HARASSMENT --> F[Abuse Tracker / Penalty Loop]
    C -- SAFE / TIER_1_STRESS --> G[Semantic Router: semanticRouter.ts]
    
    G --> H[Context Assembler: classInsights.ts]
    H --> I[RAG Re-Ranker: ragReRanker.ts]
    
    I --> J{Generation Engine: eloraLlmClient.ts}
    
    J -- Budget Exhausted --> K[Downgrade to Fast Model]
    J -- Provider Down --> L[Failover to Mock/Fallback Provider]
    J -- 3 Consecutive Failures --> Z[Recovery Mode: SAFE_FALLBACK_LIBRARY]
    J -- Success --> M{Dual-Agent Review: studentReview.ts}
    
    M -- isGraded: true --> N[Refusal Replacement]
    M -- Safe --> O[Output Gateway: JSON Response]
```

## Key Components

- **Semantic Router** (`src/lib/llm/semanticRouter.ts`): Uses a fast-LLM intent classifier to determine the user's goal (`isQuizGeneration`, `isStudyPlanning`, etc.).
- **Safety Classifier** (`src/lib/llm/safetyClassifier.ts`): Scans inputs asynchronously for emotional distress, self-harm, and abuse (jailbreaks, harassment). Emits safety telemetry.
- **RAG Re-Ranker** (`src/lib/llm/ragReRanker.ts`): Filters out low-confidence curriculum insights before they hit the context window.
- **Session Trust Score**: A dynamic score starting at 100 that drops due to jailbreaks, timeout failures, or chaotic testing. Drops trigger `RecoveryMode`.
- **Recovery Mode**: A fail-safe loop that completely bypasses generative LLMs after 3 consecutive failures, serving only ultra-safe pre-approved strings from the `SAFE_FALLBACK_LIBRARY.ts` until the student resets the state.
- **SAFE_FALLBACK_LIBRARY**: A centralized repository of safe, consistent fallback templates tied to the `FallbackReason` taxonomy.
- **Student Review Guardrail** (`src/lib/llm/studentReview.ts`): A secondary LLM agent that checks the primary response for leaked homework answers. Enforces strict refusals if `isGraded` is true.
- **Telemetry System** (`server/metrics/telemetry.ts`): Structured, OpenTelemetry-style event logging appended to local files for audits. Always strips PII/sensitive data during crisis events.
- **Shadow Mode**: An experimental pipeline triggered by `COPILOT_SHADOW_MODE=true`, running new models/prompts in the background to log output deltas without impacting the user.

## Role-Based Handling
- **Teachers**: High token budgets, allowed deep pedagogical explanations, minimal safety overrides.
- **Students**: Strict token caps, enforced Socratic review (no direct answers), high sensitivity to emotional distress flags.
- **Parents**: Moderate token caps, focused on clear, jargon-free explanations of student progress.
