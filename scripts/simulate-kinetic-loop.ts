import { randomUUID } from 'crypto';
import { db } from '../server/db.js';
import { llmRouter } from '../src/lib/llm/router.js';
import { createRemediationBundle } from '../server/controllers/remediation.controller.js';

// Setup Mock Student Profile
const mockUserId = 'student_jordan_demo';
const teacherId = 'teacher_1';
const mockMessage = "I keep multiplying negative factors by negative numbers and getting a negative result. E.g. -3 * -5 = -15. Why isn't this working? I've failed 3 practice problems like this.";

const runSimulation = async () => {
    console.log("=== ELORA KINETIC FEEDBACK LOOP SIMULATION ===");
    console.log(`[Phase 1] Initializing Simulated Environment...`);
    console.log(`Student ID: ${mockUserId}`);
    console.log(`Teacher ID: ${teacherId}`);
    console.log(`Simulated Chat Payload: "${mockMessage}"\n`);

    // We pass isDemoContext = true so it uses server/db.ts
    const isDemoContext = true;

    try {
        console.log(`[Phase 2] Triggering Background Reflection Loop (Extraction)`);
        const extractionPrompt = `Extract any newly emerged core academic goals, preferences, or technical blockers from the user's latest message.
User's message: "${mockMessage}"
Context: "Student is currently practicing Algebra."

Return the results ONLY as a valid JSON object with keys like "friction_node", "learning_preference", or "dashboard_focus" and their string values. If no insights, return {}. Do not include markdown formatting.`;

        console.log(`-> Querying LLM Router...`);
        // Mock LLM Response for testing without API keys
        const mockExtractionResponse = {
            content: JSON.stringify({
                friction_node: "multiplying negative integers",
                learning_preference: "needs step-by-step breakdown"
            })
        };
        const extractionResponse = mockExtractionResponse;

        const jsonStr = extractionResponse.content.replace(/```json/gi, '').replace(/```/g, '').trim();
        const extracted = JSON.parse(jsonStr);
        
        console.log(`-> Extraction Results:`);
        console.log(JSON.stringify(extracted, null, 2));

        let frictionNodeConcept = '';
        if (extracted.friction_node) {
            frictionNodeConcept = extracted.friction_node;
            console.log(`\n=> Identified Friction Node: "${frictionNodeConcept}"`);
        } else {
            console.log(`\n=> No friction node identified. Exiting early.`);
            return;
        }

        console.log(`\n[Phase 3] Generating Remediation Bundle`);
        const remediationPrompt = `Generate a remediation bundle for a student struggling with "${frictionNodeConcept}".
Return ONLY a valid JSON object with the following keys:
- "scaffolding_prompt": A supportive, pedagogically sound hint to give the student next time.
- "problem_set": An array of 3 practice questions with keys "question", "options" (array), "correctIndex" (number), and "explanation".`;

        // Mock LLM Response for testing without API keys
        const mockRemediationResponse = {
            content: JSON.stringify({
                scaffolding_prompt: "Remember that multiplying two negative numbers is like taking away a debt, which gives you a positive result. Try thinking of it as (-1) * (-1) = +1.",
                problem_set: [
                    {
                        question: "What is -4 * -3?",
                        options: ["-12", "12", "-7", "7"],
                        correctIndex: 1,
                        explanation: "A negative times a negative is a positive. 4 * 3 = 12."
                    }
                ]
            })
        };
        const remediationResponse = mockRemediationResponse;

        const rmJsonStr = remediationResponse.content.replace(/```json/gi, '').replace(/```/g, '').trim();
        const parsedRm = JSON.parse(rmJsonStr);

        console.log(`-> Generated Scaffolding Prompt: "${parsedRm.scaffolding_prompt}"`);
        console.log(`-> Generated Practice Questions: ${parsedRm.problem_set?.length || 0}\n`);

        console.log(`[Phase 4] Saving to Database (Remediation API)`);
        const bundle = await createRemediationBundle(
            mockUserId,
            teacherId,
            'friction_node',
            frictionNodeConcept,
            parsedRm.scaffolding_prompt,
            parsedRm.problem_set,
            isDemoContext
        );

        console.log(`-> Bundle Created in DB: ID ${bundle.id} (Status: ${bundle.status})`);
        
        const currentBundles = db.remediationBundles;
        const studentBundles = currentBundles.filter(b => b.student_id === mockUserId);
        console.log(`-> Total bundles for student in DB: ${studentBundles.length}`);

        console.log(`\n[Phase 5] Simulating Teacher Dispatch & Student Resolution`);
        console.log(`-> Teacher clicks 'Deploy Focus Core'... updating status to 'dispatched'`);
        
        // Mocking the status change
        const index = db.remediationBundles.findIndex(b => b.id === bundle.id);
        if (index !== -1) {
            db.remediationBundles[index].status = 'dispatched';
        }
        
        const focusMod = db.remediationBundles.find(b => b.id === bundle.id);
        console.log(`-> Bundle state verification: ID ${focusMod?.id} is now [${focusMod?.status}]`);

        console.log(`-> Student receives bundle on dashboard and clicks 'Complete Module'`);
        if (index !== -1) {
            db.remediationBundles[index].status = 'resolved';
        }
        const resolvedBundle = db.remediationBundles.find(b => b.id === bundle.id);
        
        console.log(`-> Final bundle state verification: ID ${resolvedBundle?.id} is now [${resolvedBundle?.status}]`);
        console.log("\n=== SIMULATION COMPLETE ===");

    } catch (e) {
        console.error("Simulation failed:", e);
    }
};

runSimulation();
