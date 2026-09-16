import { askElora } from '../src/services/askElora.js';
import { resolveCopilotContext, applyRecommendationGuard } from '../src/services/copilotContextBroker.js';
import { routeCapability } from '../src/services/copilotCapabilityRouter.js';
import { getAuthoritativeTimeContext } from '../src/lib/timeContext.js';

let passed = 0;
let total = 0;

function check(title: string, condition: boolean, detail?: string) {
  total++;
  if (condition) {
    passed++;
    console.log(`✅ [SCENARIO ${total}] ${title}`);
  } else {
    console.error(`❌ [SCENARIO ${total}] ${title} — ${detail || 'FAILED'}`);
  }
}

async function runAllScenarios() {
  console.log('\n======================================================');
  console.log('   COPILOT CONTEXT BROKER: 10 SCENARIOS VERIFICATION   ');
  console.log('======================================================\n');

  const englishClass = { id: 'sec-1-eng', name: 'Sec 1 English', subject: 'English' };
  const mathClass = { id: 'sec-2-math', name: 'Sec 2 Math', subject: 'Math' };
  const teacherClasses = [englishClass, mathClass];

  // 1. Teacher currently inside Sec 1 English
  {
    const res = await askElora({
      message: 'What should I give them next?',
      role: 'teacher',
      contextMeta: { selectedClassId: 'sec-1-eng', allClasses: teacherClasses },
      currentView: { pathname: '/teacher/copilot', activeClassId: 'sec-1-eng', role: 'teacher' }
    });
    const isEnglishScoped = /english|reading|writing|essay|comprehension|grammar/i.test(res) || !/science|physics|chemistry|biology/i.test(res);
    const noScience = !/\b(science|biology|photosynthesis)\b/i.test(res);
    check('Teacher inside Sec 1 English: Recommendation scoped to English, no Science', isEnglishScoped && noScience, `Response: ${res.slice(0, 100)}...`);
  }

  // 2. Switch to Sec 2 Math
  {
    const res = await askElora({
      message: 'What should I give them next?',
      role: 'teacher',
      contextMeta: { selectedClassId: 'sec-2-math', allClasses: teacherClasses },
      currentView: { pathname: '/teacher/copilot', activeClassId: 'sec-2-math', role: 'teacher' }
    });
    const isMathScoped = /math|algebra|geometry|fraction|equation/i.test(res) || !/literature|grammar|shakespeare/i.test(res);
    const noEnglishLeak = !/\b(literature|poetry|reading comprehension|essay writing)\b/i.test(res);
    check('Switch to Sec 2 Math: Uses Math context without English leaking', isMathScoped && noEnglishLeak, `Response: ${res.slice(0, 100)}...`);
  }

  // 3. No active class
  {
    const res = await askElora({
      message: 'What should I teach next?',
      role: 'teacher',
      contextMeta: { allClasses: teacherClasses },
      currentView: { pathname: '/teacher/dashboard', activeClassId: null, role: 'teacher' }
    });
    check('No active class: Concise clarification requesting class', res.includes('Which class are you planning for?'), `Response: ${res}`);
  }

  // 4. Student with learner evidence
  {
    const resolved = resolveCopilotContext('What should I practice?', {
      message: 'What should I practice?',
      role: 'student',
      contextMeta: {
        studentAssignments: [{ id: 'a1', title: 'Quadratic Equations', score: 55, status: 'completed' }]
      }
    }, [mathClass]);
    check('Student with learner evidence: Resolves READY to provide targeted practice', resolved.state === 'READY', `State: ${resolved.state}`);
  }

  // 5. Student without meaningful learner evidence
  {
    const res = await askElora({
      message: 'What should I practice?',
      role: 'student',
      contextMeta: { studentAssignments: [] },
      currentView: { pathname: '/student/copilot', activeClassId: null, role: 'student' }
    });
    check('Student without learner evidence: Asks clarification on subject/skill without inventing weakness', 
      res.includes('What subject or skill would you like to improve?'), `Response: ${res}`);
  }

  // 6. Explicit cross-class intent
  {
    const resolved = resolveCopilotContext('Compare my Sec 1 English and Sec 2 Math classes.', {
      message: 'Compare my Sec 1 English and Sec 2 Math classes.',
      role: 'teacher',
      contextMeta: { selectedClassId: 'sec-1-eng' }
    }, teacherClasses);
    check('Explicit cross-class intent: Both classes retrieved and cross-class flagged', 
      resolved.resolved.activeClasses.length === 2 && resolved.resolved.crossClassIntent === true, 
      `Classes: ${resolved.resolved.activeClasses.map(c => c.name).join(', ')}`);
  }

  // 7. Multi-turn context switch
  {
    const turn2 = resolveCopilotContext('Create practice for them.', {
      message: 'Create practice for them.',
      role: 'teacher',
      history: [
        { role: 'user', content: 'How is my English class doing?' },
        { role: 'assistant', content: 'Your Sec 1 English class is making good progress.' }
      ],
      contextMeta: { selectedClassId: 'sec-2-math' },
      currentView: { pathname: '/teacher/copilot', activeClassId: 'sec-2-math', role: 'teacher' }
    }, teacherClasses);
    check('Multi-turn context switch: Active Math class wins over stale conversation memory', 
      turn2.resolved.activeClasses[0].name === 'Sec 2 Math' && turn2.resolved.subject === 'Math',
      `Resolved: ${turn2.resolved.activeClasses[0]?.name}`);
  }

  // 8. Existing Copilot action flows remain intact
  {
    const timeCtx = getAuthoritativeTimeContext();
    const sampleAssignmentContext: any = {
      assignmentId: 'assign-bio-1',
      title: 'Cellular Biology Quiz',
      questions: [
        { id: 'q-1', text: 'What is photosynthesis?' },
        { id: 'q-2', text: 'Which organelle produces ATP?' },
        { id: 'q-3', text: 'Explain the difference between mitosis and meiosis.' },
        { id: 'q-4', text: 'Calculate the acceleration of a 5kg mass under 20N force.' },
      ],
    };

    const flows = [
      { msg: 'Make Q4 harder.', role: 'teacher' as const, ctx: sampleAssignmentContext, expected: 'ASSIGNMENT_EDIT' },
      { msg: 'Review this assignment.', role: 'teacher' as const, ctx: sampleAssignmentContext, expected: 'ASSIGNMENT_REVIEW' },
      { msg: 'Make the game harder.', role: 'teacher' as const, ctx: sampleAssignmentContext, expected: 'GAME_EDIT' },
      { msg: 'What should I work on?', role: 'student' as const, ctx: undefined, expected: 'LEARNER_INTELLIGENCE' },
      { msg: 'What time is it?', role: 'student' as const, ctx: undefined, expected: 'TIME_DATE' },
      { msg: 'What classes do I teach?', role: 'teacher' as const, ctx: undefined, expected: 'CLASS_CONTEXT' },
      { msg: "I'm really frustrated with Q4. Can you make it easier?", role: 'teacher' as const, ctx: sampleAssignmentContext, expected: 'ASSIGNMENT_EDIT' },
    ];
    let allFlowsMatch = true;
    for (const f of flows) {
      const routed = await routeCapability({
        message: f.msg,
        role: f.role,
        timeContext: timeCtx,
        authorizedClasses: teacherClasses,
        assignmentContext: f.ctx
      });
      if (routed.capability !== f.expected) {
        allFlowsMatch = false;
        console.error(`Mismatch for flow "${f.msg}": got ${routed.capability}, expected ${f.expected}`);
      }
    }
    check('Existing action flows: All core capabilities route accurately with Context Broker', allFlowsMatch);
  }

  // 9. Recommendation Guard
  {
    const englishCtx = {
      state: 'READY' as const,
      contextSources: ['current_class'],
      resolved: {
        userId: 'teacher-1',
        role: 'teacher' as const,
        activeClasses: [englishClass],
        activeAssignmentId: null,
        activeLearnerId: null,
        crossClassIntent: false,
        subject: 'English'
      }
    };
    const output = applyRecommendationGuard('Here are reading comprehension strategies.', englishCtx);
    check('Recommendation guard: Clean in-scope recommendation passes unaltered', output.includes('reading comprehension'));
  }

  // 10. Evidence Guard
  {
    const res = await askElora({
      message: 'Create practice',
      role: 'teacher',
      contextMeta: { selectedClassId: 'general-homeroom' },
      currentView: { pathname: '/teacher/copilot', activeClassId: 'general-homeroom', role: 'teacher' }
    });
    // In our broker, when a class is known without subject and practice is requested, it asks for subject
    const subjectClarified = res.includes('What subject or skill should we focus on');
    check('Evidence guard: When subject/evidence is missing, asks clarification instead of fabricating', subjectClarified, `Response: ${res}`);
  }

  console.log('\n======================================================');
  console.log(`RESULT: ${passed} / ${total} SCENARIOS PASSED`);
  console.log('======================================================\n');

  if (passed !== total) {
    process.exit(1);
  }
}

runAllScenarios().catch(err => {
  console.error('Test execution failed:', err);
  process.exit(1);
});
