import { Router } from 'express';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { generateGame, askEloraHandler } from '../controllers/ai.js';
import { postGenerateAssignmentActionsHandler } from '../controllers/copilotActions.controller.js';
import { isMissionBuilderEnabled } from '../config/featureFlags.js';
import { curriculumStandards, skills, classSkillMastery } from '../db.js';
import type { MissionType, DifficultyTier } from '../../src/components/assignments/assignmentWizardTypes.js';
import { MISSION_TYPE_META, DIFFICULTY_META } from '../../src/components/assignments/assignmentWizardTypes.js';

const router = Router();

// POST /api/ai/generate-game
// Restricted to teachers
router.post('/generate-game', requireAuth, requireRole('teacher'), generateGame);

// POST /api/ai/assignment-actions
// Generate structured assignment actions with strict teacher authentication & ownership checks
router.post('/assignment-actions', requireAuth, requireRole('teacher'), postGenerateAssignmentActionsHandler);

// POST /api/ai/ask
router.post('/ask', requireAuth, askEloraHandler);

// POST /api/ai/mission-suggest — Copilot-powered mission configuration
router.post('/mission-suggest', requireAuth, requireRole('teacher'), async (req, res) => {
    if (!isMissionBuilderEnabled()) {
        res.status(404).json({ error: 'Mission builder not enabled.' });
        return;
    }

    const { classId, topic, subject, level, partialConfig } = req.body ?? {};
    if (!classId || !topic) {
        res.status(400).json({ error: 'classId and topic are required.' });
        return;
    }

    // Find relevant standards based on subject + level
    let relevantStandards = curriculumStandards;
    if (subject) relevantStandards = relevantStandards.filter(s => s.subject.toLowerCase().includes(String(subject).toLowerCase()));
    if (level)   relevantStandards = relevantStandards.filter(s => s.level.toLowerCase().includes(String(level).toLowerCase()));

    // Find mastery gaps for this class
    const masteryRows = classSkillMastery.filter(m => m.classId === String(classId));
    const weakSkillIds = masteryRows.filter(m => m.masteryPct < 60).map(m => m.skillId);
    const skillMap = new Map(skills.map(sk => [sk.id, sk]));

    // Pick standards that address weak skills
    const recommendedStandards = relevantStandards
        .filter(std => std.skillIds.some(skId => weakSkillIds.includes(skId)))
        .slice(0, 3);
    const fallbackStandards = recommendedStandards.length > 0 ? recommendedStandards : relevantStandards.slice(0, 2);

    // Derive mission type heuristically based on topic
    const topicLower = String(topic).toLowerCase();
    let missionType: MissionType = 'quest';
    if (/quiz|recall|drill|rapid|flash/.test(topicLower)) missionType = 'practice_run';
    else if (/story|narrative|read|write|essay|poem/.test(topicLower)) missionType = 'story';
    else if (/puzzle|problem|solve|equation|proof/.test(topicLower)) missionType = 'puzzle';
    else if (/reflect|portfolio|journal|feedback/.test(topicLower)) missionType = 'reflection';

    // Derive difficulty from mastery
    const avgMastery = masteryRows.length > 0
        ? masteryRows.reduce((acc, m) => acc + m.masteryPct, 0) / masteryRows.length
        : 50;
    const difficulty: DifficultyTier = avgMastery < 40 ? 'warm_up' : avgMastery < 75 ? 'challenge' : 'boss';

    // Build suggested objectives from the chosen standards' skills
    const objectives = fallbackStandards
        .flatMap(std => std.skillIds.map(skId => skillMap.get(skId)).filter(Boolean))
        .slice(0, 4)
        .map(sk => ({ text: sk!.label, bloomLevel: sk!.bloomLevel }));

    // Suggest tasks based on mission type
    const taskTemplates: Record<MissionType, { title: string; description: string; minutes: number; type: string }[]> = {
        quest:        [{ title: 'Exploration', description: `Investigate the key ideas of ${topic}.`, minutes: 10, type: 'warmup' }, { title: 'Quest Challenge', description: `Apply what you have learned to solve a multi-step problem in ${topic}.`, minutes: 20, type: 'main' }],
        puzzle:       [{ title: 'Puzzle Setup', description: `Unpack the problem in ${topic} step by step.`, minutes: 8, type: 'warmup' }, { title: 'Solve the Puzzle', description: `Work through the core problem, showing all your steps.`, minutes: 20, type: 'main' }],
        story:        [{ title: 'Read & Reflect', description: `Read the source material related to ${topic}.`, minutes: 10, type: 'warmup' }, { title: 'Story Task', description: `Write your response or analysis in the format requested.`, minutes: 20, type: 'main' }],
        practice_run: [{ title: 'Warm-up Round', description: `Answer 5 quick recall questions on ${topic}.`, minutes: 5, type: 'warmup' }, { title: 'Practice Sprint', description: `Complete the practice set, aiming for accuracy over speed.`, minutes: 15, type: 'main' }],
        reflection:   [{ title: 'Self-assessment', description: `Rate your own understanding of ${topic} using the rubric provided.`, minutes: 8, type: 'warmup' }, { title: 'Reflection Entry', description: `Write a structured reflection on what you have learned and what you still want to improve.`, minutes: 15, type: 'main' }],
    };

    const xpMap: Record<DifficultyTier, number> = { warm_up: 75, challenge: 125, boss: 200 };
    const badgeMap: Record<MissionType, string> = { quest: '⚔️', puzzle: '🧩', story: '📖', practice_run: '🎯', reflection: '💬' };

    res.json({
        missionType,
        standardIds: fallbackStandards.map(s => s.id),
        difficulty,
        reward: { xp: xpMap[difficulty], badge: badgeMap[missionType], label: `${topic} ${DIFFICULTY_META[difficulty].label}` },
        objectives,
        tasks: taskTemplates[missionType],
        rationale: `Based on your class's average mastery of ${Math.round(avgMastery)}% and ${weakSkillIds.length} weak skill${weakSkillIds.length !== 1 ? 's' : ''}, I suggest a ${MISSION_TYPE_META[missionType].label} at ${DIFFICULTY_META[difficulty].label} difficulty.`,
    });
});

export default router;
