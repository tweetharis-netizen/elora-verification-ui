import { Router } from 'express';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { getClasses, createClass, joinClass, getStudentClasses, getClassById } from '../controllers/classes.js';
import { classSkillMastery, skills } from '../db.js';

const router = Router();

// /api/classes
router.get('/', requireAuth, requireRole('teacher'), getClasses);
router.post('/', requireAuth, requireRole('teacher'), createClass);
router.post('/join', requireAuth, requireRole('student'), joinClass);
router.get('/mine', requireAuth, requireRole('student'), getStudentClasses);
router.get('/:classId', requireAuth, getClassById);

// GET /api/classes/:classId/mastery — skill mastery for Mission Builder
router.get('/:classId/mastery', requireAuth, requireRole('teacher'), (req, res) => {
    const { classId } = req.params;
    const masteryRows = classSkillMastery.filter(m => m.classId === classId);
    const skillMap = new Map(skills.map(sk => [sk.id, sk]));
    const enriched = masteryRows.map(m => ({
        ...m,
        skillLabel: skillMap.get(m.skillId)?.label ?? m.skillId,
        bloomLevel: skillMap.get(m.skillId)?.bloomLevel,
        standardId: skillMap.get(m.skillId)?.standardId,
    }));
    res.json(enriched);
});

export default router;
