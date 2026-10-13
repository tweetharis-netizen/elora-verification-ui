#!/usr/bin/env tsx
import assert from 'node:assert/strict';
import express from 'express';
import http from 'node:http';
import bcrypt from 'bcrypt';
import { db } from '../server/database.js';
import authRoutes from '../server/routes/auth.routes.js';

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-login-role-secret';

const passwordHash = await bcrypt.hash('correct-password', 4);
const updates: string[] = [];

(db as any).get = async (query: string) => {
    if (query.includes('SELECT * FROM users WHERE LOWER(email)')) {
        return {
            id: 'student-account',
            name: 'Student',
            email: 'student@test.elora',
            role: 'student',
            password_hash: passwordHash,
            is_verified: 1,
        };
    }
    return null;
};
(db as any).run = async (query: string) => {
    updates.push(query);
    return { changes: 0 };
};

const app = express();
app.use(express.json());
app.use('/api/auth', authRoutes);
const server = http.createServer(app);
await new Promise<void>((resolve) => server.listen(19742, resolve));

try {
    const response = await fetch('http://localhost:19742/api/auth/login', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
            email: 'student@test.elora',
            password: 'correct-password',
            selectedRole: 'teacher',
        }),
    });
    const body = await response.json() as { role?: string; token?: string };

    assert.equal(response.status, 200);
    assert.equal(body.role, 'student', 'Login selector must not elevate the account role');
    assert.equal(typeof body.token, 'string');
    assert.equal(updates.some((query) => /UPDATE users SET role/i.test(query)), false);
    console.log('✅ Login role selector cannot change authoritative student role');
} finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
}
