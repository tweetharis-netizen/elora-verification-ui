# Copilot Policy & Prompt Changelog

This document tracks all intentional changes to prompt engineering, semantic routing weights, safety thresholds, and token budgets.

## Format
- **Date**: YYYY-MM-DD
- **Version**: e.g., Prompts v2.1
- **Change**: Description of the change.
- **Reason**: Why the change was made.
- **Impact Area**: [Safety | Generation | Routing | RAG | Budget]
- **Required Tests**: Which scripts must be re-run to validate.

---

## 2026-06-06
- **Version**: Config v1.0.0
- **Change**: Centralized abuse decay logic and budget soft/hard limits into `COPILOT_POLICIES`.
- **Reason**: Easier ops auditing via `audit-config.mts` without parsing code.
- **Impact Area**: Safety, Budget.
- **Required Tests**: `npx tsx scripts/test-invariants.mts`

## 2026-06-06
- **Version**: Safety v1.0.0
- **Change**: Replaced hardcoded strings with `SAFE_FALLBACK_LIBRARY.ts`.
- **Reason**: Ensures consistent taxonomy for telemetry and uniform, calm tone.
- **Impact Area**: Safety.
- **Required Tests**: `npx tsx scripts/prompt-diff-check.mts`
