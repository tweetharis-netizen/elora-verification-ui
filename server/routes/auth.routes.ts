import { Router, Request, Response } from 'express';
import { sqliteDb } from '../database.js';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import crypto from 'crypto';
import { sendVerificationEmail } from '../utils/emailService.js';

const router = Router();

// POST /api/auth/signup
router.post('/signup', async (req: Request, res: Response) => {
    const { id, name, email, role, password } = req.body;
    
    if (!id || !name || !email || !role || !password) {
        return res.status(400).json({ error: 'Missing required fields' });
    }

    try {
        const salt = await bcrypt.genSalt(10);
        const password_hash = await bcrypt.hash(password, salt);
        const verification_token = crypto.randomBytes(32).toString('hex');

        await sqliteDb.prepare(`
            INSERT INTO users (id, name, email, role, password_hash, verification_token)
            VALUES (?, ?, ?, ?, ?, ?)
        `).run(id, name, email, role, password_hash, verification_token);
        
        try {
            await sendVerificationEmail(email, verification_token);
        } catch (emailErr: any) {
            const emailMsg = emailErr?.message || String(emailErr || '');
            console.warn('[SMTP] Failed to send email, printing verification URL to console:', emailMsg);
            console.log(`[SMTP Verification Link]: http://localhost:3000/api/auth/verify?token=${verification_token}`);
            // If running locally or without full production configs, let signup succeed
            if (!process.env.POSTGRES_URL || process.env.NODE_ENV !== 'production') {
                console.log('[Signup] Local/Dev environment detected. Allowing signup to succeed without SMTP.');
            } else {
                throw emailErr;
            }
        }

        const token = jwt.sign({ id, role }, process.env.JWT_SECRET || 'super-secret-dev-key', { expiresIn: '1d' });
        res.status(201).json({ id, name, email, role, token, is_verified: 0 });
    } catch (err: any) {
        console.error('Signup error:', err);
        const errMsg = err?.message || String(err || '');
        if (
            errMsg.includes('UNIQUE constraint failed') || 
            err?.code === '23505' || 
            errMsg.includes('duplicate key') || 
            errMsg.includes('already exists')
        ) {
            return res.status(400).json({ error: 'Email already exists' });
        }
        res.status(500).json({ error: 'Internal server error', details: errMsg });
    }
});

// POST /api/auth/login
router.post('/login', async (req: Request, res: Response) => {
    const { email, password } = req.body;

    if (!email || !password) {
        return res.status(400).json({ error: 'Missing email or password' });
    }

    try {
        const user = await sqliteDb.prepare('SELECT * FROM users WHERE email = ?').get(email) as any;
        
        // If user exists and has a password hash, actually check the password
        if (user && user.password_hash) {
            const isMatch = await bcrypt.compare(password, user.password_hash);
            if (!isMatch) {
                return res.status(401).json({ error: 'Invalid email or password' });
            }
            const token = jwt.sign({ id: user.id, role: user.role }, process.env.JWT_SECRET || 'super-secret-dev-key', { expiresIn: '1d' });
            return res.json({ id: user.id, name: user.name, email: user.email, role: user.role, token, is_verified: user.is_verified });
        }

        // HARDCODED BYPASS FOR DEMO USERS (Fallback if they haven't set a real password yet)
        const demoUsers: Record<string, any> = {
            'teacher@elora.com': { id: 'teacher_1', name: 'Ms. Sarah Jenkins', role: 'teacher', is_verified: 1 },
            'student@elora.com': { id: 'student_1', name: 'Leo Jenkins', role: 'student', is_verified: 1 },
            'parent@elora.com': { id: 'parent_1', name: 'David Jenkins', role: 'parent', is_verified: 1 }
        };

        const demoUser = demoUsers[email.toLowerCase()];
        if (demoUser) {
            const token = jwt.sign({ id: demoUser.id, role: demoUser.role }, process.env.JWT_SECRET || 'super-secret-dev-key', { expiresIn: '1d' });
            return res.json({ id: demoUser.id, name: demoUser.name, email, role: demoUser.role, token, is_verified: demoUser.is_verified });
        }

        return res.status(401).json({ error: 'Invalid email or password' });
    } catch (err: any) {
        console.error('Login error:', err);
        const errMsg = err?.message || String(err || '');
        res.status(500).json({ error: 'Internal server error', details: errMsg });
    }
});

// GET /api/auth/verify
router.get('/verify', async (req: Request, res: Response) => {
    const { token } = req.query;
    if (!token || typeof token !== 'string') {
        return res.status(400).send('Invalid or missing token.');
    }

    try {
        const user = await sqliteDb.prepare('SELECT id FROM users WHERE verification_token = ?').get(token) as { id: string } | undefined;
        if (!user) {
            return res.status(400).send('Invalid or expired verification token.');
        }

        await sqliteDb.prepare('UPDATE users SET is_verified = 1, verification_token = NULL WHERE id = ?').run(user.id);
        
        // Physically redirect the user to /login?verified=true
        res.redirect('/login?verified=true');
    } catch (err: any) {
        console.error('Verification error:', err);
        res.status(500).send('Internal server error');
    }
});

// POST /api/auth/resend-verification
router.post('/resend-verification', async (req: Request, res: Response) => {
    const { email } = req.body;
    if (!email) {
        return res.status(400).json({ error: 'Missing email' });
    }

    try {
        const user = await sqliteDb.prepare('SELECT id, is_verified FROM users WHERE email = ?').get(email) as any;
        if (!user) {
            // For security, return success even if email not found
            return res.json({ success: true });
        }

        if (user.is_verified) {
            return res.status(400).json({ error: 'Email is already verified' });
        }

        const verification_token = crypto.randomBytes(32).toString('hex');
        await sqliteDb.prepare('UPDATE users SET verification_token = ? WHERE id = ?').run(verification_token, user.id);

        try {
            await sendVerificationEmail(email, verification_token);
        } catch (emailErr: any) {
            const emailMsg = emailErr?.message || String(emailErr || '');
            console.warn('[SMTP] Failed to resend verification email:', emailMsg);
            console.log(`[SMTP Verification Link]: http://localhost:3000/api/auth/verify?token=${verification_token}`);
            if (process.env.NODE_ENV === 'production') {
                throw emailErr;
            }
        }

        res.json({ success: true });
    } catch (err: any) {
        console.error('Resend verification error:', err);
        const errMsg = err?.message || String(err || '');
        res.status(500).json({ error: 'Internal server error', details: errMsg });
    }
});

// GET /api/auth/me/:id
router.get('/me/:id', async (req: Request, res: Response) => {
    const { id } = req.params;
    try {
        const user = await sqliteDb.prepare('SELECT * FROM users WHERE id = ?').get(id) as any;
        if (!user) {
            return res.status(404).json({ error: 'User not found' });
        }
        res.json(user);
    } catch (err: any) {
        console.error('Fetch me error:', err);
        const errMsg = err?.message || String(err || '');
        res.status(500).json({ error: 'Internal server error', details: errMsg });
    }
});

// POST /api/auth/reset-password
router.post('/reset-password', async (req: Request, res: Response) => {
    const { email, newPassword } = req.body;
    
    if (!email || !newPassword) {
        return res.status(400).json({ error: 'Missing email or new password' });
    }

    try {
        let user = await sqliteDb.prepare('SELECT id FROM users WHERE email = ?').get(email) as any;
        
        // If not in DB but it's a demo user, insert them into DB so they have a real password!
        if (!user) {
            const demoUsers: Record<string, any> = {
                'teacher@elora.com': { id: 'teacher_1', name: 'Ms. Sarah Jenkins', role: 'teacher', is_verified: 1 },
                'student@elora.com': { id: 'student_1', name: 'Leo Jenkins', role: 'student', is_verified: 1 },
                'parent@elora.com': { id: 'parent_1', name: 'David Jenkins', role: 'parent', is_verified: 1 }
            };
            const demoUser = demoUsers[email.toLowerCase()];
            
            if (demoUser) {
                user = { id: demoUser.id };
                await sqliteDb.prepare(`
                    INSERT INTO users (id, name, email, role, is_verified)
                    VALUES (?, ?, ?, ?, ?)
                `).run(demoUser.id, demoUser.name, email.toLowerCase(), demoUser.role, demoUser.is_verified);
            } else {
                return res.status(404).json({ error: 'No account found with this email' });
            }
        }

        const salt = await bcrypt.genSalt(10);
        const password_hash = await bcrypt.hash(newPassword, salt);
        
        await sqliteDb.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(password_hash, user.id);
        
        res.json({ success: true });
    } catch (err: any) {
        console.error('Reset password error:', err);
        const errMsg = err?.message || String(err || '');
        res.status(500).json({ error: 'Internal server error', details: errMsg });
    }
});

export default router;
