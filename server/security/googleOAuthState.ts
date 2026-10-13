import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';

const OAUTH_STATE_ISSUER = 'elora';
const OAUTH_STATE_AUDIENCE = 'google-classroom-oauth';
const OAUTH_STATE_PURPOSE = 'google-classroom-link';

function getStateSecret(): string {
    const secret = process.env.JWT_SECRET;
    if (!secret) {
        throw new Error('JWT_SECRET must be configured before starting Google Classroom OAuth.');
    }
    return secret;
}

export function createGoogleOAuthState(teacherId: string): string {
    if (!teacherId || !teacherId.trim()) {
        throw new Error('A verified teacher identity is required.');
    }

    return jwt.sign(
        {
            purpose: OAUTH_STATE_PURPOSE,
            teacherId,
            nonce: crypto.randomUUID(),
        },
        getStateSecret(),
        {
            expiresIn: '10m',
            issuer: OAUTH_STATE_ISSUER,
            audience: OAUTH_STATE_AUDIENCE,
        },
    );
}

export function verifyGoogleOAuthState(state: string): string {
    const decoded = jwt.verify(state, getStateSecret(), {
        issuer: OAUTH_STATE_ISSUER,
        audience: OAUTH_STATE_AUDIENCE,
    }) as jwt.JwtPayload & { purpose?: string; teacherId?: string };

    if (
        decoded.purpose !== OAUTH_STATE_PURPOSE ||
        typeof decoded.teacherId !== 'string' ||
        !decoded.teacherId.trim()
    ) {
        throw new Error('Invalid Google Classroom OAuth state.');
    }

    return decoded.teacherId;
}
