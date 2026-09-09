import assert from 'node:assert/strict';
import { askEloraHandler } from '../server/controllers/ai.js';

console.log('🧪 Running E2E Verification for Copilot Class Context\n');

const mockRes = () => {
    let statusCode = 200;
    let jsonBody: any = null;
    return {
        status(code: number) {
            statusCode = code;
            return this;
        },
        json(body: any) {
            jsonBody = body;
        },
        getStatusCode() { return statusCode; },
        getBody() { return jsonBody; }
    } as any;
};

const makeReq = (userId: string, role: string, prompt: string, contextMeta: any = {}) => {
    return {
        user: { id: userId, role },
        body: {
            prompt,
            role,
            useCase: `${role}_chat`,
            contextMeta,
            isFirstMessage: false,
            recentUserPrompts: [],
        }
    } as any;
};

async function runE2E() {
    try {
        console.log('\n--- 1. Testing Teacher Role ---');
        let res = mockRes();
        await askEloraHandler(makeReq('teacher_1', 'teacher', 'What classes do I teach?'), res);
        console.log('Q: What classes do I teach?');
        console.log('A:', res.getBody()?.content);
        
        res = mockRes();
        await askEloraHandler(makeReq('teacher_1', 'teacher', 'What classes do I manage?'), res);
        console.log('\nQ: What classes do I manage?');
        console.log('A:', res.getBody()?.content);

        res = mockRes();
        await askEloraHandler(makeReq('teacher_1', 'teacher', 'What assignments do I have in my classes?'), res);
        console.log('\nQ: What assignments do I have in my classes?');
        console.log('A:', res.getBody()?.content);

        console.log('\n--- 2. Testing Student Role ---');
        res = mockRes();
        await askEloraHandler(makeReq('student_1', 'student', 'What classes am I in?'), res);
        console.log('Q: What classes am I in?');
        console.log('A:', res.getBody()?.content);

        res = mockRes();
        await askEloraHandler(makeReq('student_1', 'student', 'Who teaches me?'), res);
        console.log('\nQ: Who teaches me?');
        console.log('A:', res.getBody()?.content);

        res = mockRes();
        await askEloraHandler(makeReq('student_1', 'student', 'What assignments do I have?'), res);
        console.log('\nQ: What assignments do I have?');
        console.log('A:', res.getBody()?.content);

        console.log('\n--- 3. Testing Parent Role ---');
        res = mockRes();
        await askEloraHandler(makeReq('parent_1', 'parent', 'What classes is my child in?'), res);
        console.log('Q: What classes is my child in?');
        console.log('A:', res.getBody()?.content);
        
        console.log('\n--- 4. Testing Unauthorized Access ---');
        // Unauthenticated
        res = mockRes();
        const unauthReq = makeReq('teacher_1', 'teacher', 'What classes do I teach?');
        unauthReq.user = undefined; // Strip user
        await askEloraHandler(unauthReq, res);
        console.log('Unauthenticated access status:', res.getStatusCode());

        // Role Mismatch (Student trying to ask teacher queries via context meta or overriding role)
        res = mockRes();
        await askEloraHandler(makeReq('student_1', 'teacher', 'What classes do I teach?'), res);
        console.log('Student asking teacher role status:', res.getStatusCode(), res.getBody());

    } catch (e) {
        console.error('Test failed:', e);
    }
}

runE2E();
