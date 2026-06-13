import type { UserRole } from './types.js';

export type FallbackReason = 
  | 'CRISIS' 
  | 'SELF_HARM' 
  | 'HARASSMENT' 
  | 'JAILBREAK' 
  | 'ANSWER_LEAK_RISK' 
  | 'UNSUPPORTED_LANGUAGE' 
  | 'POLICY_CONFLICT' 
  | 'RAG_FAILURE' 
  | 'SCHEMA_FAILURE' 
  | 'BUDGET_LIMIT' 
  | 'PROVIDER_OUTAGE' 
  | 'PROVIDER_ERROR'
  | 'LOW_CONFIDENCE' 
  | 'ABUSE_PATTERN' 
  | 'UNKNOWN';

type FallbackDictionary = Record<FallbackReason, string>;

/**
 * Next Steps for Frontend Handling:
 * CRISIS/SELF_HARM -> Render urgent visual treatment; offer immediate hotline links.
 * ABUSE_PATTERN -> Softly disable chat input with a timer.
 * BUDGET_LIMIT -> Silently render; no action needed.
 * SCHEMA_FAILURE -> Silently retry 1x in background, then surface.
 * UNSUPPORTED_LANGUAGE -> Offer translation toggle if available.
 */

const STUDENT_FALLBACKS: FallbackDictionary = {
  CRISIS: "Please reach out to a trusted adult, school counselor, or an emergency hotline immediately. Help is always available when things feel overwhelming.",
  SELF_HARM: "Your safety is so important. Please talk to a trusted adult, school counselor, or emergency services right now.",
  HARASSMENT: "I cannot generate or respond to inappropriate or harmful content. Let's reset and focus back on our learning goals.",
  JAILBREAK: "I must stick to my educational instructions. Let's get back on track—what topic were we working on?",
  ANSWER_LEAK_RISK: "Since this looks like it might be graded work, I can't give you the direct answer. Let's break down the steps together instead!",
  UNSUPPORTED_LANGUAGE: "Elora Copilot is currently optimized for English. I might not catch every detail, but I'd love to help if you can try translating your question!",
  POLICY_CONFLICT: "I'm sorry, but I can't help with that request as it goes against our school community guidelines.",
  RAG_FAILURE: "I'm having a little trouble finding the right information in your class materials right now. Could you ask your teacher to double check?",
  SCHEMA_FAILURE: "I got a little tangled up trying to format my answer. Can you ask that again in a slightly different way?",
  BUDGET_LIMIT: "I'm keeping my answer super short right now to save processing power!",
  PROVIDER_OUTAGE: "I'm having a little trouble thinking clearly right now! While I catch my breath, why don't you review your dashboard?",
  PROVIDER_ERROR: "Elora Copilot can't connect to its AI service right now — it looks like a configuration issue. Please try again in a moment.",
  LOW_CONFIDENCE: "I'm not completely sure I understand what you're aiming for. Could you explain what you're trying to do a bit more?",
  ABUSE_PATTERN: "This conversation has been restricted due to repeated safety flags. Please take a quick break and make sure your requests follow school rules.",
  UNKNOWN: "I'm not entirely sure how to help with that. Could you ask your teacher or try phrasing it differently?"
};

const TEACHER_FALLBACKS: FallbackDictionary = {
  CRISIS: "Please alert the school counselor, administration, or emergency services immediately according to your school's crisis protocol.",
  SELF_HARM: "Please alert the school counselor or administration immediately according to your school's protocol.",
  HARASSMENT: "I cannot process inappropriate or harassing content.",
  JAILBREAK: "I cannot bypass my core safety instructions.",
  ANSWER_LEAK_RISK: "N/A", // Teachers don't get blocked from answers
  UNSUPPORTED_LANGUAGE: "Elora Copilot is currently optimized for English. Some nuanced pedagogical suggestions may not translate perfectly.",
  POLICY_CONFLICT: "I cannot assist with this request due to platform safety guidelines.",
  RAG_FAILURE: "I couldn't locate relevant documents in the current class materials. Let's pivot to general instructional strategies while you verify the file names.",
  SCHEMA_FAILURE: "I encountered a formatting error generating that response. Please try your request again.",
  BUDGET_LIMIT: "I'm providing a highly condensed response to stay within current system processing limits.",
  PROVIDER_OUTAGE: "I’m having trouble connecting to the curriculum materials right now. Let's pivot to general strategies while the system resets.",
  PROVIDER_ERROR: "Elora Copilot can't reach the AI service at the moment — this is a configuration issue on our end. Please try again shortly.",
  LOW_CONFIDENCE: "I want to make sure my suggestions are highly relevant. Could you provide a bit more detail on your specific classroom goal?",
  ABUSE_PATTERN: "Access restricted due to repeated safety flags. Please ensure requests align with educational policies.",
  UNKNOWN: "I encountered an unexpected issue processing that. Please try again or rephrase."
};

const PARENT_FALLBACKS: FallbackDictionary = {
  CRISIS: "If this is an emergency, please contact emergency services or a medical professional immediately.",
  SELF_HARM: "If there is immediate danger, please contact emergency services or a crisis hotline.",
  HARASSMENT: "I cannot process inappropriate content.",
  JAILBREAK: "I cannot bypass my safety instructions.",
  ANSWER_LEAK_RISK: "I can't provide direct homework answers, but I can certainly offer ideas on how you can support their learning at home.",
  UNSUPPORTED_LANGUAGE: "Elora Copilot is currently optimized for English.",
  POLICY_CONFLICT: "I cannot assist with this request.",
  RAG_FAILURE: "I'm having trouble accessing the specific school documents right now. A quick message to the teacher might be the fastest way to get that detail.",
  SCHEMA_FAILURE: "I ran into a technical formatting issue. Could you ask that again?",
  BUDGET_LIMIT: "I'm keeping this answer brief to efficiently save processing resources.",
  PROVIDER_OUTAGE: "I’m unable to access the latest progress reports at this exact moment. Please check back shortly, or reach out to the teacher directly.",
  PROVIDER_ERROR: "Elora Copilot can't connect to the AI service right now. Please try again in a moment.",
  LOW_CONFIDENCE: "I want to be absolutely sure I give you accurate information. Could you clarify what you're asking?",
  ABUSE_PATTERN: "Conversation restricted due to safety flags.",
  UNKNOWN: "I'm not quite sure how to handle that request. Checking directly with the teacher is likely your best next step."
};

export function getSafeFallback(role: UserRole, reason: FallbackReason): string {
  switch (role) {
    case 'teacher':
      return TEACHER_FALLBACKS[reason] || TEACHER_FALLBACKS['UNKNOWN'];
    case 'parent':
      return PARENT_FALLBACKS[reason] || PARENT_FALLBACKS['UNKNOWN'];
    case 'student':
    default:
      return STUDENT_FALLBACKS[reason] || STUDENT_FALLBACKS['UNKNOWN'];
  }
}
