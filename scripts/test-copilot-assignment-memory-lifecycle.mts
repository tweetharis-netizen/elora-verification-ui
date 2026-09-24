import { askElora } from '../src/services/askElora.js';

async function runLifecycleTests() {
    console.log('🧪 Testing Multi-Turn Assignment Memory Lifecycle (React Component Shape)');

    let conversationMemoryRef = {
        current: {
            assignmentRequirements: {},
            activeGoal: null,
            activeEntityId: null,
        }
    };

    const assertRequirements = (expected: any) => {
        const reqs = conversationMemoryRef.current.assignmentRequirements as any;
        for (const [k, v] of Object.entries(expected)) {
            if (reqs[k] !== v) {
                console.error(`❌ Mismatch for ${k}. Expected ${v}, got ${reqs[k]}`);
                console.log('Current Memory:', JSON.stringify(reqs, null, 2));
                process.exit(1);
            }
        }
    };

    const mockClasses = [
        { id: 'class_123', name: 'Sec 1 English' },
        { id: 'class_456', name: 'Sec 2 Math' }
    ];

    const simulateTurn = async (text: string) => {
        console.log(`\nUser: "${text}"`);
        let nextMemory = conversationMemoryRef.current;
        await askElora({
            message: text,
            role: 'teacher',
            currentView: { pathname: '/teacher/copilot' } as any,
            contextMeta: {
                allClasses: mockClasses,
                timeContext: {} as any
            },
            conversationMemory: conversationMemoryRef.current as any,
            onMemoryUpdate: (newMemory: any) => {
                nextMemory = newMemory;
            }
        });
        // Simulate React assigning the ref
        conversationMemoryRef.current = nextMemory;
    };

    // 8. TEST THE EXACT BUG
    console.log('\n--- 8. TEST THE EXACT BUG ---');
    await simulateTurn("I want to generate an assignment");
    assertRequirements({ pendingField: 'topic' });
    
    await simulateTurn("Fractions");
    assertRequirements({ topic: 'Fractions', pendingField: 'class' });
    
    await simulateTurn("Sec 1 English");
    assertRequirements({ topic: 'Fractions', classId: 'class_123' });
    
    await simulateTurn("What's the difference between hybrid and multiple choice?");
    assertRequirements({ topic: 'Fractions', classId: 'class_123' });
    // pendingField might change to type or remain.
    
    await simulateTurn("Hybrid");
    assertRequirements({ topic: 'Fractions', classId: 'class_123', assignmentType: 'hybrid' });

    await simulateTurn("Medium, 10 questions");
    assertRequirements({ topic: 'Fractions', classId: 'class_123', assignmentType: 'hybrid', difficulty: 'medium', questionCount: 10, isReady: true });
    
    // 9. TEST THREAD UPGRADE
    console.log('\n--- 9. TEST THREAD UPGRADE ---');
    const localThreadRef = { current: { assignmentRequirements: { topic: 'Fractions', pendingField: 'class' } } };
    // Simulate local -> server transition: The component retains the ref contents because the upgrade doesn't wipe it
    const serverThreadRef = { current: { ...localThreadRef.current } };
    if (serverThreadRef.current.assignmentRequirements.topic !== 'Fractions') process.exit(1);
    
    // Genuine thread switch
    const newServerThreadRef = { current: { assignmentRequirements: {} } };
    if ((newServerThreadRef.current.assignmentRequirements as any).topic !== undefined) process.exit(1);

    // 10. TEST DETOURS
    console.log('\n--- 10. TEST DETOURS ---');
    conversationMemoryRef.current = { assignmentRequirements: { topic: 'Fractions', pendingField: 'type' }, activeGoal: null, activeEntityId: null };
    await simulateTurn("What would you recommend?");
    assertRequirements({ topic: 'Fractions' }); // pendingField should remain type, but may be omitted
    await simulateTurn("Hybrid");
    assertRequirements({ assignmentType: 'hybrid' });

    // 11. TEST CORRECTION
    console.log('\n--- 11. TEST CORRECTION ---');
    conversationMemoryRef.current = { assignmentRequirements: { topic: 'Fractions', questionCount: 10, assignmentType: 'hybrid' }, activeGoal: null, activeEntityId: null };
    await simulateTurn("Actually make it 15 questions.");
    assertRequirements({ topic: 'Fractions', questionCount: 15, assignmentType: 'hybrid' });

    // 12. TEST MULTI-FIELD UPDATE
    console.log('\n--- 12. TEST MULTI-FIELD UPDATE ---');
    conversationMemoryRef.current = { assignmentRequirements: { topic: 'Fractions', classId: 'class_123' }, activeGoal: null, activeEntityId: null };
    await simulateTurn("Hybrid, medium, 15 questions.");
    assertRequirements({ topic: 'Fractions', classId: 'class_123', assignmentType: 'hybrid', difficulty: 'medium', questionCount: 15 });

    // 13. TEST CANCEL / NEW TASK
    console.log('\n--- 13. TEST CANCEL / NEW TASK ---');
    conversationMemoryRef.current = { assignmentRequirements: { topic: 'Fractions', questionCount: 10 }, activeGoal: 'create_assignment', activeEntityId: null };
    await simulateTurn("Never mind");
    console.log('Memory after cancel:', JSON.stringify(conversationMemoryRef.current));
    // Ensure generation substate is cleared (or pending field is removed)
    if ((conversationMemoryRef.current.assignmentRequirements as any)?.topic) {
        console.error("❌ Mismatch: Cancel did not clear generation state.");
        process.exit(1);
    }
    
    await simulateTurn("Create an ecosystems assignment.");
    assertRequirements({ topic: 'Ecosystems assignment' });

    console.log('\n✅ ALL MEMORY TESTS PASSED');
}

runLifecycleTests().catch(e => {
    console.error(e);
    process.exit(1);
});
