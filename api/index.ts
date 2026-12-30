// api/index.ts
// ─────────────────────────────────────────────────────────────────────────────
// Vercel Serverless Function entry point.
// This file wraps the entire Express app so that Vercel can invoke it as a
// serverless function at /api/* routes.
//
// How it works:
//   - Vercel detects files in the /api directory and turns them into functions.
//   - The catch-all filename pattern ([...path].ts or just index.ts with
//     rewrites) routes all /api/* requests here.
//   - We import the Express app (without calling app.listen) and let Vercel's
//     runtime handle the HTTP lifecycle.
// ─────────────────────────────────────────────────────────────────────────────

import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { db } from '../server/db.js';
import { globalRateLimiter, aiRateLimiter, waitlistRateLimiter, sanitizeInputs } from '../server/middleware/security.js';

import teacherRoutes from '../server/routes/teacher.routes.js';
import classesRoutes from '../server/routes/classes.routes.js';
import assignmentsRoutes from '../server/routes/assignments.js';
import studentsRoutes from '../server/routes/students.routes.js';
import parentsRoutes from '../server/routes/parents.routes.js';
import aiRoutes from '../server/routes/ai.routes.js';
import llmRoutes from '../server/routes/llm.routes.js';
import copilotFeedbackRoutes from '../server/routes/copilotFeedback.routes.js';
import copilotInsightsRoutes from '../server/routes/copilotInsights.routes.js';
import notificationRoutes from '../server/routes/notifications.routes.js';
import eloraRoutes from '../server/routes/elora.routes.js';
import geminiRoutes from '../server/routes/geminiRoutes.js';
import authRoutes from '../server/routes/auth.routes.js';
import waitlistRoutes from '../server/routes/waitlist.routes.js';
import contactRoutes from '../server/routes/contact.routes.js';
import notesRoutes from '../server/routes/notes.routes.js';
import feynmanRoutes from '../server/routes/feynman.routes.js';
import { seedTeacherDemoNotifications, seedStudentDemoNotifications, seedParentDemoNotifications } from '../server/demo/seedNotifications.js';

const app = express();

// Trust the first proxy in Vercel to get the real client IP for rate limiting
app.set('trust proxy', 1);

// Suppress server technology disclosure
app.disable('x-powered-by');

// ── Server Header Stripping & Permissions-Policy Middleware ──────────────────
app.use((_req, res, next) => {
    res.removeHeader('Server');
    res.removeHeader('server');
    res.removeHeader('X-Powered-By');
    res.removeHeader('x-powered-by');
    res.removeHeader('X-Render-Origin-Server');

    const originalWriteHead = res.writeHead.bind(res);
    res.writeHead = function (statusCode: number, ...args: any[]) {
        res.removeHeader('Server');
        res.removeHeader('server');
        res.removeHeader('X-Powered-By');
        res.removeHeader('x-powered-by');
        res.removeHeader('X-Render-Origin-Server');
        return (originalWriteHead as any)(statusCode, ...args);
    };

    res.setHeader(
        'Permissions-Policy',
        'camera=(), microphone=(self), geolocation=(), display-capture=(), payment=(), usb=(), autoplay=(), accelerometer=(), gyroscope=(), magnetometer=()'
    );
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    next();
});

// ── HTTP Security Headers ─────────────────────────────────────────────────────
// Helmet sets X-Frame-Options, HSTS, CSP, XSS-Filter, nosniff and more.
app.use(helmet({
    crossOriginEmbedderPolicy: false,
    crossOriginResourcePolicy: { policy: 'cross-origin' },
    crossOriginOpenerPolicy: false,
    hsts: {
        maxAge: 31536000,
        includeSubDomains: true,
        preload: true,
    },
    noSniff: true,
    frameguard: { action: 'sameorigin' },
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
    hidePoweredBy: true,
    xssFilter: true,
    contentSecurityPolicy: {
        directives: {
            defaultSrc: ["'self'"],
            scriptSrc: [
                "'self'",
                "'unsafe-inline'",
                "'unsafe-eval'",
                'challenges.cloudflare.com',
                'https://challenges.cloudflare.com',
                'https://us-assets.i.posthog.com',
                'https://eu-assets.i.posthog.com',
                'https://cdn.tailwindcss.com',
            ],
            styleSrc: [
                "'self'",
                "'unsafe-inline'",
                'https://fonts.googleapis.com',
            ],
            fontSrc: [
                "'self'",
                'data:',
                'https://fonts.gstatic.com',
            ],
            frameSrc: [
                "'self'",
                'blob:',
                'data:',
                'challenges.cloudflare.com',
                'https://challenges.cloudflare.com',
                'https://www.youtube.com',
                'https://www.youtube-nocookie.com',
            ],
            connectSrc: [
                "'self'",
                'https://e-lora.dev',
                'https://www.e-lora.dev',
                'https://elora-shbe.onrender.com',
                'https://elora-verification-ui.vercel.app',
                // Supabase — REST, Auth, Storage, Edge Functions
                'https://*.supabase.co',
                'wss://*.supabase.co',
                // PostHog analytics ingestion
                'https://*.posthog.com',
                'https://us.i.posthog.com',
                'https://eu.i.posthog.com',
                // Cloudflare Turnstile
                'https://challenges.cloudflare.com',
                'https://*.cloudflare.com',
                // Direct LLM APIs
                'https://generativelanguage.googleapis.com',
                'https://api.groq.com',
                'https://openrouter.ai',
                'https://api.cohere.com',
                'https://integrate.api.nvidia.com',
                'https://api.deepseek.com',
                'https://api.sambanova.ai',
                'https://api.cerebras.ai',
                'https://api.plugsky.com',
                'https://api.edenai.run',
                'https://api.z.ai',
                'https://api.moonshot.ai',
            ],
            imgSrc: [
                "'self'",
                'data:',
                'blob:',
                'https://*.supabase.co',
                'https://img.youtube.com',
                'https://i.ytimg.com',
                'https://*.googleusercontent.com',
                'https://*.unsplash.com',
                'https://images.unsplash.com',
            ],
            workerSrc: ["'self'", 'blob:'],
            mediaSrc: ["'self'", 'blob:', 'data:'],
        },
    },
}));

// ── CORS ─────────────────────────────────────────────────────────────────────
// Accepts requests from all known production domains, custom domain e-lora.dev, and dev ports.
const allowedOrigins = [
    'https://e-lora.dev',
    'https://www.e-lora.dev',
    'https://elora-shbe.onrender.com',
    'https://elora-verification-ui.vercel.app',
    process.env.FRONTEND_URL,
    process.env.APP_URL,
    process.env.NEXT_PUBLIC_SITE_URL,
    'http://localhost:3000',
    'http://localhost:4000',
    'http://localhost:5173',
    'http://127.0.0.1:3000',
    'http://127.0.0.1:4000',
    'http://127.0.0.1:5173',
].filter(Boolean).map(o => (o as string).replace(/\/+$/, ''));

const corsOptions: cors.CorsOptions = {
    origin: (origin, callback) => {
        if (!origin) return callback(null, true);
        const normalized = origin.replace(/\/+$/, '');
        if (
            allowedOrigins.includes(normalized) ||
            normalized.endsWith('.e-lora.dev') ||
            normalized.endsWith('.onrender.com') ||
            normalized.endsWith('.vercel.app')
        ) {
            return callback(null, true);
        }
        callback(new Error(`CORS blocked: ${origin}`));
    },
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS', 'HEAD'],
    allowedHeaders: [
        'Content-Type',
        'Authorization',
        'x-user-id',
        'X-User-Id',
        'x-user-role',
        'X-User-Role',
        'x-user-email',
        'X-User-Email',
        'x-timezone',
        'X-Timezone',
        'x-device-type',
        'X-Device-Type',
        'x-country',
        'X-Country',
        'x-region',
        'X-Region',
        'x-request-id',
        'X-Request-Id',
        'Mcp-Method',
        'mcp-method',
        'x-mcp-method',
        'X-Mcp-Method',
        'Accept',
        'Origin',
        'X-Requested-With',
    ],
    exposedHeaders: ['Content-Range', 'X-Content-Range', 'x-request-id', 'X-Request-Id'],
    credentials: true,
    optionsSuccessStatus: 204,
};

app.use(cors(corsOptions));
app.options('*', cors(corsOptions));

// ── Payload Limits & Parsing ─────────────────────────────────────────────────
// Prevent Large Payload DoS attacks by capping JSON bodies at 1MB; /api/feynman allows 10MB for base64 audio.
const json1mb = express.json({ limit: '1mb' });
app.use('/api/feynman', express.json({ limit: '10mb' }));
app.use((req, res, next) => {
    if (req.path.startsWith('/api/feynman')) return next();
    return json1mb(req, res, next);
});
app.use(express.urlencoded({ extended: true, limit: '1mb' }));

// ── Input Sanitisation ───────────────────────────────────────────────────────
app.use(sanitizeInputs);

// ── Global Rate Limiting ─────────────────────────────────────────────────────
// Base protection for all endpoints to prevent basic floods/scrapers.
app.use(globalRateLimiter);


// Seeding for Vercel demo - explicitly seed some basic data.
// Simple check to prevent re-seeding if the function stays warm.
let seeded = false;
if (!seeded) {
    seedTeacherDemoNotifications('teacher_1');
    seedStudentDemoNotifications('student_1');
    seedParentDemoNotifications('parent_1');
    seeded = true;
}

// Mount all routes under their /api/* paths.
// Note: vercel.json rewrites strip the /api prefix before reaching this
// function, so we remount them here with their full path prefix.

// Apply specialized rate limiters
app.use('/api/auth', authRoutes);
app.use('/api/waitlist', waitlistRateLimiter, waitlistRoutes);
app.use('/api/contact', contactRoutes);
app.use('/api/llm', aiRateLimiter, llmRoutes);
app.use('/api/ai', aiRateLimiter, aiRoutes);

app.use('/api/teacher', teacherRoutes);
app.use('/api/classes', classesRoutes);
app.use('/api/assignments', assignmentsRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/student', studentsRoutes);
app.use('/api/parent', parentsRoutes);
app.use('/api/copilot', copilotFeedbackRoutes);
app.use('/api/internal/copilot', copilotInsightsRoutes);
app.use('/api/elora', eloraRoutes);
app.use('/api/notes', notesRoutes);
app.use('/api/feynman', aiRateLimiter, feynmanRoutes);
app.use('/api', geminiRoutes);


// Export the Express app as the default export.
// Vercel's Node.js runtime will call this as a standard
// (req: IncomingMessage, res: ServerResponse) handler.
export default app;
