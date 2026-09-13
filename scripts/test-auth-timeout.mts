import assert from 'node:assert/strict';
import { requireAuth, requireRole, AuthRequest } from '../server/middleware/auth.js';
import { supabase } from '../server/supabase.js';
import { Response } from 'express';

console.log('🧪 Starting Auth Timeout & Security Smoke Tests');

function mockReqRes(headers: any = {}): { req: AuthRequest, res: Response, next: any } {
    const req: any = { headers, query: {} };
    const res: any = {
        statusCode: 200,
        jsonData: null,
        status(code: number) { this.statusCode = code; return this; },
        json(data: any) { this.jsonData = data; return this; }
    };
    let nextCalled = false;
    const next = () => { nextCalled = true; };
    return { req, res, next: () => { req.nextCalled = true; } };
}

async function runTests() {
    let mockUser: any = null;
    let dbLookupError: Error | null = null;
    let mockSupabaseUser: any = null;
    let mockSupabaseError: any = null;

    // Stub getWithTimeout
    (global as any).__mockGetWithTimeout = async (query: string, timeoutMs: number, ...params: any[]) => {
        if (dbLookupError) throw dbLookupError;
        return mockUser;
    };

    // Stub supabase (it's an object, we can just overwrite the method)
    supabase.auth.getUser = async (token: string) => {
        return { data: { user: mockSupabaseUser }, error: mockSupabaseError } as any;
    };

    const runMiddleware = async (req: AuthRequest, res: Response) => {
        let called = false;
        await requireAuth(req, res, () => { called = true; });
        return called;
    };

    // A. DB lookup succeeds -> canonical DB identity used
    console.log('Test A: DB lookup succeeds -> canonical DB identity used');
    mockSupabaseUser = { id: 'uuid-123', email: 'user@test.com', user_metadata: { role: 'student' } };
    mockUser = { id: 'uuid-123', email: 'user@test.com', role: 'teacher', name: 'Real Teacher' }; // DB says teacher
    dbLookupError = null;
    let { req, res } = mockReqRes({ authorization: 'Bearer VALID_TOKEN' });
    let proceeded = await runMiddleware(req, res);
    assert.equal(proceeded, true);
    assert.equal(req.user?.role, 'teacher');
    assert.equal(req.user?.name, 'Real Teacher');

    // B. DB lookup times out -> headers cannot override identity
    console.log('Test B: DB lookup times out for JWT -> uses JWT identity, no header escalation');
    mockSupabaseUser = { id: 'uuid-123', email: 'user@test.com', user_metadata: { role: 'student' } };
    dbLookupError = new Error('DB timeout');
    mockUser = null;
    ({ req, res } = mockReqRes({ 
        authorization: 'Bearer VALID_TOKEN',
        'x-user-role': 'teacher' // Attempt privilege escalation via header
    }));
    proceeded = await runMiddleware(req, res);
    assert.equal(proceeded, true); // Should proceed with JWT
    assert.equal(req.user?.role, 'student', 'Should not allow escalation via x-user-role');
    assert.equal(req.user?.id, 'uuid-123');

    // C. DB unavailable for header-only auth -> fails safely (503)
    console.log('Test C: DB unavailable for header-only auth -> fails safely');
    mockSupabaseUser = null;
    mockSupabaseError = new Error('Invalid token');
    dbLookupError = new Error('DB timeout');
    ({ req, res } = mockReqRes({ 'x-user-id': 'uuid-123', 'x-user-role': 'teacher' }));
    proceeded = await runMiddleware(req, res);
    assert.equal(proceeded, false);
    assert.equal((res as any).statusCode, 503);
    assert.ok((res as any).jsonData?.error.includes('unavailable'));

    // D. Header auth succeeds -> uses DB identity
    console.log('Test D: Header auth succeeds -> uses DB identity');
    mockUser = { id: 'uuid-123', role: 'teacher', name: 'Real Teacher' };
    dbLookupError = null;
    ({ req, res } = mockReqRes({ 'x-user-id': 'uuid-123' }));
    proceeded = await runMiddleware(req, res);
    assert.equal(proceeded, true);
    assert.equal(req.user?.role, 'teacher');

    // E. Invalid header session -> rejected (401)
    console.log('Test E: Invalid header session -> rejected');
    mockUser = null; // not found in DB
    dbLookupError = null;
    ({ req, res } = mockReqRes({ 'x-user-id': 'hacker-123' }));
    proceeded = await runMiddleware(req, res);
    assert.equal(proceeded, false);
    assert.equal((res as any).statusCode, 401);

    // F. requireRole correctly enforces role
    console.log('Test F: requireRole enforcement');
    ({ req, res } = mockReqRes());
    req.user = { id: '1', role: 'student', name: 'S', email: 's@a.com', createdAt: '', lastActive: '' };
    
    let nextCalled = false;
    const requireTeacher = requireRole('teacher');
    await requireTeacher(req, res, () => { nextCalled = true; });
    assert.equal(nextCalled, false);
    assert.equal((res as any).statusCode, 403);

    // G. Nil/sentinel UUID -> rejected (401)
    console.log('Test G: Nil/sentinel UUID rejected');
    mockUser = null;
    ({ req, res } = mockReqRes({ 'x-user-id': '00000000-0000-0000-0000-000000000000' }));
    proceeded = await runMiddleware(req, res);
    assert.equal(proceeded, false);
    assert.equal((res as any).statusCode, 401);

    // H. Postgres statement_timeout error code 57014 terminates and fails closed
    console.log('Test H: Postgres 57014 (query_canceled) statement timeout terminates query');
    const pgTimeoutErr: any = new Error('canceling statement due to statement timeout');
    pgTimeoutErr.code = '57014';
    dbLookupError = pgTimeoutErr;
    ({ req, res } = mockReqRes({ 'x-user-id': 'valid-user-id' }));
    proceeded = await runMiddleware(req, res);
    assert.equal(proceeded, false);
    assert.equal((res as any).statusCode, 503);
    assert.ok((res as any).jsonData?.error.includes('unavailable'));

    console.log('✓ All auth security tests passed successfully!');
    process.exit(0);
}

runTests().catch(err => {
    console.error('❌ Test failed with error:', err);
    process.exit(1);
});
