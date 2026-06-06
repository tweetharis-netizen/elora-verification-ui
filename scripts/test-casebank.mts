import { caseBankManager } from "../skills/optimization/CaseBankManager.js";
import { SuggestionEditedEvent, SuggestionAcceptedEvent } from "../skills/telemetry/events.js";

async function run() {
  const mockEvents = [
    {
      type: "SuggestionEdited",
      event_id: "evt_1",
      session_id: "sess_1",
      suggestion_id: "sug_123",
      timestamp: new Date().toISOString(),
      original_text: "A good lesson plan...",
      final_text: "A great lesson plan...",
      edit_distance: 3, // very low
      time_spent_editing: 15
    } as SuggestionEditedEvent,
    {
      type: "SuggestionAccepted",
      event_id: "evt_2",
      session_id: "sess_2",
      suggestion_id: "sug_999",
      timestamp: new Date().toISOString()
    } as SuggestionAcceptedEvent
  ];

  console.log("Analyzing telemetry...");
  caseBankManager.analyzeTelemetryForGoldenCases(mockEvents);

}

run();
