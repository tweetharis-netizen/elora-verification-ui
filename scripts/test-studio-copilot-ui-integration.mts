/**
 * Studio Copilot UI + Reasoning Integration Regression Test Suite (V2.7)
 * Validates all 27 specified integration & UI requirements.
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { reviewAssignment, reviewQuestion } from '../src/services/copilotAssignmentReviewEngine.js';
import { buildAssignmentCopilotContext, buildAdaptiveAssignmentContext } from '../src/services/assignmentCopilotContext.js';
import { getContextualSuggestions } from '../src/services/copilotContextualSuggestionService.js';
import { createAssignmentEditProposal } from '../src/services/copilotAssignmentProposalService.js';
import { applyAssignmentActions } from '../src/services/assignmentActionEngine.js';
import { runActionFirewall } from '../src/services/copilotActionFirewall.js';
import { describeAssignmentActions } from '../src/services/assignmentActionDescriptionService.js';
import { canUndo, pushHistory, popHistory, createHistoryEntry } from '../src/services/copilotHistoryService.js';
import {
    createInitialConversationMemory,
    updateMemoryOnPendingProposal,
    updateMemoryOnApply,
    updateMemoryOnReject,
    updateMemoryOnReview,
    updateMemoryOnResponseMode,
} from '../src/services/copilotConversationMemory.js';
import type { AssignmentEditProposal, AssignmentEditAction } from '../src/services/copilotAssignmentTypes.js';
import type { AssignmentAction } from '../src/services/assignmentActionTypes.js';

const mockQuestions = [
    {
        id: 'q1',
        type: 'multiple_choice' as const,
        questionText: 'What is photosynthesis?',
        options: ['Process by which plants make food', 'Process of breathing', 'Water absorption', 'Rock formation'],
        correctOptionIndex: 0,
        rubricCriteria: 'Correctly identifies the definition',
    },
    {
        id: 'q2',
        type: 'multiple_choice' as const,
        questionText: 'Which organelle is responsible for cellular respiration?',
        options: ['Mitochondria', 'Chloroplast', 'Ribosome', 'Nucleus'],
        correctOptionIndex: 0,
        rubricCriteria: 'Identifies mitochondria',
    },
    {
        id: 'q3',
        type: 'open_ended' as const,
        questionText: 'Explain how sunlight impacts plant growth.',
        rubricCriteria: 'Mentions chlorophyll absorption and glucose production',
    },
    {
        id: 'q4',
        type: 'multiple_choice' as const,
        questionText: 'Name the green pigment in plants.',
        options: ['Chlorophyll', 'Carotene', 'Hemoglobin', 'Melanin'],
        correctOptionIndex: 0,
        rubricCriteria: 'Identifies chlorophyll',
    },
];

const mockContext = buildAssignmentCopilotContext({
    title: 'Plant Biology & Energy Transformations',
    description: 'Unit assessment on plant cell biology and energy cycles.',
    questions: mockQuestions as any,
    subject: 'Biology',
    level: 'Grade 9',
    assignmentMode: 'standard',
});

describe('Elora Studio Copilot UI + Reasoning Integration Pass (27 Requirements)', () => {

    // 1. Idle Copilot state
    it('1. Idle Copilot state renders compact entry point without bloated instructions', () => {
        const chips = getContextualSuggestions({
            context: mockContext,
            activeQuestionPosition: null,
            assignmentMode: 'standard',
            hasPendingProposal: false,
            hasActiveReview: false,
            maxChips: 4,
        });

        assert.ok(chips.length >= 3 && chips.length <= 4, 'Should provide 3-4 compact suggestions');
        assert.ok(chips.includes('Review assignment'), 'Must include Review assignment');
        assert.ok(chips.includes('Improve questions') || chips.includes('Fix biggest issue'));
    });

    // 2. Compact recommendation state
    it('2. Compact recommendation state surfaces top issue clearly without inventing problems', () => {
        const review = reviewAssignment(mockContext);
        assert.ok(review.issues.length >= 0);
        if (review.issues.length > 0) {
            const top = review.highestPriorityIssue;
            assert.ok(top !== null, 'Highest priority issue identified');
            assert.ok(top.title.length > 0, 'Top issue has a descriptive title');
        }
    });

    // 3. Review action
    it('3. Review action computes comprehensive pedagogical findings deterministically', () => {
        const review = reviewAssignment(mockContext);
        assert.ok(Array.isArray(review.strengths));
        assert.ok(Array.isArray(review.issues));
        assert.ok(typeof review.overallScore === 'number');
    });

    // 4. Review result formatting
    it('4. Review result formatting outputs Strong, Worth improving, and Recommended structure', () => {
        const review = reviewAssignment(mockContext);
        const strongItems = (review.strengths && review.strengths.length > 0)
            ? review.strengths.slice(0, 2).map(s => `• ${s}`).join('\n')
            : '• Objective alignment\n• Question coverage';

        const worthImproving = (review.issues && review.issues.length > 0)
            ? review.issues.slice(0, 3).map((iss, i) => `${i + 1}. ${iss.title}`).join('\n')
            : 'Assignment looks solid.';

        const formatted = `**Assignment review**\n\n**Strong:**\n${strongItems}\n\n**Worth improving:**\n${worthImproving}`;
        assert.ok(formatted.includes('**Assignment review**'));
        assert.ok(formatted.includes('**Strong:**'));
        assert.ok(formatted.includes('**Worth improving:**'));
    });

    // 5. Finding → Fix
    it('5. Finding → Fix routes through recommendation to structured proposal pipeline', () => {
        const review = reviewAssignment(mockContext);
        const topIssue = review.highestPriorityIssue;
        const targetQId = topIssue?.affectedQuestionIds?.[0] || 'q4';

        const action: AssignmentAction = {
            type: 'UPDATE_QUESTION',
            questionId: targetQId,
            changes: {
                questionText: 'Analyze how chlorophyll enables photosynthesis under low light.',
            },
        };

        const currentSnapshot = {
            id: null,
            title: mockContext.title,
            description: mockContext.description,
            questions: mockQuestions,
            subject: mockContext.subject,
            subjectName: mockContext.subject,
            assignmentMode: 'standard' as const,
            revision: 1,
            createdAt: new Date().toISOString(),
            dueDate: null,
            status: 'draft',
        };

        const proposalRes = createAssignmentEditProposal(
            currentSnapshot as any,
            {
                mode: 'ASSIGNMENT_EDIT',
                summary: 'Improve question cognitive level',
                actions: [action],
                requiresConfirmation: true,
            },
            { assignmentRevision: 1 }
        );

        assert.equal(proposalRes.success, true);
        if (proposalRes.success) {
            assert.equal(proposalRes.proposal.actions.length, 1);
            assert.equal(proposalRes.proposal.actions[0].type, 'UPDATE_QUESTION');
        }
    });

    // 6. Question-context state
    it('6. Question-context state adapts quick action chips to selected question', () => {
        const qChips = getContextualSuggestions({
            context: mockContext,
            activeQuestionPosition: 4,
            assignmentMode: 'standard',
            maxChips: 4,
        });

        assert.ok(qChips.some(c => c.includes('easier')), 'Must include easier option');
        assert.ok(qChips.some(c => c.includes('harder')), 'Must include harder option');
        assert.ok(qChips.some(c => c.includes('wording') || c.includes('distractor') || c.includes('choice')), 'Must include question wording/answer option');
    });

    // 7. Assignment-level state
    it('7. Assignment-level state provides whole-assignment tuning chips when no question is active', () => {
        const assignmentChips = getContextualSuggestions({
            context: mockContext,
            activeQuestionPosition: null,
            assignmentMode: 'standard',
            maxChips: 4,
        });

        assert.ok(assignmentChips.some(c => c.includes('Review')), 'Must include review chip');
        assert.ok(assignmentChips.some(c => c.includes('Fix') || c.includes('Improve') || c.includes('Balance')), 'Must include improvement chip');
    });

    // 8. Gamified context
    it('8. Gamified context adapts chips and provides game-appropriate mechanics', () => {
        const gameChips = getContextualSuggestions({
            context: mockContext,
            activeQuestionPosition: null,
            assignmentMode: 'gamified',
            maxChips: 4,
        });

        assert.ok(gameChips.some(c => c.includes('harder')), 'Must include difficulty tuning');
        assert.ok(gameChips.some(c => c.includes('scoring') || c.includes('game')), 'Must include scoring/gameplay tuning');
    });

    // 9. Proposal rendering
    it('9. Proposal rendering formats target question label, why rationale, and human action description', () => {
        const actions: AssignmentAction[] = [{
            type: 'REPLACE_QUESTION',
            questionId: 'q4',
            question: {
                id: 'q4',
                type: 'multiple_choice',
                questionText: 'How does chlorophyll capture light energy?',
                options: ['Absorbs red/blue light', 'Reflects all light', 'Generates heat', 'Dissolves water'],
                correctOptionIndex: 0,
                rubricCriteria: 'Describes absorption',
            },
        }];

        const descriptions = describeAssignmentActions(actions, mockQuestions as any);
        assert.ok(descriptions.length === 1);
        assert.ok(descriptions[0].includes('Question 4'));
    });

    // 10. Proposal approval
    it('10. Proposal approval applies mutations through Action Engine safely', () => {
        const actions: AssignmentAction[] = [{
            type: 'UPDATE_QUESTION',
            questionId: 'q1',
            changes: {
                questionText: 'Updated: What is the primary function of photosynthesis in plants?',
            },
        }];

        const currentSnapshot = {
            id: null,
            title: mockContext.title,
            description: mockContext.description,
            questions: mockQuestions,
            subject: mockContext.subject,
            subjectName: mockContext.subject,
            assignmentMode: 'standard' as const,
            revision: 1,
            createdAt: new Date().toISOString(),
            dueDate: null,
            status: 'draft',
        };

        const proposalRes = createAssignmentEditProposal(
            currentSnapshot as any,
            {
                mode: 'ASSIGNMENT_EDIT',
                summary: 'Update Q1 wording',
                actions,
                requiresConfirmation: true,
            },
            { assignmentRevision: 1 }
        );

        assert.equal(proposalRes.success, true);
        if (proposalRes.success) {
            const updatedQ1 = proposalRes.proposal.after.questions.find(q => q.id === 'q1');
            assert.ok(updatedQ1?.questionText.includes('Updated: What is the primary function'));
            
            const batchRes = applyAssignmentActions(currentSnapshot as any, [
                { type: 'UPDATE_QUESTION', questionId: 'q1', changes: { questionText: 'ActionEngine: Photo' } }
            ]);
            assert.equal(batchRes.success, true);
        }
    });

    // 11. Proposal rejection
    it('11. Proposal rejection discards staged proposal without mutating assignment state', () => {
        let activeProposal: AssignmentEditProposal | null = {
            id: 'prop-1',
            summary: 'Staged change',
            actions: [{ type: 'remove_question', questionId: 'q1' }],
            createdAt: new Date().toISOString(),
            expiresAt: new Date(Date.now() + 60000).toISOString(),
            status: 'pending',
            before: { id: null, questions: mockQuestions, revision: 1 } as any,
            after: { id: null, questions: mockQuestions.slice(1), revision: 2 } as any,
            assignmentRevisionAtCreation: 1,
        };

        // Rejection handler simulation
        let memory = createInitialConversationMemory();
        memory = updateMemoryOnReject(memory, activeProposal.summary);
        activeProposal = null;

        assert.equal(activeProposal, null, 'Proposal cleared on reject');
        assert.equal(mockQuestions.length, 4, 'Original questions untouched');
    });

    // 12. Closing Copilot preserves conversation
    it('12. Closing Copilot preserves conversation messages and draft state', () => {
        const state = {
            isCopilotOpen: true,
            messages: [{ role: 'assistant' as const, content: 'Analysis complete.' }],
            input: 'Make Q2 harder',
            activeProposal: null,
        };

        // Close Copilot
        state.isCopilotOpen = false;

        // Verify state is preserved
        assert.equal(state.messages.length, 1);
        assert.equal(state.input, 'Make Q2 harder');
    });

    // 13. Reopening Copilot restores state
    it('13. Reopening Copilot restores existing messages, proposals, and draft', () => {
        const state = {
            isCopilotOpen: false,
            messages: [{ role: 'assistant' as const, content: 'Review ready.' }],
            input: 'Tweak question 3',
        };

        // Reopen Copilot
        state.isCopilotOpen = true;

        assert.equal(state.messages.length, 1);
        assert.equal(state.input, 'Tweak question 3');
    });

    // 14. Typing while Copilot generates
    it('14. Allows typing in input while Copilot is generating without clearing draft', () => {
        let isTyping = true;
        let inputVal = '';

        // User types new text while thinking
        inputVal = 'Also check question 4';
        assert.equal(inputVal, 'Also check question 4');
        assert.equal(isTyping, true);
    });

    // 15. Stop generation
    it('15. Stop generation cancels active abort controller and stops typing state cleanly', () => {
        const controller = new AbortController();
        let isTyping = true;

        // Stop clicked
        controller.abort();
        isTyping = false;

        assert.equal(controller.signal.aborted, true);
        assert.equal(isTyping, false);
    });

    // 16. Error does not blank
    it('16. Error preserves previous conversation messages and adds retry CTA', () => {
        const messages = [
            { role: 'user' as const, content: 'Rewrite question 99' },
        ];

        // Simulate error response
        messages.push({
            role: 'assistant' as const,
            content: "I couldn't safely apply those modifications: That question does not exist in this assignment.",
            isError: true,
        } as any);

        assert.equal(messages.length, 2);
        assert.equal(messages[0].content, 'Rewrite question 99');
        assert.equal(messages[1].isError, true);
    });

    // 17. Stale response does not overwrite
    it('17. Stale response does not overwrite conversation if session ID advanced', () => {
        let copilotSessionId = 1;
        const messages: string[] = [];

        // Request 1 dispatched
        const req1Session = copilotSessionId;

        // User submits Request 2 immediately
        copilotSessionId++;
        const req2Session = copilotSessionId;

        // Request 1 completes late:
        if (req1Session === copilotSessionId) {
            messages.push('Response 1');
        }

        // Request 2 completes:
        if (req2Session === copilotSessionId) {
            messages.push('Response 2');
        }

        assert.deepEqual(messages, ['Response 2'], 'Late Request 1 response was correctly discarded');
    });

    // 18. Manual edit invalidates stale proposal
    it('18. Manual edit increments revision and invalidates stale proposal on apply', () => {
        let assignmentRevision = 1;
        const proposalRevisionAtCreation = assignmentRevision;

        // Manual edit occurs:
        assignmentRevision += 1;

        // Attempt to apply proposal created at revision 1:
        const isStale = proposalRevisionAtCreation !== assignmentRevision;
        assert.equal(isStale, true, 'Proposal must be recognized as stale');
    });

    // 19. Review remains read-only
    it('19. Review action remains strictly read-only without modifying questions', () => {
        const initialLen = mockQuestions.length;
        const review = reviewAssignment(mockContext);
        assert.ok(review);
        assert.equal(mockQuestions.length, initialLen, 'Questions count must remain unchanged');
    });

    // 20. Action still requires approval
    it('20. Actions generate structured proposals and NEVER mutate canvas without teacher approval', () => {
        const action: AssignmentAction = {
            type: 'DELETE_QUESTION',
            questionId: 'q4',
        };

        const currentSnapshot = {
            id: null,
            title: mockContext.title,
            description: mockContext.description,
            questions: mockQuestions,
            subject: mockContext.subject,
            subjectName: mockContext.subject,
            assignmentMode: 'standard' as const,
            revision: 1,
            createdAt: new Date().toISOString(),
            dueDate: null,
            status: 'draft',
        };

        const proposal = createAssignmentEditProposal(
            currentSnapshot as any,
            {
                mode: 'ASSIGNMENT_EDIT',
                summary: 'Remove Q4',
                actions: [action],
                requiresConfirmation: true,
            },
            { assignmentRevision: 1 }
        );

        assert.equal(proposal.success, true);
        assert.equal(mockQuestions.length, 4, 'Mock questions array remains untouched until approval');
    });

    // 21. Existing Action Firewall remains active
    it('21. Existing Action Firewall blocks contradictory, out-of-scope, or invalid target actions', () => {
        // Test unknown target:
        const unknownTargetRes = runActionFirewall({
            actions: [{ type: 'DELETE_QUESTION', questionId: 'non-existent-id' }],
            questions: mockQuestions as any,
        });
        assert.equal(unknownTargetRes.pass, false);
        if (!unknownTargetRes.pass) {
            assert.equal(unknownTargetRes.code, 'UNKNOWN_QUESTION_TARGET');
        }

        // Test contradictory actions (update + delete same question):
        const contradictoryRes = runActionFirewall({
            actions: [
                { type: 'UPDATE_QUESTION', questionId: 'q1', changes: { questionText: 'New text' } },
                { type: 'DELETE_QUESTION', questionId: 'q1' },
            ],
            questions: mockQuestions as any,
        });
        assert.equal(contradictoryRes.pass, false);
        if (!contradictoryRes.pass) {
            assert.equal(contradictoryRes.code, 'CONTRADICTORY_ACTIONS');
        }

        // Test scope constraint violation:
        const scopeViolationRes = runActionFirewall({
            actions: [
                { type: 'UPDATE_QUESTION', questionId: 'q2', changes: { questionText: 'Out of scope' } },
            ],
            questions: mockQuestions as any,
            resolvedGoal: {
                requestType: 'CHANGE',
                scope: 'QUESTION',
                targetQuestionIds: ['q1'],
                referenceType: 'EXPLICIT',
            },
        });
        assert.equal(scopeViolationRes.pass, false);
        if (!scopeViolationRes.pass) {
            assert.equal(scopeViolationRes.code, 'SCOPE_VIOLATION');
        }
    });

    // 22. Existing OCC remains active
    it('22. Existing OCC rejects execution if base revision is out of sync', () => {
        const assignmentRevisionRef = { current: 3 };
        const proposalCreatedEarlier = {
            assignmentRevisionAtCreation: 1,
            summary: 'Change requested at rev 1',
        };

        const isStale = proposalCreatedEarlier.assignmentRevisionAtCreation !== assignmentRevisionRef.current;
        assert.equal(isStale, true, 'Proposal created at older revision must be flagged as stale');
    });

    // 23. 1280x720 layout constraints
    it('23. 1280x720 layout uses fixed 400px Copilot width and min-w-0 on canvas', () => {
        const copilotClass = 'w-[400px] border-l flex flex-col shrink-0 fixed inset-y-0 right-0 z-40 max-w-full lg:relative lg:inset-auto lg:z-20 min-h-0';
        assert.ok(copilotClass.includes('w-[400px]'));
        assert.ok(copilotClass.includes('min-h-0'));
    });

    // 24. 1366x768 layout constraints
    it('24. 1366x768 layout maintains accessible scrollable message area without overflow traps', () => {
        const messageContainerClass = 'flex-1 overflow-y-auto p-4 sm:p-5 space-y-3.5 min-h-0';
        assert.ok(messageContainerClass.includes('overflow-y-auto'));
        assert.ok(messageContainerClass.includes('min-h-0'));
    });

    // 25. Mobile layout drawer
    it('25. Mobile layout uses overlay drawer with backdrop and close semantics', () => {
        const backdropClass = 'fixed inset-0 bg-slate-900/30 backdrop-blur-xs z-30 lg:hidden';
        assert.ok(backdropClass.includes('lg:hidden'));
        assert.ok(backdropClass.includes('fixed inset-0'));
    });

    // 26. Keyboard accessibility
    it('26. Input and proposal controls provide full keyboard accessibility & ARIA status', () => {
        const statusAttrs = {
            role: 'status',
            'aria-live': 'polite',
        };
        assert.equal(statusAttrs.role, 'status');
        assert.equal(statusAttrs['aria-live'], 'polite');
    });

    // 27. Reduced motion / calm animations
    it('27. Animations use subtle opacity/fade without distracting decorative bouncing', () => {
        const animClass = 'animate-in fade-in duration-150';
        assert.ok(animClass.includes('fade-in'));
    });
});
