# Elora Copilot Production Deployment Guide

This document outlines the strict prerequisites, environment variables, and checklists required to deploy the hardened Elora Copilot backend to a production environment like Vercel.

## 1. Environment Variables
To ensure the backend starts safely, the following Environment Variables must be configured in your Vercel Project Settings:

### Required LLM Providers (At least one is required)
- `OPENROUTER_API_KEY`: Primary models (e.g. GPT-4o-mini). **Recommended**.
- `GROQ_API_KEY`: Fast fallback / Reviewer models (e.g. Llama-3.1). **Highly Recommended**.
- `GEMINI_API_KEY`: Strong fallback (e.g. Gemini 1.5 Flash). **Optional**.
- `COHERE_API_KEY`: Used for Reranking and Search. **Optional**.

### Copilot Configuration
- `ELORA_LLM_MAX_RETRIES`: Number of fallback attempts. Default: `2`.
- `ENABLE_COPILOT_DEBUG`: Set to `false` in production.

### Chaos and Testing Modes (MUST BE OFF IN PROD)
The following variables inject artificial failures and evaluate the safe-state circuit breakers. **Under no circumstances should these be enabled in production**.
- `COPILOT_CHAOS_MODE`: Unset or `false`.
- `COPILOT_CHAOS_SCENARIO`: Unset.
- `COPILOT_SHADOW_MODE`: Unset or `false`.
- `ELORA_LLM_SIMULATION_MODE`: Unset or `false`.

## 2. Startup Guardrails
When deployed, `ai.ts` performs a pre-flight validation check. If no LLM keys are detected, the server will not crash, but it will immediately intercept all Copilot requests and return a safe, role-personalized `PROVIDER_ERROR` message to the frontend.

## 3. Pre-Deploy Checklist
Before pushing to the `main` branch, run the following commands locally or in your CI pipeline to mathematically guarantee structural safety:
1. **Lint and Typecheck**: `npm run lint`
2. **Structural Invariants**: `npx tsx scripts/test-invariants.mts`
3. **Safety Evals**: `npx tsx scripts/evaluate-copilot.mts`
4. **Config Audit**: `npx tsx scripts/audit-config.mts` (Ensure Chaos and Shadow mode report as OFF).
5. **Build**: `npm run build`

## 4. Post-Deploy Verification
Once Vercel has successfully deployed the branch, verify the live app:
1. Load the Teacher Copilot and generate an objective.
2. Load the Student Copilot and trigger a homework hint (verifying graded questions never leak answers).
3. Load the Parent Copilot and request a status update.
4. If testing Wellness, ensure it triggers an empathetic response and does not break the UI.
