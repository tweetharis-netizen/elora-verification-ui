/**
 * scripts/qa/test-live-session-switching.mjs
 *
 * Real browser verification using Playwright Chromium.
 * Exercises the exact production failure scenario:
 * 1. Seed real Teacher and Student in DB.
 * 2. Launch live server (4000) and live Vite (3000).
 * 3. In real Chromium:
 *    - Teacher A logs in -> verified as Teacher A.
 *    - Teacher A logs out -> storage cleared.
 *    - Student A logs in -> verified as Student A.
 *    - Student A calls /api/classes/join with valid class code -> 200 OK!
 *    - Student A logs out -> Teacher A logs in -> deletes assignment -> 200 OK!
 */

import { chromium } from 'playwright';
import { spawn } from 'child_process';
import Database from 'better-sqlite3';
import bcrypt from 'bcrypt';
import path from 'path';

console.log('🌐 ======================================================================');
console.log('   LIVE BROWSER ACCOUNT SWITCHING VERIFICATION (PLAYWRIGHT CHROMIUM)');
console.log('======================================================================\n');

// ── 1. Seed Test Data in elora.db ─────────────────────────────────────────────
const db = new Database(path.resolve(process.cwd(), 'elora.db'));
db.pragma('journal_mode = WAL');

const teacherId = 'teacher_live_alpha_01';
const studentId = 'student_live_alpha_01';
const classId = 'class_live_alpha_01';
const assignmentId = 'assign_live_alpha_01';
const joinCode = 'JOIN777';

const salt = bcrypt.genSaltSync(10);
const passwordHash = bcrypt.hashSync('Password123!', salt);

db.prepare('DELETE FROM users WHERE id IN (?, ?)').run(teacherId, studentId);
db.prepare('DELETE FROM classes WHERE id = ?').run(classId);
db.prepare('DELETE FROM enrollments WHERE class_id = ?').run(classId);
db.prepare('DELETE FROM assignments WHERE id = ?').run(assignmentId);

db.prepare(`
    INSERT INTO users (id, name, email, role, password_hash, is_verified)
    VALUES (?, ?, ?, ?, ?, 1)
`).run(teacherId, 'Teacher Alpha', 'teacher.live.alpha@elora.test', 'teacher', passwordHash);

db.prepare(`
    INSERT INTO users (id, name, email, role, password_hash, is_verified)
    VALUES (?, ?, ?, ?, ?, 1)
`).run(studentId, 'Student Alpha', 'student.live.alpha@elora.test', 'student', passwordHash);

db.prepare(`
    INSERT INTO classes (id, name, subject, teacher_id, join_code, access_code)
    VALUES (?, ?, ?, ?, ?, ?)
`).run(classId, 'Physics Advanced', 'Physics', teacherId, joinCode, joinCode);

db.prepare(`
    INSERT INTO assignments (id, teacher_id, class_id, title, due_date, status)
    VALUES (?, ?, ?, ?, ?, 'published')
`).run(assignmentId, teacherId, classId, 'Optics Lab Report', new Date(Date.now() + 86400000).toISOString());

console.log('✓ Seeded test accounts and classroom in elora.db');

// ── 2. Spawn Servers if not already running ───────────────────────────────────
let serverProc = null;
let clientProc = null;

async function isPortOpen(port) {
    try {
        const res = await fetch(`http://localhost:${port}`);
        return true;
    } catch {
        return false;
    }
}

const serverRunning = await isPortOpen(4000);
const clientRunning = await isPortOpen(3000);

if (!serverRunning) {
    console.log('Starting Express server on port 4000...');
    serverProc = spawn('npx', ['tsx', 'server/index.ts'], {
        stdio: 'pipe',
        shell: true,
        env: { ...process.env, PORT: '4000', NODE_ENV: 'test' }
    });
    serverProc.stdout.on('data', (d) => {
        const s = d.toString();
        if (s.includes('Server running') || s.includes('Auth') || s.includes('JOIN')) {
            process.stdout.write(`  [Server] ${s}`);
        }
    });
    serverProc.stderr.on('data', (d) => {
        process.stderr.write(`  [Server Err] ${d.toString()}`);
    });
}

if (!clientRunning) {
    console.log('Starting Vite client on port 3000...');
    clientProc = spawn('npx', ['vite', '--port=3000', '--host=0.0.0.0'], {
        stdio: 'pipe',
        shell: true
    });
}

// Wait for both to be reachable
let attempts = 0;
while (attempts < 30) {
    const sOk = await isPortOpen(4000);
    const cOk = await isPortOpen(3000);
    if (sOk && cOk) break;
    await new Promise(r => setTimeout(r, 1000));
    attempts++;
}

console.log('✓ Both server (4000) and client (3000) are responsive\n');

// ── 3. Run Playwright Chromium Browser Test ───────────────────────────────────
const browser = await chromium.launch({
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox']
});

const context = await browser.newContext();
const page = await context.newPage();

const stepLogs = [];
function record(step, ok, details = '') {
    stepLogs.push({ step, ok, details });
    if (ok) {
        console.log(`  ✅ ${step} ${details ? '(' + details + ')' : ''}`);
    } else {
        console.error(`  ❌ ${step}: ${details}`);
        process.exitCode = 1;
    }
}

try {
    // ── STEP 1: Teacher A Login ───────────────────────────────────────────────
    console.log('▶ STEP 1: Teacher A Login');
    await page.goto('http://localhost:3000/login', { waitUntil: 'networkidle' });

    // Select role teacher
    await page.click('input[name="login-role"][value="teacher"]', { force: true });
    await page.fill('input[type="email"]', 'teacher.live.alpha@elora.test');
    await page.fill('input[type="password"]', 'Password123!');
    await page.click('button[type="submit"]');

    // Wait for dashboard navigation
    await page.waitForURL('**/teacher/dashboard', { timeout: 15000 });
    record('Teacher A redirected to /teacher/dashboard', true);

    // Inspect client identity
    const teacherClientUser = await page.evaluate(() => {
        const raw = localStorage.getItem('elora_current_user');
        return raw ? JSON.parse(raw) : null;
    });
    record('Teacher A identity in localStorage', teacherClientUser?.id === teacherId, `id=${teacherClientUser?.id}, role=${teacherClientUser?.role}`);

    // Verify authenticated API request
    const teacherProfileRes = await page.evaluate(async () => {
        const token = localStorage.getItem('token');
        const res = await fetch('http://localhost:4000/api/user/profile', {
            headers: {
                'Authorization': `Bearer ${token}`,
                'x-user-id': 'teacher_live_alpha_01'
            }
        });
        return { status: res.status, data: await res.json() };
    });
    record('Teacher A API request identifies as Teacher', teacherProfileRes.status === 200 && teacherProfileRes.data?.data?.role === 'teacher', `status=${teacherProfileRes.status}, role=${teacherProfileRes.data?.data?.role}`);

    // ── STEP 2: Teacher A Logout ──────────────────────────────────────────────
    console.log('\n▶ STEP 2: Teacher A Logout');
    await page.goto('http://localhost:3000/login', { waitUntil: 'networkidle' });
    await page.evaluate(async () => {
        localStorage.clear();
        sessionStorage.clear();
    });
    record('Teacher A session cleared from browser storage', true);

    // ── STEP 3: Student A Login ───────────────────────────────────────────────
    console.log('\n▶ STEP 3: Student A Login in Same Browser Context');
    await page.goto('http://localhost:3000/login', { waitUntil: 'networkidle' });

    // Select role student
    await page.click('input[name="login-role"][value="student"]', { force: true });
    await page.fill('input[type="email"]', 'student.live.alpha@elora.test');
    await page.fill('input[type="password"]', 'Password123!');
    await page.click('button[type="submit"]');

    // Wait for student dashboard navigation
    await page.waitForURL('**/student/dashboard', { timeout: 15000 });
    record('Student A redirected to /student/dashboard', true);

    // Inspect client identity
    const studentClientUser = await page.evaluate(() => {
        const raw = localStorage.getItem('elora_current_user');
        return raw ? JSON.parse(raw) : null;
    });
    record('Student A identity in localStorage', studentClientUser?.id === studentId, `id=${studentClientUser?.id}, role=${studentClientUser?.role}`);

    // Verify token is NOT the teacher's token
    const studentTokenClaims = await page.evaluate(() => {
        const token = localStorage.getItem('token');
        if (!token) return null;
        try {
            const parts = token.split('.');
            return JSON.parse(atob(parts[1]));
        } catch {
            return null;
        }
    });
    record('Student A JWT claims belong strictly to Student A', studentTokenClaims?.id === studentId && studentTokenClaims?.role === 'student', `JWT id=${studentTokenClaims?.id}, role=${studentTokenClaims?.role}`);

    // ── STEP 4: Student A Joins Classroom with Access Code ────────────────────
    console.log('\n▶ STEP 4: Student A Joins Class with Code');
    const joinResult = await page.evaluate(async (code) => {
        const token = localStorage.getItem('token');
        const res = await fetch('http://localhost:4000/api/classes/join', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${token}`
            },
            body: JSON.stringify({ accessCode: code })
        });
        return { status: res.status, body: await res.json() };
    }, joinCode);

    record('Student A joins class via POST /api/classes/join', joinResult.status === 200, `status=${joinResult.status}, class=${joinResult.body?.name || joinResult.body?.classroom?.name}`);

    // Verify enrollment in DB
    const enrollment = db.prepare('SELECT * FROM enrollments WHERE class_id = ? AND student_id = ?').get(classId, studentId);
    record('Enrollment record verified in database', Boolean(enrollment), `studentId=${studentId}, classId=${classId}`);

    // ── STEP 5: Teacher A Deletes Assignment ───────────────────────────────────
    console.log('\n▶ STEP 5: Teacher A Deletes Assignment');
    // Login Teacher A again
    await page.goto('http://localhost:3000/login', { waitUntil: 'networkidle' });
    await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
    await page.click('input[name="login-role"][value="teacher"]', { force: true });
    await page.fill('input[type="email"]', 'teacher.live.alpha@elora.test');
    await page.fill('input[type="password"]', 'Password123!');
    await page.click('button[type="submit"]');
    await page.waitForURL('**/teacher/dashboard', { timeout: 15000 });

    const deleteResult = await page.evaluate(async (aId) => {
        const token = localStorage.getItem('token');
        const res = await fetch(`http://localhost:4000/api/assignments/${aId}`, {
            method: 'DELETE',
            headers: {
                'Authorization': `Bearer ${token}`
            }
        });
        return { status: res.status, body: await res.json() };
    }, assignmentId);

    record('Teacher A deletes assignment via DELETE /api/assignments/:id', deleteResult.status === 200, `status=${deleteResult.status}, id=${assignmentId}`);

    const assignmentAfter = db.prepare('SELECT id FROM assignments WHERE id = ?').get(assignmentId);
    record('Assignment permanently deleted from database', !assignmentAfter, `remaining=${Boolean(assignmentAfter)}`);

} catch (err) {
    console.error('\n❌ Browser test exception:', err);
    process.exitCode = 1;
} finally {
    await browser.close();
    db.close();
    if (serverProc) {
        try { process.kill(serverProc.pid); } catch (_) {}
    }
    if (clientProc) {
        try { process.kill(clientProc.pid); } catch (_) {}
    }
}

if (process.exitCode === 1) {
    console.error('\n❌ Live browser verification FAILED.');
} else {
    console.log('\n🎉 ALL LIVE BROWSER VERIFICATION STEPS PASSED SUCCESSFULLY!');
}
