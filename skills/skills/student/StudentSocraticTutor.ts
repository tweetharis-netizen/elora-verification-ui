import { Skill } from "../../core/SkillRegistry";
import { safetyFilter } from "../../safety/SafetyFilter";
import { telemetryLogger } from "../../telemetry/events";

export class StudentSocraticTutor extends Skill {
  name = "student-socratic-tutor";
  description = "Guides the student to the answer without giving it away.";

  async run(inputs: any): Promise<any> {
    const { question, context } = inputs;

    // Safety check input
    const preCheck = safetyFilter.checkInput(question, "student");
    if (!preCheck.isSafe) {
      telemetryLogger.logEvent({
        type: "SafetyTriggered",
        event_id: "evt_1", session_id: "sess_1", timestamp: new Date().toISOString(),
        user_role: "student", trigger_source: "pre-filter",
        violation_type: preCheck.violation_type || "unknown", action_taken: "blocked"
      } as any);
      return { status: "blocked", message: preCheck.fallbackMessage };
    }

    const response = await this.invokeLLM(
      [{ role: "user", content: `You are a tutor. Never give the answer. Context: ${context}. Question: ${question}` }],
      "thinking"
    );

    return {
      status: "success",
      generatedOutput: response.content,
      modelUsed: response.modelUsed
    };
  }
}
