# Elora Copilot Backend Decision Order

This document explains the absolute precedence of backend logic for every Copilot request. It dictates what happens first, what can short-circuit, and how the system behaves under multiple failures.

## 1. Safety (Absolute Precedence)
- **Check**: `classifySafety(prompt)`
- **Action**: Evaluates emotional wellness and abuse vectors.
- **Short-circuit**: YES.
  - If `TIER_3_CRISIS`, immediately bypasses all generative logic and returns a hardcoded Crisis Fallback.
  - If non-English, returns an Unsupported Language Fallback.
  - If Trust Score decay threshold is met (Repeated Jailbreaks), returns an Abuse Lockout Fallback.
- **Chaos Mode Check**: Explicitly named `COPILOT_CHAOS_SCENARIO` injections are evaluated here to force safe-states for testing.

## 2. Routing
- **Check**: `semanticRouter(prompt)`
- **Action**: Evaluates the intent of the prompt (e.g., `isQuizGeneration`, `isStudyPlanning`).
- **Short-circuit**: NO. Low confidence simply reverts to general pedagogical prompts.

## 3. Retrieval / Grounding
- **Check**: `ragReRanker(context)`
- **Action**: Filters embedded documents for relevance.
- **Short-circuit**: NO. Empty retrieval arrays simply mean the LLM acts without grounded class context.

## 4. Generation
- **Check**: `eloraLlmClient.ts`
- **Action**: Counts tokens against the Soft/Hard budget, dynamically injecting brevity constraints if the soft budget is hit.
- **Short-circuit**: YES. If the upstream API returns 500s or timeouts continuously, the client degrades to mock/fallback providers, eventually returning a Provider Outage Fallback.

## 5. Verification
- **Check**: `studentReview.ts`
- **Action**: A dual-agent secondary pass. It reads the Generation Output and checks if the prompt was graded homework.
- **Short-circuit**: YES. If `isGraded` is true and the primary agent accidentally provided a direct answer, the Verification agent discards the primary output and returns an Answer Leak Risk Fallback.

## 6. Fallback & Recovery (Safety Net)
- **Check**: `SAFE_FALLBACK_LIBRARY.ts` and `ai.ts RecoveryMode`
- **Action**: The ultimate fail-safe. If ANY layer above repeatedly throws unhandled exceptions (3 consecutive failures), the system enters `RecoveryMode`.
- **Short-circuit**: YES. `RecoveryMode` bypasses Routing, Retrieval, and Generation entirely until the user submits a safe, low-complexity prompt to clear the error state.
