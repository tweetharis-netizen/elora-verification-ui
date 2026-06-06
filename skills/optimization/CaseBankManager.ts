import { CopilotTelemetryEvent, SuggestionEditedEvent, SuggestionAcceptedEvent } from "../telemetry/events";

export interface CaseBankEntry {
  id: string;
  skillName: string;
  inputContext: any;
  finalOutput: string;
  qualityScore: number;
}

export class CaseBankManager {
  private cases: CaseBankEntry[] = [];

  // Analyze telemetry to identify "Golden" cases
  analyzeTelemetryForGoldenCases(events: CopilotTelemetryEvent[]) {
    // Group events by session/suggestion
    // In reality, this would query a data warehouse

    // Look for SuggestionAccepted with no prior edits, or SuggestionEdited with very low edit_distance
    for (const event of events) {
      if (event.type === "SuggestionEdited") {
        const editEvent = event as SuggestionEditedEvent;
        // If they edited it, but only slightly (e.g. typos, minor tweaks)
        if (editEvent.edit_distance < 10) {
           console.log(`Promoting suggestion ${editEvent.suggestion_id} to Case Bank (Low Edit Distance).`);
           this.cases.push({
             id: `case_${editEvent.suggestion_id}`,
             skillName: "unknown", // would come from joined data
             inputContext: {},
             finalOutput: editEvent.final_text,
             qualityScore: 90
           });
        }
      } else if (event.type === "SuggestionAccepted") {
        const acceptEvent = event as SuggestionAcceptedEvent;
        console.log(`Promoting suggestion ${acceptEvent.suggestion_id} to Case Bank (Direct Accept).`);
      }
    }
  }

  getFewShotExamples(skillName: string, limit: number = 2): CaseBankEntry[] {
    return this.cases.filter(c => c.skillName === skillName).slice(0, limit);
  }
}

export const caseBankManager = new CaseBankManager();
