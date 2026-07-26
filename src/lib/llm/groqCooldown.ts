/**
 * Groq Rate-Limit Cooldown Tracker
 *
 * Lightweight in-memory circuit breaker for Groq LPU provider.
 * When Groq returns HTTP 429 (rate limit) or consecutive 503 errors,
 * a 60-second cooldown is activated. During cooldown, the router
 * proactively skips Groq and routes directly to fallback providers.
 */

const GROQ_DEFAULT_COOLDOWN_MS = 60_000;

let groqCooldownUntil = 0;

/**
 * Returns true if Groq is currently in a rate-limit cooldown window
 * and should be skipped by the router.
 */
export const isGroqInCooldown = (): boolean => {
  return Date.now() < groqCooldownUntil;
};

/**
 * Activates a cooldown window for Groq. During this period,
 * `isGroqInCooldown()` returns true and the router should skip Groq.
 *
 * @param durationMs - Cooldown duration in milliseconds (default: 60s)
 */
export const activateGroqCooldown = (durationMs: number = GROQ_DEFAULT_COOLDOWN_MS): void => {
  const until = Date.now() + durationMs;
  // Only extend, never shorten an existing cooldown
  if (until > groqCooldownUntil) {
    groqCooldownUntil = until;
    console.warn(
      `[groq-cooldown] Circuit breaker activated. Groq skipped for ${Math.round(durationMs / 1000)}s until ${new Date(groqCooldownUntil).toISOString()}`
    );
  }
};

/**
 * Returns remaining cooldown time in milliseconds (0 if not in cooldown).
 * Useful for telemetry and logging.
 */
export const getGroqCooldownRemainingMs = (): number => {
  const remaining = groqCooldownUntil - Date.now();
  return remaining > 0 ? remaining : 0;
};
