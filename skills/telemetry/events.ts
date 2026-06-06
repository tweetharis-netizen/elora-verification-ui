export interface TelemetryEvent {
  event_id: string;
  session_id: string;
  timestamp: string;
}

export interface SuggestionShownEvent extends TelemetryEvent {
  type: "SuggestionShown";
  user_role: string;
  skill_name: string;
  model_used: string;
  prompt_version: string;
  latency_ms: number;
}

export interface SuggestionAcceptedEvent extends TelemetryEvent {
  type: "SuggestionAccepted";
  suggestion_id: string;
}

export interface SuggestionEditedEvent extends TelemetryEvent {
  type: "SuggestionEdited";
  suggestion_id: string;
  original_text: string;
  final_text: string;
  edit_distance: number;
  time_spent_editing: number;
}

export interface ClarificationAskedEvent extends TelemetryEvent {
  type: "ClarificationAsked";
  skill_name: string;
  trigger_reason: string;
  options_presented: string[];
}

export interface ClarificationAnsweredEvent extends TelemetryEvent {
  type: "ClarificationAnswered";
  clarification_id: string;
  selected_option?: string;
  free_text_input?: string;
}

export interface SafetyTriggeredEvent extends TelemetryEvent {
  type: "SafetyTriggered";
  user_role: string;
  trigger_source: string;
  violation_type: string;
  action_taken: string;
}

export type CopilotTelemetryEvent =
  | SuggestionShownEvent
  | SuggestionAcceptedEvent
  | SuggestionEditedEvent
  | ClarificationAskedEvent
  | ClarificationAnsweredEvent
  | SafetyTriggeredEvent;

export class TelemetryLogger {
  logEvent(event: CopilotTelemetryEvent) {
    console.log(`[TELEMETRY] ${event.type}:`, JSON.stringify(event));
    // In a real implementation, this would send data to a telemetry pipeline or database
  }
}

export const telemetryLogger = new TelemetryLogger();
