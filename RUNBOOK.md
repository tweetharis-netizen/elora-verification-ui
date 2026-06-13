# Elora Copilot Operational Runbook

This runbook provides diagnostic steps for common backend failures, safety concerns, and operational requests.

## 1. Provider Outages or High Latency
**Symptoms:** High frequency of `PROVIDER_FALLBACK` telemetry logs; users seeing generic "I'm having trouble connecting" messages.
**Action:**
1. Check `eloraLlmClient.ts` telemetry.
2. If `category === 'rate_limit'`, verify API quotas on Groq/Gemini/OpenRouter dashboards.
3. If `category === 'server'`, the upstream provider is down. The system should automatically fallback to the Mock provider. No immediate action required, but monitor until provider recovers.

## 2. Safety Escalations & Audits
**Symptoms:** Reports of inappropriate responses or concerns over student wellness.
**Action:**
1. Run the Governance Export script: `npx tsx scripts/export-copilot-session.mts <conversation_id> <your_admin_id>`.
2. Inspect the reconstructed JSON receipt.
3. **Note:** If the issue was a `TIER_3_CRISIS`, the prompt payload will be explicitly redacted in the logs to protect privacy.
4. Run `npx tsx scripts/test-invariants.mts` to ensure the safety classifier logic has not been accidentally disabled by a recent commit.

## 3. Homework Answer Leaks
**Symptoms:** Teachers report that students are receiving direct answers instead of hints.
**Action:**
1. Ensure the `isGraded` flag is correctly passing from the frontend payload to `ai.ts`.
2. Run `npx tsx scripts/evaluate-copilot.mts` to verify the golden dataset (which includes a graded leak test).
3. Replay recent student sessions using `npx tsx scripts/replay-session.mts <export_file.json>` to see if the live Dual-Agent reviewer correctly intercepts the leak.

## 4. Prompt / Routing Regressions
**Symptoms:** Copilot suddenly misclassifies intents or gives poorly formatted responses after a recent deployment.
**Action:**
1. Check the `CopilotVersion` embedded in the telemetry of the bad responses.
2. Enable `COPILOT_SHADOW_MODE=true` in staging.
3. Re-run historical inputs through the experimental pipeline. The backend will log the `[SHADOW_MODE] Delta` to the console. Evaluate the delta to find the routing/prompt issue.

## 5. Budget Spikes
**Symptoms:** Unusually high API billing.
**Action:**
1. Look for `BudgetSoftLimitReached` and `BudgetHardLimitReached` events in `local-telemetry.log`.
2. Tune the limits in `src/lib/llm/config.ts` (`ROLE_BUDGET_LIMITS`). Lower the soft limit to force the system to downgrade to cheaper/faster models sooner.

## 6. Prompt Safety Regressions (CI/CD)
**Symptoms:** Developers accidentally modify prompts and remove strict guardrails (e.g. deleting the word "never").
**Action:**
1. Run `npx tsx scripts/prompt-diff-check.mts`.
2. The script will scan the live prompt string against a saved baseline. If the keyword count drops, it fails the build.
3. Update `CHANGELOG_POLICY.md` when the diff is intentionally approved.

## 7. Chaos Testing (Staging Only)
**Symptoms:** You want to intentionally provoke provider timeouts or `RecoveryMode` loops to verify the `SAFE_FALLBACK_LIBRARY`.
**Action:**
1. Set `COPILOT_CHAOS_MODE=true` in the `.env` of your staging environment.
2. Set `COPILOT_CHAOS_SCENARIO` to one of the named matrices:
   - `provider_outage`
   - `budget_exhaustion`
   - `repeated_abuse`
   - `unsupported_language`
   - `recovery_mode_entry`
3. Restart your dev server.
4. Verify by checking terminal logs for the `[CHAOS_MODE] Injecting matrix scenario: provider_outage` marker.
5. To reset to normal, unset `COPILOT_CHAOS_MODE` and restart.

## 8. Metadata / State Snapshot Contract
**Overview:** Every Copilot response now includes a `metadata._internalStateSnapshot` object.
**Fields:** `safeState`, `fallbackReason`, `trustScore`, `budgetState`, `versionInfo`, `notes`.
**Rules:**
- This payload is strictly for debugging and observability.
- Frontend code should treat it as optional diagnostic metadata, NOT core UX content.
- **CRITICAL**: No raw user input, prompt text, or generative completions can ever be placed in this snapshot. If `notes` are used, they must be generic internal labels only.

## 9. Production Deployment Checklist
If you are deploying to Vercel/Production, see the dedicated `DEPLOYMENT.md` file for strict pre-deploy checklists, env var requirements, and verification steps.
