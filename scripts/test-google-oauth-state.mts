import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';
import { createGoogleOAuthState, verifyGoogleOAuthState } from '../server/security/googleOAuthState.js';

process.env.JWT_SECRET = 'test-google-oauth-state-secret';

const state = createGoogleOAuthState('teacher-account-123');
assert.equal(verifyGoogleOAuthState(state), 'teacher-account-123');

const parts = state.split('.');
assert.equal(parts.length, 3);
const tampered = `${parts[0]}.${Buffer.from(JSON.stringify({ purpose: 'google-classroom-link', teacherId: 'victim-teacher' })).toString('base64url')}.${parts[2]}`;
assert.throws(() => verifyGoogleOAuthState(tampered), /invalid|signature/i);

const expired = jwt.sign(
    { purpose: 'google-classroom-link', teacherId: 'teacher-account-123', nonce: 'expired' },
    process.env.JWT_SECRET,
    { expiresIn: -1, issuer: 'elora', audience: 'google-classroom-oauth' },
);
assert.throws(() => verifyGoogleOAuthState(expired), /expired/i);

console.log('Google Classroom OAuth state tests passed.');
