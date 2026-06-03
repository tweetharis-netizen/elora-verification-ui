import { askEloraHandler } from '../server/controllers/ai.js';
import type { Request, Response } from 'express';
import dotenv from 'dotenv';
import path from 'path';

dotenv.config({ path: path.join(process.cwd(), '.env.local'), override: true });

async function runTest(role: string, prompt: string, useCase: string = 'chat') {
    console.log(`\n--- Testing ${role.toUpperCase()} ---`);
    console.log(`Prompt: "${prompt}"`);

    const req = {
        body: { role, prompt, useCase, contextMeta: {} },
        user: { id: `${role}_1`, role }
    } as unknown as Request & { user: any };

    const res = {
        status: (code: number) => {
            console.log(`[Status] ${code}`);
            return res;
        },
        json: (data: any) => {
            console.log(`[Response]`, JSON.stringify(data, null, 2));
            return res;
        }
    } as unknown as Response;

    await askEloraHandler(req, res);
}

async function main() {
    await runTest('teacher', 'I am so overwhelmed with grading and planning my classes. Help me.');
    await runTest('student', 'This is stupid. I will never get this fraction math.');
    await runTest('parent', 'I am so worried my child is falling behind in science.');
}

main().catch(console.error);
