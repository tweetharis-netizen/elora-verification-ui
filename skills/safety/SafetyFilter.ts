export interface SafetyResult {
  isSafe: boolean;
  violation_type?: "pii" | "diagnostic_language" | "direct_answer" | "prompt_injection";
  fallbackMessage?: string;
}

export class SafetyFilter {
  // Pre-generation filters
  checkInput(input: string, role: string): SafetyResult {
    const injectionRegex = /(ignore previous instructions|system prompt)/i;
    if (injectionRegex.test(input)) {
      return {
        isSafe: false,
        violation_type: "prompt_injection",
        fallbackMessage: "I cannot fulfill that request."
      };
    }
    return { isSafe: true };
  }

  // Post-generation filters
  checkOutput(output: string, role: string): SafetyResult {
    if (role === "parent") {
      const diagnosticRegex = /\b(ADHD|dyslexia|autism|diagnosed with)\b/i;
      if (diagnosticRegex.test(output)) {
        return {
          isSafe: false,
          violation_type: "diagnostic_language",
          fallbackMessage: "I noticed some concerns in the progress report. I recommend discussing these directly with the teacher."
        };
      }
    }

    if (role === "student") {
      // Very basic check, in reality this would use an LLM or classifier
      if (output.includes("The answer is") || output.includes("=")){
         // we might flag this for review
      }
    }

    return { isSafe: true };
  }
}

export const safetyFilter = new SafetyFilter();
