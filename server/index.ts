process.on('unhandledRejection', (reason, promise) => {
  console.error('[FATAL] Unhandled Rejection at:', promise, 'reason:', reason);
});

process.on('uncaughtException', (error) => {
  console.error('[FATAL] Uncaught Exception thrown:', error);
});

import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import helmet from 'helmet';
import { globalRateLimiter, aiRateLimiter, waitlistRateLimiter, sanitizeInputs, generateRequestId } from './middleware/security.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load environment variables from .env and .env.local
dotenv.config();
dotenv.config({ path: path.resolve(__dirname, '../.env.local'), override: true });

if (process.env.NODE_ENV === 'production' && !process.env.JWT_SECRET) {
    throw new Error('JWT_SECRET must be configured in production');
}

import { db } from './db.js';
import { initDb } from './db/init.js';
import { seedTeacherDemoNotifications, seedParentDemoNotifications, seedStudentDemoNotifications } from './demo/seedNotifications.js';

import teacherRoutes from './routes/teacher.routes.js';
import classesRoutes from './routes/classes.routes.js';
import assignmentsRouter from './routes/assignments.js';
import studentsRoutes from './routes/students.routes.js';
import parentsRoutes from './routes/parents.routes.js';
import aiRoutes from './routes/ai.routes.js';
import llmRoutes from './routes/llm.routes.js';
import copilotFeedbackRoutes from './routes/copilotFeedback.routes.js';
import copilotInsightsRoutes from './routes/copilotInsights.routes.js';
import mlFeedbackRoutes from './routes/mlFeedback.routes.js';
import notificationsRoutes from './routes/notifications.routes.js';
import userRoutes from './routes/user.routes.js';
import chatsRoutes from './routes/chats.routes.js';

import eloraRoutes from './routes/elora.routes.js';
import mcpRoutes from './routes/mcp.routes.js';
import mcpStatusRoutes from './routes/mcpStatus.routes.js';
import geminiRoutes from './routes/geminiRoutes.js';
import remediationRoutes from './routes/remediation.routes.js';
import authRoutes from './routes/auth.routes.js';
import googleRoutes from './routes/google.routes.js';
import waitlistRoutes from './routes/waitlist.routes.js';
import contactRoutes from './routes/contact.routes.js';
import filesRoutes from './routes/files.routes.js';
import standardsRoutes from './routes/standards.routes.js';
import synthesisRoutes from './routes/synthesis.routes.js';
import practiceRoutes from './routes/practice.routes.js';
import analyticsRoutes from './routes/analytics.routes.js';
import messagesRoutes from './routes/messages.routes.js';
import calendarRoutes from './routes/calendar.routes.js';
import questRoutes from './routes/quest.routes.js';
import documentRoutes from './routes/document.routes.js';
import submissionsRouter from './routes/submissions.js';
import githubRoutes from './routes/github.routes.js';
import gradingRoutes from './routes/grading.routes.js';
import alertRoutes from './routes/alert.routes.js';
import dashboardRoutes from './routes/dashboard.routes.js';
import notesRoutes from './routes/notes.routes.js';
import feynmanRoutes from './routes/feynman.routes.js';
import { semanticRouter } from './services/semanticRouter.js';
import { requireSharedSecret } from './middleware/requireSharedSecret.js';

const app = express();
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

const PORT = process.env.PORT ? parseInt(process.env.PORT, 10) : 4000;
const HOST = process.env.HOST || '0.0.0.0';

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
    // Production domains
    'https://e-lora.dev',
    'https://www.e-lora.dev',
    'https://elora-shbe.onrender.com',
    'https://elora-verification-ui.vercel.app',
    // Dynamic origins from environment
    process.env.FRONTEND_URL,
    process.env.APP_URL,
    process.env.NEXT_PUBLIC_SITE_URL,
    // Local development
    'http://localhost:3000',
    'http://localhost:4000',
    'http://localhost:5173',
    'http://127.0.0.1:3000',
    'http://127.0.0.1:4000',
    'http://127.0.0.1:5173',
].filter(Boolean).map(o => (o as string).replace(/\/+$/, ''));

const corsOptions: cors.CorsOptions = {
    origin: (origin, callback) => {
        // Allow server-to-server requests (no Origin header) and listed origins.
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

// ── Body Size Limit ───────────────────────────────────────────────────────────
// 1 MB cap prevents large-payload DoS attacks; /api/feynman allows 10 MB for base64 audio.
const json1mb = express.json({ limit: '1mb' });
app.use('/api/feynman', express.json({ limit: '10mb' }));
app.use((req, res, next) => {
    if (req.path.startsWith('/api/feynman')) return next();
    return json1mb(req, res, next);
});
app.use(express.urlencoded({ extended: true, limit: '1mb' }));

// ── Request ID Generator ──────────────────────────────────────────────────────
app.use(generateRequestId);

// ── Device Context Middleware ─────────────────────────────────────────────────
// Extracts timezone, device type, and geolocation hints from request headers/UA
import { deviceContextMiddleware } from './middleware/deviceContext.js';
app.use(deviceContextMiddleware);

// ── Global Rate Limiter ───────────────────────────────────────────────────────
app.use(globalRateLimiter);

// ── Input Sanitisation ────────────────────────────────────────────────────────
app.use(sanitizeInputs);

// ── Database Initialization State & Readiness Coordination ───────────────────
// Non-blocking initialization allows immediate port binding for Render / cloud deployments
let isDbReady = false;
let dbInitPromise: Promise<void> | null = null;

export function initializeAppDatabase(): Promise<void> {
    if (!dbInitPromise) {
        dbInitPromise = (async () => {
            console.log('[ELORA SERVER] Initializing database...');
            await initDb();
            isDbReady = true;
            console.log('[ELORA SERVER] Database schema is verified and ready.');

            // Seed initial demo notifications in non-production environments.
            if (process.env.NODE_ENV !== 'production') {
                const teacher = db.users.find(u => u.role === 'teacher');
                if (teacher) {
                    seedTeacherDemoNotifications(teacher.id);
                    console.log(`[seed] Seeded notifications for teacher ${teacher.id}`);
                }
                
                const parent = db.users.find(u => u.role === 'parent');
                if (parent) {
                    seedParentDemoNotifications(parent.id);
                    console.log(`[seed] Seeded notifications for parent ${parent.id}`);
                }

                const student = db.users.find(u => u.role === 'student');
                if (student) {
                    seedStudentDemoNotifications(student.id);
                    console.log(`[seed] Seeded notifications for student ${student.id}`);
                }
            }
        })().catch(err => {
            console.error('[FATAL] Failed to initialize database. Server startup aborted:', err);
            if (process.env.NODE_ENV === 'production') {
                process.exit(1);
            }
            throw err;
        });
    }
    return dbInitPromise;
}

// ── Health Check & API Liveness Routes ──────────────────────────────────────
// Fast liveness endpoints that respond immediately for cloud port scanners
app.get(['/health', '/api/health'], (_req, res) => {
    res.json({ status: 'ok', uptime: process.uptime(), dbReady: isDbReady });
});

// ── Database Readiness Gate Middleware ──────────────────────────────────────
// Ensures API requests wait for database migration and verification without blocking
// initial HTTP port binding required by Render / cloud health checkers.
app.use('/api', async (req, res, next) => {
    if (req.path === '' || req.path === '/' || req.path === '/health') {
        return next();
    }
    if (!isDbReady) {
        try {
            await initializeAppDatabase();
        } catch (err: any) {
            return res.status(503).json({ error: 'Database initialization failed', details: err?.message });
        }
    }
    next();
});

// ── API Route Declarations ───────────────────────────────────────────────────
app.use('/api/teacher', teacherRoutes);
app.use('/api/classes', classesRoutes);
app.use('/api/assignments', assignmentsRouter);
app.use('/api/student', studentsRoutes);
app.use('/api/parent', parentsRoutes);
app.use('/api/ai', aiRateLimiter, aiRoutes);
app.use('/api/llm', aiRateLimiter, llmRoutes);
app.use('/api/mcp', requireSharedSecret('MCP_GATEWAY_SECRET', 'x-mcp-gateway-secret'), mcpRoutes);
app.use('/api/internal/mcp', requireSharedSecret('INTERNAL_API_SECRET', 'x-internal-secret'), mcpStatusRoutes);
app.use('/api/copilot', copilotFeedbackRoutes);
app.use('/api/internal/copilot', copilotInsightsRoutes);
app.use('/api/ml/feedback', mlFeedbackRoutes);
app.use('/api/elora', eloraRoutes);
app.use('/api', geminiRoutes);
app.use('/api/remediation', remediationRoutes);
app.use('/api/user', userRoutes);
app.use('/api/notifications', notificationsRoutes);
app.use('/api/chats', chatsRoutes);
app.use('/api/calendar', calendarRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/auth/google', googleRoutes);
app.use('/api/waitlist', waitlistRateLimiter, waitlistRoutes);
app.use('/api/contact', contactRoutes);
app.use('/api/files', filesRoutes);
app.use('/api/standards', standardsRoutes);
app.use('/api/synthesis', synthesisRoutes);
app.use('/api/practice', aiRateLimiter, practiceRoutes);
app.use('/api/analytics', aiRateLimiter, analyticsRoutes);
app.use('/api/messages', aiRateLimiter, messagesRoutes);
app.use('/api/quests', aiRateLimiter, questRoutes);
app.use('/api/documents', documentRoutes);
import pdfExtractRoutes from './routes/documents.js';
app.use('/api/documents', pdfExtractRoutes);
app.use('/api/submissions', submissionsRouter);
app.use('/api/github', githubRoutes);
app.use('/api/grading', gradingRoutes);
app.use('/api/alerts', alertRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/notes', notesRoutes);
app.use('/api/feynman', aiRateLimiter, feynmanRoutes);

// Default API route to verify API is running
app.get('/api', (req, res) => {
    res.json({ status: 'API is running', version: '1.0.0' });
});

// ── API 404 Handler ──────────────────────────────────────────────────────────
app.all('/api/*', (req, res) => {
    res.status(404).json({ error: `Not Found: ${req.method} ${req.path}` });
});

// ── API Global Error Handler ──────────────────────────────────────────────────
app.use((err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
    console.error('API Error:', err);
    const requestId = (req as any).requestId;
    const userId = (req as any).user?.id || 'anonymous';
    
    console.error('[API-ERROR]', JSON.stringify({
        requestId,
        userId,
        path: req.path,
        method: req.method,
        error: err.message || String(err),
        timestamp: new Date().toISOString()
    }));

    res.status(500).json({ 
        error: 'Internal Server Error',
        details: err.message || String(err)
    });
});

// ── Static File Serving ──────────────────────────────────────────────────────
const distPath = path.resolve(__dirname, '../dist');

// Serve favicon files with no-cache headers so crawlers (Googlebot) always
// get the latest version and intermediate CDN/proxy caches are bypassed.
const faviconFiles = [
    '/favicon.ico',
    '/favicon.svg',
    '/favicon.png',
    '/favicon-48x48.png',
    '/favicon-96x96.png',
    '/favicon-192x192.png',
    '/favicon-512x512.png',
    '/apple-touch-icon.png',
];
faviconFiles.forEach((file) => {
    app.get(file, (req, res) => {
        res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
        res.setHeader('Pragma', 'no-cache');
        res.setHeader('Expires', '0');
        res.sendFile(path.join(distPath, file));
    });
});

app.use(express.static(distPath));

// ── SPA Catch-All Route ──────────────────────────────────────────────────────
app.get('*', (req, res) => {
    res.sendFile(path.join(distPath, 'index.html'));
});

// ── Background AI Initialization (Non-blocking for Render port binding) ──────
// Initialize MiniLM Semantic Router (~90MB RAM) while relying on Regex for Privacy Firewall to stay under 512MB RAM.
semanticRouter.init().catch(err => console.error('Semantic Router init skipped:', err));

// Initialize MCP Memory Bridge health tracking
import { initializeMemoryBridge } from './lib/mcpMemoryBridge.js';
initializeMemoryBridge();

// ── Server HTTP Port Binding (Immediate for Render port scanner) ─────────────
const server = app.listen(PORT, HOST, () => {
    console.log(`[ELORA SERVER] Actively listening on http://${HOST}:${PORT}`);
});

// Kick off database initialization in background (readiness gate middleware protects API endpoints)
initializeAppDatabase().catch(err => {
    console.error('[ELORA SERVER] Database initialization background error:', err);
});

export { app, server };
