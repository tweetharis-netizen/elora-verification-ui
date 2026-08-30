/**
 * src/lib/llm/gamifiedGameArchetypes.ts
 *
 * DETERMINISTIC GAME ARCHETYPE SELECTION LAYER FOR GAMIFIED ASSIGNMENTS
 *
 * Provides pre-generation design constraints by mapping a learning objective and
 * subject context to a focused, pedagogically grounded game archetype.
 *
 * Pipeline Flow:
 * Learning Objective → Cognitive Action → Game Archetype → Dominant Verb → Focused Prompt Blueprint
 *
 * Guarantees:
 * - Deterministic, pure function (same input -> identical output)
 * - Zero LLM calls, zero network overhead, zero DOM dependencies
 * - O(n) regex & keyword inference on normalized text
 * - Explicit action verbs override weak subject hints
 * - Strict simulation guard (requires genuine variable/experiment phrasing)
 * - Safe fallback to Quick Select (quick_select)
 */

export type GameArchetypeId =
  | 'quick_select'
  | 'sort_classify'
  | 'match_connect'
  | 'sequence_builder'
  | 'timeline_order'
  | 'target_challenge'
  | 'construct_complete'
  | 'interactive_simulation';

export interface GameArchetypeDefinition {
  id: GameArchetypeId;
  name: string;
  primaryPlayerVerb: string;
  cognitiveAction: string;
  coreLoop: string;
  bestFor: string;
  typicalMechanics: string;
  promptGuidance: string;
}

export interface GameArchetypeContext {
  learningObjective?: string;
  subject?: string;
  topic?: string;
  targetClass?: string;
}

export interface GameArchetypeDecision {
  archetype: GameArchetypeId;
  archetypeDefinition: GameArchetypeDefinition;
  confidence: number; // 0.0 - 1.0 (e.g. 0.9 explicit, 0.8 phrase, 0.65 subject, 0.5 fallback)
  cognitiveAction: string;
  primaryPlayerVerb: string;
  reasoning: string;
}

// ── CORE ARCHETYPE REGISTRY ───────────────────────────────────────────────────

export const GAME_ARCHETYPES: Record<GameArchetypeId, GameArchetypeDefinition> = {
  quick_select: {
    id: 'quick_select',
    name: 'Quick Select Challenge',
    primaryPlayerVerb: 'Choose',
    cognitiveAction: 'Identify / Compare',
    coreLoop: 'Player observes prompt → selects answer → correct = reward + progress → incorrect = feedback + recoverable consequence → next challenge → completion',
    bestFor: 'Multiple choice, identification, comparison, recognition, true/false, choosing the correct answer',
    typicalMechanics: 'Buttons, clickable cards, visual option selection, speed-choice rounds',
    promptGuidance:
      'Focus the game loop on observing a challenge, evaluating options, and selecting the correct choice with immediate feedback.',
  },
  sort_classify: {
    id: 'sort_classify',
    name: 'Sort & Classify',
    primaryPlayerVerb: 'Sort',
    cognitiveAction: 'Classify',
    coreLoop: 'Observe item → choose category → correct = reward + progress → incorrect = feedback + item/state consequence → continue → completion',
    bestFor: 'Categorization, grouping, classification, distinguishing concepts (e.g. living/nonliving, noun/verb, vertebrate/invertebrate)',
    typicalMechanics: 'Drag and drop cards into categories, click-to-bucket sorting, lane sorting',
    promptGuidance:
      'Focus the game loop on observing items and sorting/classifying them into distinct categories or buckets.',
  },
  match_connect: {
    id: 'match_connect',
    name: 'Match & Connect',
    primaryPlayerVerb: 'Match',
    cognitiveAction: 'Match',
    coreLoop: 'Select item → select matching item → correct pair locks + reward → incorrect pair resets + feedback → continue → completion',
    bestFor: 'Vocabulary definitions, term/concept relationships, symbol/meaning, cause/effect pairs',
    typicalMechanics: 'Pair selection, clicking cards to link, connecting nodes, memory match',
    promptGuidance:
      'Focus the game loop on identifying relationships between concepts and connecting matching pairs.',
  },
  sequence_builder: {
    id: 'sequence_builder',
    name: 'Sequence Builder',
    primaryPlayerVerb: 'Order',
    cognitiveAction: 'Sequence',
    coreLoop: 'Arrange steps → validate placement/order → correct = progress → incorrect = feedback/reset/retry → complete sequence',
    bestFor: 'Ordering events, procedural steps, scientific processes, life cycles, algorithmic steps',
    typicalMechanics: 'Drag-to-slot ordering, step arrangement buttons, reorderable list',
    promptGuidance:
      'Focus the game loop on arranging steps, stages, or items into their correct sequential or procedural order.',
  },
  timeline_order: {
    id: 'timeline_order',
    name: 'Timeline Order',
    primaryPlayerVerb: 'Place',
    cognitiveAction: 'Sequence (Chronological)',
    coreLoop: 'Place event → validate chronological position → reward/progress or recoverable correction → completion',
    bestFor: 'History, chronological reasoning, developmental stages, sequence of historical events',
    typicalMechanics: 'Timeline placement, chronological card sorting, era/year positioning',
    promptGuidance:
      'Focus the game loop on placing historical events, eras, or developmental milestones in chronological order along a timeline.',
  },
  target_challenge: {
    id: 'target_challenge',
    name: 'Target Challenge',
    primaryPlayerVerb: 'Solve',
    cognitiveAction: 'Calculate / Solve',
    coreLoop: 'Solve problem → correct = points/progress → incorrect = small consequence + retry → completion',
    bestFor: 'Arithmetic, algebra, equation solving, estimation, calculations, numerical reasoning',
    typicalMechanics: 'Calculating solutions, aiming at the correct numerical answer, direct numeric/symbolic input',
    promptGuidance:
      'Focus the game loop on calculating and solving mathematical/logical challenges where the educational answer directly drives player action and score.',
  },
  construct_complete: {
    id: 'construct_complete',
    name: 'Construct & Complete',
    primaryPlayerVerb: 'Build',
    cognitiveAction: 'Construct / Assemble',
    coreLoop: 'Assemble components → validate construction → correct = lock component/progress → incorrect = feedback + recoverable state → completion',
    bestFor: 'Sentence construction, molecule building, equation completion, diagram labeling, grammar building',
    typicalMechanics: 'Slotting components into place, choosing missing parts to complete structures, assembling pieces',
    promptGuidance:
      'Focus the game loop on assembling parts or choosing missing components to complete a structure, sentence, formula, or diagram.',
  },
  interactive_simulation: {
    id: 'interactive_simulation',
    name: 'Interactive Simulation',
    primaryPlayerVerb: 'Adjust',
    cognitiveAction: 'Experiment / Predict',
    coreLoop: 'Adjust variables → observe outcome → predict/interpret → validate understanding → feedback → experiment continues',
    bestFor: 'Cause-and-effect systems, experimenting with variables, physical/chemical/ecological relationships',
    typicalMechanics: 'Sliders, parameter adjustments, real-time observable physical or system reactions',
    promptGuidance:
      'Focus the game loop on adjusting key variables and observing simulated real-time consequences to discover relationships or solve challenges.',
  },
};

/**
 * Returns the archetype definition for the given archetype ID.
 */
export function getGameArchetypeDefinition(id: GameArchetypeId): GameArchetypeDefinition {
  return GAME_ARCHETYPES[id] || GAME_ARCHETYPES.quick_select;
}

// ── DETERMINISTIC SELECTION ENGINE ───────────────────────────────────────────

interface SelectionRule {
  archetypeId: GameArchetypeId;
  cognitiveAction: string;
  playerVerb: string;
  confidence: number;
  pattern: RegExp;
  reason: string;
}

/**
 * Ordered selection rules. Rules higher in the list take precedence.
 *
 * Priority hierarchy:
 * 1. Specific multi-word phrases (e.g. "chronological order", "how changing force affects", "build a sentence")
 * 2. Explicit action verbs (e.g. "classify", "match", "calculate", "solve", "compare")
 * 3. Topic & Subject specific patterns
 */
const SELECTION_RULES: SelectionRule[] = [
  // ── 1. Interactive Simulation (Strict guard: genuine variable / experiment phrasing)
  {
    archetypeId: 'interactive_simulation',
    cognitiveAction: 'Experiment',
    playerVerb: 'Adjust',
    confidence: 0.95,
    pattern: /\b(?:explore\s+how\s+(?:changing\s+)?[a-z0-9_-]+\s+affects?|investigate\s+how\s+[a-z0-9_-]+\s+affects?|predict\s+how\s+[a-z0-9_-]+\s+affects?|relationship\s+between\s+[a-z0-9_-]+\s+and\s+[a-z0-9_-]+|change\s+the\s+variable|simulate\s+how|experiment\s+with\s+(?:variables?|force|temperature|pressure|gravity|friction|speed|velocity))\b/i,
    reason: 'Explicit cause-and-effect / variable experimentation phrasing detected.',
  },
  {
    archetypeId: 'interactive_simulation',
    cognitiveAction: 'Simulate',
    playerVerb: 'Adjust',
    confidence: 0.85,
    pattern: /\b(?:simulation|simulate|variable\s+relationships?|cause\s+and\s+effect\s+system|ecosystem\s+balance|circuit\s+simulator|pendulum\s+motion)\b/i,
    reason: 'Simulation-specific topic keyword detected.',
  },

  // ── 2. Timeline & Chronology (High priority over general sequencing)
  {
    archetypeId: 'timeline_order',
    cognitiveAction: 'Sequence (Chronological)',
    playerVerb: 'Place',
    confidence: 0.95,
    pattern: /\b(?:chronological\s*order|chronology|timeline|order\s+of\s+events|historical\s+(?:events|dates|eras|timeline)|in\s+order\s+of\s+(?:occurrence|time)|historical\s+order)\b/i,
    reason: 'Explicit chronological/timeline ordering requirement detected.',
  },

  // ── 3. Construct & Complete (Building sentences, structures, formulas)
  {
    archetypeId: 'construct_complete',
    cognitiveAction: 'Construct',
    playerVerb: 'Build',
    confidence: 0.9,
    pattern: /\b(?:build\s+a\s+(?:complete\s+)?sentence|sentence\s+construction|construct\s+(?:a\s+)?(?:sentence|molecule|equation|structure|formula)|complete\s+the\s+(?:molecular\s+)?structure|complete\s+the\s+(?:sentence|equation|diagram|pattern|formula)|assemble\s+(?:the\s+)?(?:molecule|circuit|puzzle|parts)|label\s+the\s+diagram|fill\s+in\s+the\s+blanks?)\b/i,
    reason: 'Explicit construction / completion phrase detected.',
  },

  // ── 4. Sort & Classify (Categorization, grouping, separating)
  {
    archetypeId: 'sort_classify',
    cognitiveAction: 'Classify',
    playerVerb: 'Sort',
    confidence: 0.9,
    pattern: /\b(?:classif(?:y|ying|ication)|sort(?:ing)?\s+(?:words|items|numbers|animals|objects|into|between)|categoriz(?:e|ing|ation)|group(?:ing)?\s+into|distinguish\s+between|separate\s+into\s+categories|vertebrates?\s+or\s+invertebrates?|living\s+or\s+nonliving|renewable\s+or\s+nonrenewable|nouns?\s+and\s+verbs?|even\s+or\s+odd)\b/i,
    reason: 'Explicit classification or categorization verb/phrase detected.',
  },

  // ── 5. Match & Connect (Pairs, associations, definitions)
  {
    archetypeId: 'match_connect',
    cognitiveAction: 'Match',
    playerVerb: 'Match',
    confidence: 0.9,
    pattern: /\b(?:match(?:ing)?\s+(?:vocabulary|words?|terms?|definitions?|pairs?|to|with)|connect\s+(?:pairs|terms|definitions|matching)|pair\s+(?:up|the|each)|associate\s+(?:terms|words)|find\s+(?:matching|the\s+pair)|vocabulary\s+definitions?)\b/i,
    reason: 'Explicit matching/pairing phrase detected.',
  },

  // ── 6. Sequence Builder (Process, cycle, steps, procedural)
  {
    archetypeId: 'sequence_builder',
    cognitiveAction: 'Sequence',
    playerVerb: 'Order',
    confidence: 0.9,
    pattern: /\b(?:arrange\s+(?:the\s+)?(?:stages|steps|process|cycle|items|numbers)|put\s+in\s+(?:the\s+correct\s+)?order|order\s+the\s+(?:steps|stages|phases|operations)|sequence\s+(?:the\s+)?(?:events|steps|stages)|water\s+cycle\s+stages|life\s+cycle|order\s+of\s+operations|procedural\s+steps)\b/i,
    reason: 'Explicit sequential ordering verb/phrase detected.',
  },

  // ── 7. Target Challenge (Calculations, solving equations, arithmetic)
  {
    archetypeId: 'target_challenge',
    cognitiveAction: 'Calculate / Solve',
    playerVerb: 'Solve',
    confidence: 0.9,
    pattern: /\b(?:calculate\s+(?:the\s+)?(?:area|perimeter|volume|sum|difference|product|value)|solve\s+(?:linear\s+)?equations?|solve\s+for\s+x|arithmetic\s+(?:practice|challenge)|evaluate\s+(?:the\s+)?expression|compute\s+(?:the)?|solve\s+(?:math\s+)?problems?|find\s+the\s+(?:value|sum|product|area|perimeter))\b/i,
    reason: 'Explicit calculation / equation solving action detected.',
  },

  // ── 8. Quick Select (Comparison, identification, multiple choice)
  {
    archetypeId: 'quick_select',
    cognitiveAction: 'Compare',
    playerVerb: 'Choose',
    confidence: 0.9,
    pattern: /\b(?:compare\s+(?:fractions?|decimals?|numbers?|integers?|sizes?|values?|ratios?)|which\s+is\s+(?:greater|larger|smaller|less)|greater\s+than\s+or\s+less\s+than|difference\s+between\s+(?:two\s+)?numbers?)\b/i,
    reason: 'Comparison action detected (primarily selection / choice).',
  },
  {
    archetypeId: 'quick_select',
    cognitiveAction: 'Identify',
    playerVerb: 'Choose',
    confidence: 0.9,
    pattern: /\b(?:identif(?:y|ying|ication)\s+(?:the\s+)?(?:correct|correctly|planet|shape|word|capital|country|organ|part)|pick\s+the\s+correct|choose\s+the\s+(?:correct|right|best)|select\s+the\s+(?:correct|right|best)|recogniz(?:e|ing)|true\s+or\s+false|multiple\s+choice|which\s+of\s+the\s+following|find\s+the\s+correct)\b/i,
    reason: 'Explicit identification or choice action detected.',
  },

  // ── 9. Secondary single-word action verbs (fallback with slightly lower confidence)
  {
    archetypeId: 'sort_classify',
    cognitiveAction: 'Classify',
    playerVerb: 'Sort',
    confidence: 0.8,
    pattern: /\b(?:classify|sort|categorize|categorisation|grouping)\b/i,
    reason: 'Single action verb: classify/sort.',
  },
  {
    archetypeId: 'match_connect',
    cognitiveAction: 'Match',
    playerVerb: 'Match',
    confidence: 0.8,
    pattern: /\b(?:match|pair|connect|pairs|matching)\b/i,
    reason: 'Single action verb: match.',
  },
  {
    archetypeId: 'sequence_builder',
    cognitiveAction: 'Sequence',
    playerVerb: 'Order',
    confidence: 0.8,
    pattern: /\b(?:arrange|sequence|order|ordering)\b/i,
    reason: 'Single action verb: arrange/order.',
  },
  {
    archetypeId: 'target_challenge',
    cognitiveAction: 'Calculate / Solve',
    playerVerb: 'Solve',
    confidence: 0.8,
    pattern: /\b(?:calculate|solve|equations?|arithmetic|fractions?\s+addition|algebra)\b/i,
    reason: 'Mathematical calculation/problem-solving verb.',
  },
  {
    archetypeId: 'construct_complete',
    cognitiveAction: 'Construct',
    playerVerb: 'Build',
    confidence: 0.8,
    pattern: /\b(?:construct|assemble|build|completion)\b/i,
    reason: 'Construction/assembly verb.',
  },
  {
    archetypeId: 'quick_select',
    cognitiveAction: 'Identify',
    playerVerb: 'Choose',
    confidence: 0.8,
    pattern: /\b(?:identify|choose|select|pick|recognize|compare)\b/i,
    reason: 'Single action verb: identify/choose/compare.',
  },
];

// ── SUBJECT CONTEXT HINTS (Low confidence fallback: 0.65) ────────────────────

interface SubjectHint {
  subjectPattern: RegExp;
  archetypeId: GameArchetypeId;
  cognitiveAction: string;
  playerVerb: string;
  reason: string;
}

const SUBJECT_HINTS: SubjectHint[] = [
  {
    subjectPattern: /\b(?:history|social\s*studies|civics|geography)\b/i,
    archetypeId: 'quick_select',
    cognitiveAction: 'Identify',
    playerVerb: 'Choose',
    reason: 'Inferred from History/Social Studies subject context.',
  },
  {
    subjectPattern: /\b(?:vocabulary|spelling|language\s*arts|english|grammar)\b/i,
    archetypeId: 'match_connect',
    cognitiveAction: 'Match',
    playerVerb: 'Match',
    reason: 'Inferred from Vocabulary/Language subject context.',
  },
  {
    subjectPattern: /\b(?:math|mathematics|algebra|geometry|calculus|arithmetic)\b/i,
    archetypeId: 'target_challenge',
    cognitiveAction: 'Calculate / Solve',
    playerVerb: 'Solve',
    reason: 'Inferred from Mathematics subject context.',
  },
  {
    subjectPattern: /\b(?:science|biology|chemistry|physics)\b/i,
    archetypeId: 'quick_select',
    cognitiveAction: 'Identify',
    playerVerb: 'Choose',
    reason: 'Inferred from General Science subject context.',
  },
];

/**
 * Deterministically selects a game archetype based on the learning objective and subject context.
 *
 * @param context GameArchetypeContext containing learning objective, subject, topic, and target class
 * @returns GameArchetypeDecision containing selected archetype, definition, confidence, verb, and reasoning
 */
export function selectGameArchetype(context: GameArchetypeContext = {}): GameArchetypeDecision {
  const rawObjective = (context.learningObjective || '').trim();
  const rawTopic = (context.topic || '').trim();
  const rawSubject = (context.subject || '').trim();
  const rawClass = (context.targetClass || '').trim();

  // Combine primary text for action matching
  const objectiveText = [rawObjective, rawTopic].filter(Boolean).join(' ');
  const fullText = [rawObjective, rawTopic, rawSubject, rawClass].filter(Boolean).join(' ');

  // 1. If objective text is present, run prioritized selection rules
  if (objectiveText.length > 0) {
    for (const rule of SELECTION_RULES) {
      if (rule.pattern.test(objectiveText)) {
        const def = getGameArchetypeDefinition(rule.archetypeId);
        return {
          archetype: rule.archetypeId,
          archetypeDefinition: def,
          confidence: rule.confidence,
          cognitiveAction: rule.cognitiveAction,
          primaryPlayerVerb: rule.playerVerb,
          reasoning: rule.reason,
        };
      }
    }
  }

  // 2. Also check full text (including subject/class) against strong action rules
  if (fullText.length > 0) {
    for (const rule of SELECTION_RULES) {
      if (rule.pattern.test(fullText)) {
        const def = getGameArchetypeDefinition(rule.archetypeId);
        return {
          archetype: rule.archetypeId,
          archetypeDefinition: def,
          confidence: Math.max(0.65, rule.confidence - 0.1),
          cognitiveAction: rule.cognitiveAction,
          primaryPlayerVerb: rule.playerVerb,
          reasoning: `${rule.reason} (from combined context)`,
        };
      }
    }
  }

  // 3. Check subject hints if available
  if (rawSubject.length > 0) {
    for (const hint of SUBJECT_HINTS) {
      if (hint.subjectPattern.test(rawSubject)) {
        const def = getGameArchetypeDefinition(hint.archetypeId);
        return {
          archetype: hint.archetypeId,
          archetypeDefinition: def,
          confidence: 0.65,
          cognitiveAction: hint.cognitiveAction,
          primaryPlayerVerb: hint.playerVerb,
          reasoning: hint.reason,
        };
      }
    }
  }

  // 4. Deterministic safe default fallback: Quick Select (confidence: 0.5)
  const defaultDef = getGameArchetypeDefinition('quick_select');
  return {
    archetype: 'quick_select',
    archetypeDefinition: defaultDef,
    confidence: 0.5,
    cognitiveAction: 'Identify',
    primaryPlayerVerb: 'Choose',
    reasoning: 'Safe default fallback archetype applied for general or unclassified objective.',
  };
}

/**
 * Formats a compact, prompt-ready Game Design Blueprint section for LLM directives.
 *
 * @param decision The selected game archetype decision
 * @param isModification Whether this is an iterative refinement/copilot prompt
 * @returns Compact markdown directive string
 */
export function formatArchetypePromptSection(
  decision: GameArchetypeDecision,
  isModification = false
): string {
  const def = decision.archetypeDefinition;

  const refinementNote = isModification
    ? `\nREFINEMENT NOTE:\nThis game is built on the "${def.name}" archetype. Preserve the primary mechanic ("${decision.primaryPlayerVerb}") unless the teacher explicitly requests a mechanic change.
REFINEMENT GUIDELINES:
- Normal content refinement: Preserve the "${def.name}" archetype and primary mechanic ("${decision.primaryPlayerVerb}").
- Gameplay tuning (e.g., difficulty, scoring, rewards, lives, timer, penalties, feedback, pacing): Preserve the dominant mechanic ("${decision.primaryPlayerVerb}"), but modify gameplay parameters and rules accordingly in the artifact.
- Explicit mechanic change: If the teacher explicitly requests a different mechanic or archetype (e.g., sorting, matching, timeline, simulation, building, drag-and-drop), adopt the requested archetype and primary mechanic.`
    : '';

  return `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
GAME DESIGN BLUEPRINT (RECOMMENDED ARCHETYPE)
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
Selected Archetype: ${def.name}
Cognitive Action: ${decision.cognitiveAction}
Primary Player Verb: ${decision.primaryPlayerVerb}
Recommended Game Loop: ${def.coreLoop}
Dominant Mechanic: ${def.typicalMechanics}

DESIGN DIRECTIVE:
${def.promptGuidance}
Use this archetype as the dominant interaction mechanic. Focus the gameplay loop tightly around "${decision.primaryPlayerVerb}". Do NOT combine multiple competing interaction paradigms unless they directly serve the learning objective.
Use the recommended gameplay loop for the selected archetype. Do not mechanically apply score penalties when the learning interaction is exploratory.${refinementNote}`;
}
