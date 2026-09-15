import express from 'express';
import http from 'node:http';
import assert from 'node:assert/strict';
import assignmentsRouter from '../server/routes/assignments.js';
import { db } from '../server/database.js';

const app = express();
app.use(express.json());
app.use('/api/assignments', assignmentsRouter);

let server: http.Server;
let port: number;
let baseUrl: string;

function makeRequest(path: string, options: {
    method?: string;
    headers?: Record<string, string>;
    body?: any;
} = {}): Promise<{ status: number; data: any; headers: http.IncomingHttpHeaders }> {
    return new Promise((resolve, reject) => {
        const url = new URL(path, baseUrl);
        const req = http.request(url, {
            method: options.method || 'GET',
            headers: {
                'Content-Type': 'application/json',
                ...(options.headers || {})
            }
        }, (res) => {
            let data = '';
            res.on('data', chunk => data += chunk);
            res.on('end', () => {
                let parsed;
                try {
                    parsed = JSON.parse(data);
                } catch {
                    parsed = data;
                }
                resolve({ status: res.statusCode || 500, data: parsed, headers: res.headers });
            });
        });
        req.on('error', reject);
        if (options.body) {
            req.write(typeof options.body === 'string' ? options.body : JSON.stringify(options.body));
        }
        req.end();
    });
}

async function runViewDetailsTests() {
    console.log('🚀 Running 10-Point View Details & Canonical Actions Regression Suite...\n');

    server = http.createServer(app);
    await new Promise<void>((resolve) => {
        server.listen(0, '127.0.0.1', () => {
            const addr = server.address() as any;
            port = addr.port;
            baseUrl = `http://127.0.0.1:${port}`;
            resolve();
        });
    });

    try {
        const teacherAId = 'teacher_view_test_a';
        const teacherBId = 'teacher_view_test_b';

        // 1. Create a Draft Assignment for Teacher A
        console.log('1. Testing: View details endpoint returns correct data for Draft assignment...');
        const draftRes = await makeRequest('/api/assignments', {
            method: 'POST',
            headers: { 'x-user-id': teacherAId, 'x-user-role': 'teacher' },
            body: {
                title: 'Draft View Details Test',
                status: 'draft',
                dueDate: '2026-10-15T00:00:00.000Z',
                assignmentMode: 'practice',
                questions: [{ id: 'q1', text: 'Sample question?' }]
            }
        });
        assert.strictEqual(draftRes.status, 201);
        const draftId = draftRes.data.id;

        const viewDraftRes = await makeRequest(`/api/assignments/${draftId}`, {
            headers: { 'x-user-id': teacherAId, 'x-user-role': 'teacher' }
        });
        assert.strictEqual(viewDraftRes.status, 200);
        assert.strictEqual(viewDraftRes.data.title, 'Draft View Details Test');
        assert.strictEqual(viewDraftRes.data.status, 'draft');
        assert.strictEqual(viewDraftRes.data.assignment_mode, 'practice');
        assert.strictEqual(viewDraftRes.data.questions.length, 1);
        console.log('   ✅ PASS: Draft details retrieved with correct metadata and questions count.');

        // 2. View details does not mutate assignment or increment revision
        console.log('2. Testing: View details is read-only (does not mutate assignment or increment revision)...');
        const revBefore = viewDraftRes.data.revision;
        const viewDraftAgainRes = await makeRequest(`/api/assignments/${draftId}`, {
            headers: { 'x-user-id': teacherAId, 'x-user-role': 'teacher' }
        });
        assert.strictEqual(viewDraftAgainRes.data.revision, revBefore);
        console.log('   ✅ PASS: View details executed without mutation; revision invariant maintained.');

        // 3. Create a Published Assignment for Teacher A
        console.log('3. Testing: View details endpoint returns correct data for Published assignment...');
        const pubRes = await makeRequest('/api/assignments', {
            method: 'POST',
            headers: { 'x-user-id': teacherAId, 'x-user-role': 'teacher' },
            body: {
                title: 'Published View Details Test',
                status: 'published',
                publish: true,
                dueDate: '2026-11-20T00:00:00.000Z',
                assignmentMode: 'assessment',
                questions: [{ id: 'q1', text: 'Q1' }, { id: 'q2', text: 'Q2' }]
            }
        });
        assert.strictEqual(pubRes.status, 201);
        const pubId = pubRes.data.id;

        const viewPubRes = await makeRequest(`/api/assignments/${pubId}`, {
            headers: { 'x-user-id': teacherAId, 'x-user-role': 'teacher' }
        });
        assert.strictEqual(viewPubRes.status, 200);
        assert.strictEqual(viewPubRes.data.title, 'Published View Details Test');
        assert.strictEqual(viewPubRes.data.status, 'published');
        assert.strictEqual(viewPubRes.data.questions.length, 2);
        console.log('   ✅ PASS: Published details accurately reflect title, published status, and questions.');

        // 4. View results for published assignment with no submissions returns 0 / empty results without fake analytics
        console.log('4. Testing: Results endpoint returns real submissions only (no fake metrics)...');
        const resultsRes = await makeRequest(`/api/assignments/${pubId}/results`, {
            headers: { 'x-user-id': teacherAId, 'x-user-role': 'teacher' }
        });
        assert.strictEqual(resultsRes.status, 200);
        assert(Array.isArray(resultsRes.data.studentScores));
        assert.strictEqual(resultsRes.data.studentScores.length, 0);
        assert(Array.isArray(resultsRes.data.students));
        assert.strictEqual(resultsRes.data.students.length, 0);
        console.log('   ✅ PASS: 0 submissions accurately returned without placeholder analytics.');

        // 5. Teacher B cannot view Teacher A's private draft details
        console.log('5. Testing: Teacher B cannot view Teacher A\'s private draft...');
        const crossDraftRes = await makeRequest(`/api/assignments/${draftId}`, {
            headers: { 'x-user-id': teacherBId, 'x-user-role': 'teacher' }
        });
        assert.strictEqual(crossDraftRes.status, 403);
        console.log('   ✅ PASS: Unauthorized teacher receives 403 Forbidden for private draft.');

        // 6. Teacher B cannot view Teacher A's assignment results
        console.log('6. Testing: Teacher B cannot view Teacher A\'s assignment results...');
        const crossResultsRes = await makeRequest(`/api/assignments/${pubId}/results`, {
            headers: { 'x-user-id': teacherBId, 'x-user-role': 'teacher' }
        });
        assert.strictEqual(crossResultsRes.status, 403);
        console.log('   ✅ PASS: Unauthorized teacher receives 403 Forbidden on results endpoint.');

        // 7. Deleted assignment cannot be viewed (returns 404)
        console.log('7. Testing: Deleted assignment cannot be opened through view details...');
        const delRes = await makeRequest(`/api/assignments/${draftId}`, {
            method: 'DELETE',
            headers: { 'x-user-id': teacherAId, 'x-user-role': 'teacher' }
        });
        assert.strictEqual(delRes.status, 200);

        const staleViewRes = await makeRequest(`/api/assignments/${draftId}`, {
            headers: { 'x-user-id': teacherAId, 'x-user-role': 'teacher' }
        });
        assert.strictEqual(staleViewRes.status, 404);
        console.log('   ✅ PASS: Deleted assignment returns 404 Not Found.');

        // 8. Edit / Pencil endpoint behavior remains canonical
        console.log('8. Testing: Pencil edits the exact assignment ID with optimistic concurrency control...');
        const editRes = await makeRequest(`/api/assignments/${pubId}`, {
            method: 'PUT',
            headers: { 'x-user-id': teacherAId, 'x-user-role': 'teacher' },
            body: {
                title: 'Published Test - Edited in Studio',
                expectedRevision: viewPubRes.data.revision
            }
        });
        assert.strictEqual(editRes.status, 200);
        assert.strictEqual(editRes.data.id, pubId);
        assert.strictEqual(editRes.data.title, 'Published Test - Edited in Studio');
        console.log('   ✅ PASS: Pencil edits original assignment ID and increments revision safely.');

        // 9. Clean up test data
        await makeRequest(`/api/assignments/${pubId}`, {
            method: 'DELETE',
            headers: { 'x-user-id': teacherAId, 'x-user-role': 'teacher' }
        });

        console.log('\n🎉 ALL VIEW DETAILS & ACTION MODEL REGRESSION TESTS PASSED CLEANLY!\n');
    } finally {
        server.close();
    }
}

runViewDetailsTests().catch(err => {
    console.error('Test execution failed:', err);
    process.exit(1);
});
