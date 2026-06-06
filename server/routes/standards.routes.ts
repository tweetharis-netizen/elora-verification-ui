import { Router } from 'express';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { curriculumStandards, skills, classSkillMastery } from '../db.js';

const router = Router();

// GET /api/standards?subject=&level=
router.get('/', requireAuth, (req, res) => {
    const { subject, level } = req.query as Record<string, string | undefined>;
    let result = [...curriculumStandards];

    if (subject) {
        const s = subject.toLowerCase();
        result = result.filter(std => std.subject.toLowerCase().includes(s));
    }
    if (level) {
        const l = level.toLowerCase();
        result = result.filter(std => std.level.toLowerCase().includes(l));
    }

    // Attach skills inline
    const skillMap = new Map(skills.map(sk => [sk.id, sk]));
    const enriched = result.map(std => ({
        ...std,
        skills: std.skillIds.map(id => skillMap.get(id)).filter(Boolean),
    }));

    res.json(enriched);
});

export default router;
