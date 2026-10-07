// src/services/dataService.ts
// ─────────────────────────────────────────────────────────────────────────────
// Central API client.
// • Headers are derived from the CurrentUser set by AuthContext (no hardcoding).
// • AuthContext calls setCurrentUser() on every login/logout.
// • Every fetch helper calls authHeaders() which throws if no user is logged in.
// ─────────────────────────────────────────────────────────────────────────────

import type { CurrentUser } from '../auth/AuthContext';
import type { AssignmentMode } from '../types/assignmentTypes';
import {
    demoClassroomAssignments,
    demoClassroomPractices,
    demoClassroomStreamItems,
    demoClassroomPeople,
} from '../demo/demoTeacherScenarioA';
import { supabase } from '../lib/supabase';
import { buildDeviceContextHeaders } from '../lib/deviceContext';
import { assignmentDraftService } from './assignmentDraftService';
import { assignmentSyncService } from './assignmentSyncService';
import { isDemoUserId } from '../utils/demoContext';

// ── Module-level current-user slot ────────────────────────────────────────────

let _currentUser: CurrentUser | null = null;
let _accessToken: string | null = null;

/**
 * In-memory registry of assignment IDs that have been confirmed deleted in
 * this browser session. Invariant: once an ID is in this set it must NEVER
 * resurface through a cached read or a stale server response.
 * Persisted across the lifetime of the module (i.e. until hard refresh).
 */
export const _deletedAssignmentIds = new Set<string>();

/**
 * Sentinel error thrown by getAssignmentById when the server returns 404.
 * Allows callers (e.g. draft recovery) to distinguish a confirmed deletion
 * from a transient network failure and act accordingly:
 *   - AssignmentNotFoundError  → the assignment is gone; unlink the draft ID.
 *   - Any other Error          → transient fault; preserve the draft link.
 */
export class AssignmentNotFoundError extends Error {
    readonly assignmentId: string;
    constructor(id: string) {
        super(`Assignment not found: ${id}`);
        this.name = 'AssignmentNotFoundError';
        this.assignmentId = id;
    }
}

/**
 * Safely parses JWT payload without external library dependencies or exposing secrets.
 */
function parseJwtPayload(token: string): any {
    try {
        const parts = token.split('.');
        if (parts.length < 2) return null;
        const b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
        const jsonStr = typeof atob !== 'undefined'
            ? atob(b64)
            : Buffer.from(b64, 'base64').toString('utf8');
        return JSON.parse(jsonStr);
    } catch {
        return null;
    }
}

/**
 * Validates that an access token actually belongs to the specified user.
 * Guards against session-pollution where a teacher token is sent on student requests.
 */
function isTokenValidForUser(token: string | null, user: CurrentUser | null): boolean {
    if (!token || !user) return false;
    const payload = parseJwtPayload(token);
    if (!payload) return false;

    // Check expiration if exp claim exists
    if (payload.exp && typeof payload.exp === 'number') {
        const nowSec = Math.floor(Date.now() / 1000);
        if (payload.exp < nowSec) {
            return false;
        }
    }

    const tokenUserId = payload.sub || payload.id;
    const tokenEmail = (payload.email || '').toLowerCase().trim();
    const userEmail = (user.email || '').toLowerCase().trim();

    if (tokenUserId && tokenUserId === user.id) {
        return true;
    }
    if (tokenEmail && userEmail && tokenEmail === userEmail) {
        return true;
    }

    return false;
}

// Keep token synced synchronously for authHeaders only if it matches current user
supabase.auth.getSession().then(({ data: { session } }) => {
    if (session?.access_token) {
        if (!_currentUser || isTokenValidForUser(session.access_token, _currentUser)) {
            _accessToken = session.access_token;
        }
    }
});

supabase.auth.onAuthStateChange((event, session) => {
    // PITCH BYPASS GUARD: Never act on Supabase recovery events —
    // all password resets are handled by the frontend-only pitch cache.
    if (event === 'PASSWORD_RECOVERY') return;
    if (event === 'SIGNED_OUT' || !session) {
        _accessToken = null;
        return;
    }
    if (session?.access_token) {
        if (!_currentUser || isTokenValidForUser(session.access_token, _currentUser)) {
            _accessToken = session.access_token;
        }
    }
});

/**
 * Clears cached access token in memory and all auth keys in local storage.
 */
export function clearAuthToken(): void {
    _accessToken = null;
    if (typeof localStorage !== 'undefined') {
        const toRemove: string[] = [];
        for (let i = 0; i < localStorage.length; i++) {
            const k = localStorage.key(i);
            if (k && (
                k.startsWith('sb-') ||
                k.includes('auth-token') ||
                k.includes('token') ||
                k === 'elora_current_user' ||
                k === 'user' ||
                k === 'currentUser' ||
                k === 'role' ||
                k === 'elora_selected_role'
            )) {
                toRemove.push(k);
            }
        }
        toRemove.forEach(k => localStorage.removeItem(k));
    }
}

/**
 * Directly sets the in-memory access token slot.
 * Called by AuthContext after login so the JWT is immediately available to authHeaders().
 */
export function setAccessToken(token: string | null): void {
    if (token && _currentUser && !isTokenValidForUser(token, _currentUser)) {
        console.warn('[dataService] Refusing to set access token that does not match current user', {
            currentUserId: _currentUser.id,
        });
        return;
    }
    _accessToken = token;
    if (token && typeof localStorage !== 'undefined') {
        localStorage.setItem('token', token);
    }
}

/**
 * Called by AuthProvider whenever the user changes (login / logout / refresh).
 * Do NOT call this from elsewhere.
 */
export function setCurrentUser(user: CurrentUser | null): void {
    _currentUser = user;
    if (!user) {
        clearAuthToken();
    } else if (_accessToken && !isTokenValidForUser(_accessToken, user)) {
        console.warn('[dataService] Clearing stale access token belonging to previous user', {
            currentUserId: user.id,
        });
        _accessToken = null;
    }
}

export function getCurrentUser(): CurrentUser | null {
    return _currentUser;
}

/**
 * Returns fetch-ready headers for the current user.
 * Throws RedirectError if no user is stored (callers catch and redirect to /login).
 */
function authHeaders(): Record<string, string> {
    if (!_currentUser) {
        // Fallback to localStorage if currentUser is not set in memory yet (hydrates startup race)
        try {
            const rawUser = localStorage.getItem('elora_current_user') || localStorage.getItem('user') || localStorage.getItem('currentUser');
            if (rawUser) {
                _currentUser = JSON.parse(rawUser) as CurrentUser;
            }
        } catch (e) {
            console.warn('[dataService] Failed to hydrate user from localStorage:', e);
        }
    }

    if (!_currentUser) {
        throw new RedirectError('/login');
    }

    const isDemo = isDemoUserId(_currentUser.id) || 
                   _currentUser.id.startsWith('student_') || 
                   _currentUser.id.startsWith('teacher_') || 
                   _currentUser.id.startsWith('parent_');

    // Fallback: Check token in localStorage, strictly validating identity match
    if (!_accessToken && !isDemo) {
        const storedToken = localStorage.getItem('token') || localStorage.getItem('auth_token');
        if (storedToken && isTokenValidForUser(storedToken, _currentUser)) {
            _accessToken = storedToken;
        } else if (typeof localStorage !== 'undefined') {
            for (let i = 0; i < localStorage.length; i++) {
                const key = localStorage.key(i);
                if (key && (key.startsWith('sb-') || key.includes('auth-token'))) {
                    try {
                        const val = JSON.parse(localStorage.getItem(key) || '{}');
                        const candidate = val?.access_token || val?.currentSession?.access_token;
                        if (candidate && isTokenValidForUser(candidate, _currentUser)) {
                            _accessToken = candidate;
                            break;
                        }
                    } catch (e) {}
                }
            }
        }
    }

    // Verify currently cached token belongs to this user before attaching
    if (_accessToken && !isTokenValidForUser(_accessToken, _currentUser)) {
        console.warn('[dataService] Suppressing mismatched access token for current user', {
            currentUserId: _currentUser.id,
        });
        _accessToken = null;
    }

    const effectiveRole = _currentUser.role || 
        (_currentUser.id.startsWith('student_') ? 'student' : (_currentUser.id.startsWith('parent_') ? 'parent' : 'teacher'));

    const headers: Record<string, string> = {
        'x-user-id': _currentUser.id,
        'x-user-role': effectiveRole,
        'Content-Type': 'application/json',
    };
    if (_currentUser.email) {
        headers['x-user-email'] = _currentUser.email;
    }
    
    // Inject device context headers (timezone, device type, etc.)
    try {
        const deviceHeaders = buildDeviceContextHeaders();
        Object.assign(headers, deviceHeaders);
    } catch (error) {
        console.warn('[dataService] Failed to add device context headers:', error);
        // Continue without device context - not critical
    }
    
    if (_accessToken && !isDemo) {
        headers['Authorization'] = `Bearer ${_accessToken}`;
    }
    return headers;
}

export function getAuthHeaders(): Record<string, string> {
    return authHeaders();
}

/** Sentinel error that components can catch to redirect unauthenticated users. */
export class RedirectError extends Error {
    constructor(public readonly to: string) {
        super(`Not authenticated – redirect to ${to}`);
        this.name = 'RedirectError';
    }
}

export type EloraServiceErrorKind = 'offline' | 'timeout' | 'server' | 'unknown';

export interface EloraServiceError extends Error {
    kind: EloraServiceErrorKind;
    statusCode?: number;
    cause?: unknown;
}

class ServiceError extends Error implements EloraServiceError {
    kind: EloraServiceErrorKind;
    statusCode?: number;
    cause?: unknown;

    constructor(kind: EloraServiceErrorKind, message: string, options?: { statusCode?: number; cause?: unknown }) {
        super(message);
        this.name = 'EloraServiceError';
        this.kind = kind;
        this.statusCode = options?.statusCode;
        this.cause = options?.cause;
    }
}

const REQUEST_TIMEOUT_MS = 12000;

const isLikelyOffline = (): boolean => {
    if (typeof navigator === 'undefined') return false;
    return navigator.onLine === false;
};

const asErrorMessage = (value: unknown): string => {
    if (value instanceof Error) return value.message;
    if (typeof value === 'string') return value;
    return 'Unexpected service error';
};

export const toEloraServiceError = (error: unknown): EloraServiceError => {
    if (error instanceof RedirectError) {
        throw error;
    }

    if (error instanceof ServiceError) {
        return error;
    }

    if (error instanceof Error && error.name === 'AbortError') {
        return new ServiceError('timeout', 'The request took too long. Please try again.', { cause: error });
    }

    const message = asErrorMessage(error);
    if (isLikelyOffline() || /failed to fetch|networkerror|network request failed/i.test(message)) {
        return new ServiceError('offline', 'You appear to be offline.', { cause: error });
    }

    return new ServiceError('unknown', 'Something went wrong while contacting Elora.', { cause: error });
};

export const getFriendlyServiceErrorMessage = (error: EloraServiceError): string => {
    if (error.kind === 'offline') return 'You appear to be offline.';
    if (error.kind === 'server') return 'Elora is having trouble contacting the server. Please try again.';
    if (error.kind === 'timeout') return 'Elora is taking longer than expected. Please try again.';
    return 'Something went wrong. Please try again.';
};

const parseErrorPayloadMessage = async (response: Response): Promise<string | null> => {
    try {
        const payload = await response.clone().json();
        if (payload && typeof payload === 'object') {
            const errorValue = (payload as Record<string, unknown>).error;
            const messageValue = (payload as Record<string, unknown>).message;
            if (typeof errorValue === 'string' && errorValue.trim()) return errorValue;
            if (typeof messageValue === 'string' && messageValue.trim()) return messageValue;
        }
    } catch {
        // Non-JSON body or no body.
    }
    return null;
};

const requestJson = async <T>(url: string, init: RequestInit): Promise<T> => {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

    try {
        const response = await fetch(url, {
            ...init,
            signal: controller.signal,
        });

        if (!response.ok) {
            const fallback = response.status >= 500
                ? 'Elora is having trouble contacting the server. Please try again.'
                : 'Unable to process this request right now.';
            const message = (await parseErrorPayloadMessage(response)) ?? fallback;
            throw new ServiceError('server', message, { statusCode: response.status });
        }

        return response.json() as Promise<T>;
    } catch (error) {
        throw toEloraServiceError(error);
    } finally {
        clearTimeout(timeoutId);
    }
};

// ── Config ────────────────────────────────────────────────────────────────────

import { API_BASE, API_BASE_URL } from '../config/api';
export { API_BASE, API_BASE_URL };

// ── Shared interfaces ─────────────────────────────────────────────────────────

export interface UserInsight {
    id: string;
    userId: string;
    key: string;
    value: string;
    updatedAt: string;
}

export interface StudentAssignment {
    id: string;
    attemptId: string;
    assignmentId?: string;
    classroomId: string;
    teacherId?: string;
    title: string;
    description?: string;
    dueDate: string;
    isPublished?: boolean;
    createdAt?: string;
    status?: string;
    statusLabel?: string;
    count?: string;
    className: string;
    gamePackId?: string;
    score?: number;
    maxScore?: number;
    missionType?: string;
    difficulty?: string;
    rewardXp?: number;
    rewardBadge?: string;
    rewardLabel?: string;
    assignmentMode?: AssignmentMode;
    artifactHtml?: string | null;
}

export interface TeacherStat {
    label: string;
    value: string;
    trendValue?: string;
    status: string;
}

export interface TeacherClass {
    id: string;
    name: string;
    subject: string;
    level?: string;
    studentsCount: number;
    nextTopic: string;
    time: string;
    status: string;
    description?: string;
    statusMsg: string;
    joinCode?: string;
    accessCode?: string;
    activeAssignments: number;
    averageScore: number | null;
    themeColor?: string;
    bannerStyle?: string;
    playfulBackground?: boolean;
    progress?: number;
}

export interface ParentChild {
    id: string;
    name: string;
    score?: number;
    streak?: number;
    grade?: string;
    classes?: Array<{
        id: string;
        name: string;
        subject?: string;
    }>;
}

export type ParentInsightType = 'weak_topic' | 'low_scores' | 'overdue_assignment';

export interface ParentInsight {
    id: string;
    type: ParentInsightType;
    topicTag?: string;
    detail: string;
    studentName?: string;
    assignmentTitle?: string;
    assignmentId?: string;
}

export interface ParentChildSummary {
    child: ParentChild;
    stats: { label: string; value: string; iconName: string; trend?: 'up' | 'down' | 'neutral' }[];
    upcoming: {
        id: string;
        title: string;
        subject: string;
        dueDate: string;
        status: string;
        missionType?: string;
        difficulty?: string;
        rewardXp?: number;
        rewardBadge?: string;
        rewardLabel?: string;
    }[];
    recentActivity: {
        id: string;
        title: string;
        subject: string;
        tag: string;
        type: string;
        score?: string;
        date: string;
        status: string;
        missionType?: string;
        difficulty?: string;
        rewardXp?: number;
        rewardBadge?: string;
        rewardLabel?: string;
    }[];
    weakTopics: string[];
    subjectScores: { name: string; score: number }[];
}

export interface GameQuestion {
    id: string;
    prompt: string;
    options: string[];
    correctIndex: number;
    correctOptionIndex?: number;
    correctAnswer?: string;
    difficulty: 'easy' | 'medium' | 'hard';
    topic: string;
    explanation?: string;
    hint?: string;
    reasoning?: string;
}

export interface GamePack {
    id: string;
    title: string;
    topic: string;
    level: string;
    description?: string;
    rewardXp?: number;
    questions: GameQuestion[];
    assignmentMode?: AssignmentMode;
    artifactHtml?: string | null;
    objectives?: any[];
    tasks?: any[];
}

export interface ParentNudge {
    id: string;
    parentId: string;
    studentId: string;
    message: string;
    read: boolean;
    createdAt: string;
    senderName?: string;
}

export interface QuestionResult {
    questionId: number;
    isCorrect: boolean;
    timeSpentSeconds: number;
    studentAnswer: string;
    topicTag: string;
    explanation: string;
}

export interface GameSession {
    id: string;
    studentId: string;
    packId: string;
    score: number;
    totalQuestions: number;
    accuracy: number;
    playedAt: string;
    startTime?: string;
    endTime?: string;
    status?: 'completed' | 'abandoned';
    results?: QuestionResult[];
}

export type CopilotConversationRole = 'user' | 'assistant' | 'system';

export interface StudentCopilotConversation {
    id: string;
    studentId: string;
    classId?: string | null;
    subject?: string | null;
    weekKey?: string | null;
    title?: string | null;
    threadType: 'weekly_subject' | 'checkpoint' | 'free_study';
    isPinned?: boolean;
    summary?: string | null;
    createdAt: string;
    updatedAt: string;
    lastMessageAt?: string | null;
}

export interface StudentCopilotConversationMessage {
    id: string;
    conversationId: string;
    role: CopilotConversationRole;
    content: string;
    intent?: string | null;
    source?: string | null;
    metadata?: Record<string, unknown> | null;
    createdAt: string;
}

// ── Student API ───────────────────────────────────────────────────────────────

export interface StudentClass {
    id: string;
    name: string;
    subject: string;
    teacherName: string;
    joinCode: string;
    enrolledAt: string;
    themeColor?: string;
    bannerStyle?: string;
    playfulBackground?: boolean;
}

export interface StudentDashboardData {
    id?: string;
    name?: string;
    rank?: string;
    assignments: StudentAssignment[];
    recentPerformance: {
        scores: { score: number; date: string }[];
        weakTopics: string[];
    };
}

export interface StudentStreak {
    streakWeeks: number;
    weeklyScores: { weekLabel: string; avgAccuracy: number }[];
    scoreThisWeek: number | null;
    scorePriorWeek: number | null;
    trend: 'up' | 'down' | 'flat';
}

export type ClassroomWorkStatus = 'upcoming' | 'due_soon' | 'overdue' | 'completed';

export interface ClassroomAssignmentMock {
    id: string;
    classId: string;
    className: string;
    title: string;
    topic: string;
    dueDate: string;
    status: ClassroomWorkStatus;
    statusLabel: string;
    submittedCount: number;
    totalCount: number;
    averageScore: number | null;
    needsAttention: boolean;
    studentStatus: ClassroomWorkStatus;
    studentScore?: number;
}

export interface ClassroomPracticeMock {
    id: string;
    classId: string;
    className: string;
    title: string;
    topic: string;
    sourceType: 'generated' | 'curated';
    questionCount: number;
    status: ClassroomWorkStatus;
    statusLabel: string;
    submittedCount: number;
    totalCount: number;
    averageScore: number | null;
    needsAttention: boolean;
    studentStatus: ClassroomWorkStatus;
    studentScore?: number;
}

export interface ClassroomStreamItemMock {
    id: string;
    classId: string;
    type: 'announcement' | 'assignment_due' | 'graded_return' | 'practice_recommendation';
    title: string;
    message: string;
    timestamp: string;
    severity: 'normal' | 'needs_attention' | 'urgent';
    linkedEntityId?: string;
}

export interface ClassroomPersonMock {
    id: string;
    classId: string;
    name: string;
    role: 'teacher' | 'student';
    participationLevel: 'low' | 'medium' | 'high';
    riskFlag: boolean;
    lastActiveAt: string;
}

export interface ClassroomMockBundle {
    streamItems: ClassroomStreamItemMock[];
    assignments: ClassroomAssignmentMock[];
    practices: ClassroomPracticeMock[];
    people: ClassroomPersonMock[];
}

export interface TeacherReviewWorkItem {
    id: string;
    type: 'assignment' | 'practice';
    title: string;
    classId: string;
    className: string;
    topic: string;
    dueDate: string;
    status: ClassroomWorkStatus;
    statusLabel: string;
    submittedCount: number;
    totalCount: number;
    averageScore: number | null;
    needsAttention: boolean;
}

export const getStudentAssignments = async (): Promise<StudentDashboardData> => {
    try {
        const data = await requestJson<StudentDashboardData>(`${API_BASE}/assignments/student`, {
            headers: authHeaders(),
        });
        if (data?.assignments && Array.isArray(data.assignments)) {
            try { localStorage.setItem('elora_assignments', JSON.stringify(data.assignments)); } catch {}
        }
        return data;
    } catch (err) {
        if (err instanceof RedirectError) throw err;
        console.warn('[dataService] Soft error in getStudentAssignments:', err);
        return { assignments: [], recentPerformance: { scores: [], weakTopics: [] } };
    }
};

// BACKEND PRECEDENCE RULE:
//   Backend database state is strictly authoritative. On successful fetch,
//   assignments are retrieved directly from the backend. Local storage
//   must never act as an authoritative fallback for assignments.

export const getStudentClasses = async (): Promise<StudentClass[]> => {
    try {
        const response = await fetch(`${API_BASE}/student/classes`, {
            headers: authHeaders(),
        });
        if (!response.ok) throw new Error('Failed to fetch student classes');
        const data = await response.json();
        return Array.isArray(data) ? data : [];
    } catch (err) {
        if (err instanceof RedirectError) throw err;
        console.warn('[dataService] Soft error in getStudentClasses:', err);
        return [];
    }
};

export const getStudentClassesV2 = async (): Promise<StudentClass[]> => {
    try {
        const data = await requestJson<StudentClass[]>(`${API_BASE}/student/classes`, {
            headers: authHeaders(),
        });
        return Array.isArray(data) ? data : [];
    } catch (err) {
        if (err instanceof RedirectError) throw err;
        console.warn('[dataService] Soft error in getStudentClassesV2:', err);
        return [];
    }
};

export const joinStudentClass = async (accessCode: string): Promise<any> => {
    const response = await fetch(`${API_BASE}/classes/join`, {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({ accessCode }),
    });
    if (!response.ok) {
        // Forward the server's actual error message so the user sees something useful.
        let serverMessage = 'Failed to join class. Please check the code and try again.';
        try {
            const payload = await response.json();
            if (payload?.message) serverMessage = payload.message;
            else if (payload?.error) serverMessage = payload.error;
        } catch { /* non-JSON body */ }
        throw new Error(serverMessage);
    }
    return response.json();
};

export const submitAssignmentAttempt = async (attemptId: string, payload: {
    gameSessionId?: string;
    score?: number;
    results?: any[];
}): Promise<any> => {
    const response = await fetch(`${API_BASE}/assignments/attempt/${encodeURIComponent(attemptId)}/submit`, {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify(payload),
    });
    if (!response.ok) throw new Error('Failed to submit assignment attempt');
    return response.json();
};

export const submitAssignment = async (assignmentId: string, payload: any[] | { answers?: any[]; results?: any[]; score?: number }): Promise<any> => {
    const body = Array.isArray(payload) ? { answers: payload } : payload;
    const response = await fetch(`${API_BASE}/assignments/${encodeURIComponent(assignmentId)}/submit`, {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify(body),
    });
    if (!response.ok) throw new Error('Failed to submit assignment');
    return response.json();
};


export const getStudentGameSessions = async (): Promise<GameSession[]> => {
    try {
        const data = await requestJson<GameSession[]>(`${API_BASE}/student/game-sessions`, {
            headers: authHeaders(),
        });
        return Array.isArray(data) ? data : [];
    } catch (err) {
        if (err instanceof RedirectError) throw err;
        console.warn('[dataService] Soft error in getStudentGameSessions:', err);
        return [];
    }
};

export const createStudentGameSession = async (payload: {
    packId: string;
    score: number;
    totalQuestions: number;
    accuracy: number;
    startTime?: string;
    endTime?: string;
    status?: 'completed' | 'abandoned';
    results?: QuestionResult[];
}): Promise<GameSession> => {
    const response = await fetch(`${API_BASE}/student/game-sessions`, {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify(payload),
    });
    if (!response.ok) throw new Error('Failed to save game session');
    return response.json();
};

export const getStudentStreak = async (): Promise<StudentStreak> => {
    try {
        return await requestJson<StudentStreak>(`${API_BASE}/student/me/streak`, {
            headers: authHeaders(),
        });
    } catch (err) {
        if (err instanceof RedirectError) throw err;
        console.warn('[dataService] Soft error in getStudentStreak:', err);
        return { streakWeeks: 0, weeklyScores: [], scoreThisWeek: null, scorePriorWeek: null, trend: 'flat' };
    }
};

export const getStudentNudges = async (): Promise<ParentNudge[]> => {
    try {
        const response = await fetch(`${API_BASE}/student/nudges`, {
            headers: authHeaders(),
        });
        if (!response.ok) throw new Error('Failed to fetch nudges');
        const data = await response.json();
        return Array.isArray(data) ? data : [];
    } catch (err) {
        if (err instanceof RedirectError) throw err;
        console.warn('[dataService] Soft error in getStudentNudges:', err);
        return [];
    }
};

export const markNudgeAsRead = async (nudgeId: string): Promise<ParentNudge> => {
    const response = await fetch(`${API_BASE}/student/nudges/${nudgeId}/read`, {
        method: 'POST',
        headers: authHeaders(),
    });
    if (!response.ok) throw new Error('Failed to mark nudge as read');
    return response.json();
};

export const listStudentConversations = async (params?: {
    subject?: string;
    classId?: string;
    weekKey?: string;
}): Promise<StudentCopilotConversation[]> => {
    const query = new URLSearchParams();
    if (params?.subject) query.set('subject', params.subject);
    if (params?.classId) query.set('classId', params.classId);
    if (params?.weekKey) query.set('weekKey', params.weekKey);

    const suffix = query.toString() ? `?${query.toString()}` : '';
    const response = await fetch(`${API_BASE}/student/copilot/conversations${suffix}`, {
        headers: authHeaders(),
    });
    if (!response.ok) throw new Error('Failed to list student conversations');
    return response.json();
};

export const createStudentConversation = async (body: {
    subject?: string;
    classId?: string;
    weekKey?: string;
    title?: string;
    threadType?: 'weekly_subject' | 'checkpoint' | 'free_study';
}): Promise<StudentCopilotConversation> => {
    const response = await fetch(`${API_BASE}/student/copilot/conversations`, {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify(body),
    });
    if (!response.ok) throw new Error('Failed to create student conversation');
    return response.json();
};

export const getStudentConversationMessages = async (
    conversationId: string
): Promise<StudentCopilotConversationMessage[]> => {
    const response = await fetch(`${API_BASE}/student/copilot/conversations/${conversationId}/messages`, {
        headers: authHeaders(),
    });
    if (!response.ok) throw new Error('Failed to fetch student conversation messages');
    return response.json();
};

export const appendStudentConversationMessage = async (
    conversationId: string,
    body: {
        role: CopilotConversationRole;
        content: string;
        intent?: string;
        source?: string;
        metadata?: Record<string, unknown>;
    }
): Promise<StudentCopilotConversationMessage> => {
    const response = await fetch(`${API_BASE}/student/copilot/conversations/${conversationId}/messages`, {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify(body),
    });
    if (!response.ok) throw new Error('Failed to append student conversation message');
    return response.json();
};

export const updateStudentConversationTitle = async (
    conversationId: string,
    title: string
): Promise<StudentCopilotConversation> => {
    const response = await fetch(`${API_BASE}/student/copilot/conversations/${conversationId}`, {
        method: 'PATCH',
        headers: authHeaders(),
        body: JSON.stringify({ title }),
    });
    if (!response.ok) throw new Error('Failed to update student conversation title');
    return response.json();
};

export const updateStudentConversationPin = async (
    conversationId: string,
    isPinned: boolean
): Promise<StudentCopilotConversation> => {
    const response = await fetch(`${API_BASE}/student/copilot/conversations/${conversationId}`, {
        method: 'PATCH',
        headers: authHeaders(),
        body: JSON.stringify({ isPinned }),
    });
    if (!response.ok) throw new Error('Failed to update student conversation pin');
    return response.json();
};

export const deleteStudentConversation = async (
    conversationId: string
): Promise<void> => {
    const response = await fetch(`${API_BASE}/student/copilot/conversations/${conversationId}`, {
        method: 'DELETE',
        headers: authHeaders(),
    });
    if (!response.ok && response.status !== 204) throw new Error('Failed to delete student conversation');
};

export const summarizeStudentConversation = async (conversationId: string): Promise<{ ok: boolean; summary?: string }> => {
    const response = await fetch(`${API_BASE}/student/copilot/conversations/${conversationId}/summarize`, {
        method: 'POST',
        headers: authHeaders(),
    });
    if (!response.ok) throw new Error('Failed to summarize conversation');
    return response.json();
};

export const getUserInsights = async (): Promise<UserInsight[]> => {
    return requestJson<{ ok: boolean; data: UserInsight[] }>(`${API_BASE}/user/insights`, {
        headers: authHeaders(),
    }).then(res => res.data || []);
};

export interface RemediationBundle {
    id: string;
    student_id: string;
    teacher_id: string;
    insight_key: string;
    concept_target: string;
    scaffolding_prompt: string;
    problem_set: any;
    status: 'pending' | 'dispatched' | 'resolved';
    created_at: string;
}

export const fetchRemediationBundles = async (): Promise<RemediationBundle[]> => {
    return requestJson<RemediationBundle[]>(`${API_BASE}/remediation`, {
        headers: authHeaders(),
    });
};

export const dispatchRemediation = async (bundleId: string): Promise<{ success: boolean, bundle: RemediationBundle }> => {
    return requestJson<{ success: boolean, bundle: RemediationBundle }>(`${API_BASE}/remediation/dispatch`, {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({ bundleId }),
    });
};

export const resolveRemediation = async (bundleId: string): Promise<{ success: boolean, bundle: RemediationBundle }> => {
    return requestJson<{ success: boolean, bundle: RemediationBundle }>(`${API_BASE}/remediation/resolve`, {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({ bundleId }),
    });
};

// ── Teacher API ───────────────────────────────────────────────────────────────

export const getTeacherStats = async (): Promise<TeacherStat[]> => {
    return requestJson<TeacherStat[]>(`${API_BASE}/teacher/stats`, {
        headers: authHeaders(),
    });
};

export const getMyClasses = async (): Promise<TeacherClass[]> => {
    return requestJson<TeacherClass[]>(`${API_BASE}/teacher/classes`, {
        headers: authHeaders(),
    });
};

export const getTeacherClasses = async (): Promise<TeacherClass[]> => {
    return requestJson<TeacherClass[]>(`${API_BASE}/teacher/classes`, {
        headers: authHeaders(),
    });
};

export const createTeacherClass = async (
    name: string,
    subject: string,
    scheduleTime?: string
): Promise<TeacherClass> => {
    let response: Response;
    try {
        response = await fetch(`${API_BASE}/classes`, {
            method: 'POST',
            headers: authHeaders(),
            body: JSON.stringify({ name, subject, scheduleTime }),
        });
    } catch (networkErr: any) {
        console.error('[createTeacherClass] Network error contacting API:', networkErr);
        const errMsg = networkErr?.message && networkErr.message !== 'Failed to fetch'
            ? networkErr.message
            : 'Unable to reach classroom server. Please check your network connection.';
        throw new Error(errMsg);
    }
    if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.error || data.message || `Server returned status ${response.status}`);
    }
    return response.json();
};

export interface TeacherAssignmentObjectivePayload {
    id: string;
    text: string;
    bloomLevel?: string;
    category?: string;
    order: number;
}

export interface TeacherAssignmentTaskPayload {
    id: string;
    title: string;
    description: string;
    type?: string;
    estimatedMinutes?: number;
    order: number;
}

export interface TeacherAssignmentTaskObjectivePayload {
    taskId: string;
    objectiveId: string;
}

export interface TeacherAssignmentAttachmentPayload {
    id: string;
    filename: string;
    mimeType: string;
    sizeBytes: number;
}

export interface CreateTeacherAssignmentPayload {
    classId: string;
    gamePackId?: string;
    title: string;
    dueDate: string;
    description?: string;
    publish?: boolean;
    status?: 'draft' | 'published';
    subject?: string;
    level?: string;
    estimatedDurationMinutes?: number;
    sourceMaterial?: string;
    objectives?: TeacherAssignmentObjectivePayload[];
    tasks?: TeacherAssignmentTaskPayload[];
    taskObjectives?: TeacherAssignmentTaskObjectivePayload[];
    attachments?: TeacherAssignmentAttachmentPayload[];
    missionType?: string;
    difficulty?: string;
    reward?: {
        xp: number;
        badge?: string;
        label: string;
    };
    standardIds?: string[];
    // ─ Phase 7.1: canonical mode discriminant ───────────────────────────
    // Optional so existing callers without assignmentMode keep compiling.
    // createTeacherAssignment() defaults to 'standard' when absent.
    assignmentMode?: AssignmentMode;
    // Artifact HTML for hybrid / gamified assignments
    artifactHtml?: string | null;
}

export interface SuggestAssignmentObjectivesRequest {
    topic: string;
    subject?: string | null;
    level?: string | null;
    classId?: string | null;
}

export interface SuggestAssignmentObjectivesResponse {
    objectives: Array<{
        text: string;
    }>;
}

export const createTeacherAssignment = async (payload: CreateTeacherAssignmentPayload): Promise<any> => {
    const selectedClassId = (payload as any).class_id || payload.classId || (payload as any).targetClassId || (payload as any).classroomId || null;
    const computedStatus = payload.status || (payload.publish === true ? 'published' : 'draft');
    const enrichedPayload = {
        ...payload,
        class_id: selectedClassId,
        classId: selectedClassId,
        status: computedStatus,
        publish: payload.publish ?? (computedStatus === 'published'),
        // Ensure assignmentMode is always set in the backend record (Phase 7.1)
        assignmentMode: payload.assignmentMode ?? 'standard',
    };
    const response = await fetch(`${API_BASE}/assignments`, {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify(enrichedPayload),
    });
    if (!response.ok) throw new Error('Failed to create assignment');
    return response.json();
};

export const suggestAssignmentObjectives = async (
    payload: SuggestAssignmentObjectivesRequest,
): Promise<SuggestAssignmentObjectivesResponse> => {
    return requestJson<SuggestAssignmentObjectivesResponse>(`${API_BASE}/elora/assignments/suggest-objectives`, {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify(payload),
    });
};

export interface SuggestAssignmentTasksRequest {
    topic: string;
    subject?: string | null;
    level?: string | null;
    objectives?: string[];
    classId?: string | null;
}

export interface SuggestAssignmentTasksResponse {
    tasks: Array<{
        title: string;
        type: 'warmup' | 'main' | 'reflection';
        minutes?: number;
        instructions: string;
    }>;
}

export const suggestAssignmentTasks = async (
    payload: SuggestAssignmentTasksRequest,
): Promise<SuggestAssignmentTasksResponse> => {
    return requestJson<SuggestAssignmentTasksResponse>(`${API_BASE}/elora/assignments/suggest-tasks`, {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify(payload),
    });
};

export interface AssignmentReviewFeedbackRequest {
    topic: string;
    subject?: string | null;
    level?: string | null;
    objectives: string[];
    tasks: Array<{
        title: string;
        type?: string | null;
        minutes?: number | null;
        instructions?: string | null;
    }>;
}

export interface AssignmentReviewFeedbackResponse {
    feedback: string[];
}

export const getAssignmentReviewFeedback = async (
    payload: AssignmentReviewFeedbackRequest,
): Promise<AssignmentReviewFeedbackResponse> => {
    return requestJson<AssignmentReviewFeedbackResponse>(`${API_BASE}/elora/assignments/review-feedback`, {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify(payload),
    });
};

export const uploadAssignmentAttachment = async (
    assignmentId: string,
    attachmentId: string,
    file: File,
): Promise<{ attachmentId: string; storagePath: string }> => {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('attachmentId', attachmentId);

    const headers = authHeaders();
    delete headers['Content-Type'];

    const response = await fetch(`${API_BASE}/assignments/${encodeURIComponent(assignmentId)}/attachments`, {
        method: 'POST',
        headers,
        body: formData,
    });

    if (!response.ok) {
        throw new Error('Failed to upload assignment attachment');
    }

    return response.json();
};

export interface TeacherAssignmentResults {
    assignment: {
        id: string;
        title: string;
        className: string;
        dueDate: string;
    };
    students: {
        studentId: string;
        studentName: string;
        status: 'not_started' | 'in_progress' | 'submitted' | 'overdue';
        updatedAt: string;
        score: number | null;
    }[];
    weakTopics: string[];
}

export const getTeacherAssignmentResults = async (assignmentId: string): Promise<TeacherAssignmentResults> => {
    return requestJson<TeacherAssignmentResults>(`${API_BASE}/assignments/${assignmentId}/results`, {
        headers: authHeaders(),
    });
};

// ── Teacher Insights ──────────────────────────────────────────────────────────

export type InsightType = 'weak_topic' | 'low_scores' | 'overdue_assignment' | 'needs_attention';

export interface TeacherInsight {
    id: string;
    type: InsightType;
    studentId?: string;
    studentName?: string;
    className: string;
    assignmentId?: string;
    assignmentTitle?: string;
    topicTag?: string;
    detail: string;
}

export const getTeacherInsights = async (): Promise<TeacherInsight[]> => {
    const data = await requestJson<any>(`${API_BASE}/teacher/insights/needs-attention`, {
        headers: authHeaders(),
    });

    // Transform new backend structure back into a single flat array for the UI
    const combined: TeacherInsight[] = [...(data.needsAttention || [])];

    if (data.weakTopics) {
        data.weakTopics.forEach((wt: any) => {
            combined.push({
                id: `wt-${wt.topic}`,
                type: 'weak_topic',
                topicTag: wt.topic,
                className: 'Overview',
                detail: `Average success rate of ${wt.successRate}% across ${wt.total} attempts.`
            });
        });
    }

    return combined;
};

export const getSubmissionDetail = async (assignmentId: string, studentId: string) => {
    const response = await fetch(`${API_BASE}/submissions/assignment/${assignmentId}/student/${studentId}`, {
        headers: authHeaders(),
    });
    if (!response.ok) {
        throw new Error('Failed to fetch submission detail');
    }
    return response.json();
};

// ── User Notes API ─────────────────────────────────────────────────────────────

export interface UserNote {
    id: string;
    userId: string;
    title: string;
    content: string;
    role?: string;
    createdAt?: number;
    updatedAt: number;
}

export const fetchUserNotes = async (): Promise<UserNote[]> => {
    return requestJson<UserNote[]>(`${API_BASE}/notes`, {
        headers: authHeaders(),
    });
};

export const saveUserNote = async (note: Partial<UserNote> & { id?: string }): Promise<UserNote> => {
    return requestJson<UserNote>(`${API_BASE}/notes`, {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify(note),
    });
};

export const deleteUserNote = async (id: string): Promise<{ success: boolean; id: string }> => {
    return requestJson<{ success: boolean; id: string }>(`${API_BASE}/notes/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: authHeaders(),
    });
};

// ── Notifications API ────────────────────────────────────────────────────────

export type NotificationEventType =
    | 'submission'
    | 'needs_attention'
    | 'general'
    | 'alert'
    | 'message';

export interface Notification {
    id: string;
    userId: string;
    role: 'teacher' | 'student' | 'parent';
    type: NotificationEventType;
    title: string | null;
    message: string;
    context?: {
        classId?: string;
        assignmentId?: string;
        studentId?: string;
        statusFilter?: string;
    };
    isRead: boolean;
    createdAt: string; // ISO-8601
}

export const getNotifications = async (
    userId: string,
    role: 'teacher' | 'student' | 'parent'
): Promise<Notification[]> => {
    const response = await fetch(
        `${API_BASE}/notifications?userId=${encodeURIComponent(userId)}&role=${encodeURIComponent(role)}`,
        { headers: authHeaders() }
    );
    if (!response.ok) throw new Error('Failed to fetch notifications');
    return response.json();
};

export const markNotificationRead = async (notificationId: string): Promise<Notification> => {
    const response = await fetch(`${API_BASE}/notifications/${notificationId}/read`, {
        method: 'PATCH',
        headers: authHeaders(),
    });
    if (!response.ok) throw new Error('Failed to mark notification as read');
    return response.json();
};

export const markAllNotificationsRead = async (
    userId: string,
    role: 'teacher' | 'student' | 'parent'
): Promise<{ updated: number }> => {
    const response = await fetch(`${API_BASE}/notifications/mark-all-read`, {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({ userId, role }),
    });
    if (!response.ok) throw new Error('Failed to mark all notifications as read');
    return response.json();
};

// ── Parent API ────────────────────────────────────────────────────────────────

export const getParentChildren = async (): Promise<ParentChild[]> => {
    return requestJson<ParentChild[]>(`${API_BASE}/parent/children`, {
        headers: authHeaders(),
    });
};

export const getChildClasses = async (childId: string): Promise<StudentClass[]> => {
    const response = await fetch(`${API_BASE}/parent/children/${childId}/classes`, {
        headers: authHeaders(),
    });
    if (!response.ok) throw new Error('Failed to fetch child classes');
    return response.json();
};

export const getParentChildSummary = async (
    childId: string
): Promise<ParentChildSummary> => {
    return requestJson<ParentChildSummary>(
        `${API_BASE}/parent/children/${childId}/summary`,
        { headers: authHeaders() }
    );
};

export const sendParentNudge = async (
    studentId: string,
    message: string
): Promise<ParentNudge> => {
    const response = await fetch(`${API_BASE}/parent/nudges`, {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({ studentId, message }),
    });
    if (!response.ok) throw new Error('Failed to send nudge');
    return response.json();
};

export const sendTeacherNudge = async (
    studentId: string,
    message: string
): Promise<any> => {
    const response = await fetch(`${API_BASE}/teacher/nudges`, {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({ studentId, message }),
    });
    if (!response.ok) throw new Error('Failed to send nudge');
    return response.json();
};

export interface TeacherCopilotConversation {
    id: string;
    teacherId: string;
    classId?: string | null;
    studentId?: string | null;
    title?: string | null;
    isPinned?: boolean;
    createdAt: string;
    updatedAt: string;
    lastMessageAt?: string | null;
}

export interface TeacherCopilotConversationMessage {
    id: string;
    conversationId: string;
    role: CopilotConversationRole;
    content: string;
    intent?: string | null;
    source?: string | null;
    metadata?: Record<string, unknown> | null;
    createdAt: string;
}

export const listTeacherConversations = async (params?: {
    classId?: string;
    studentId?: string;
}): Promise<TeacherCopilotConversation[]> => {
    const query = new URLSearchParams();
    if (params?.classId) query.set('classId', params.classId);
    if (params?.studentId) query.set('studentId', params.studentId);

    const suffix = query.toString() ? `?${query.toString()}` : '';
    const response = await fetch(`${API_BASE}/teacher/copilot/conversations${suffix}`, {
        headers: authHeaders(),
    });
    if (!response.ok) throw new Error('Failed to list teacher conversations');
    return response.json();
};

export const createTeacherConversation = async (body: {
    classId?: string;
    studentId?: string;
    title?: string;
}): Promise<TeacherCopilotConversation> => {
    const response = await fetch(`${API_BASE}/teacher/copilot/conversations`, {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify(body),
    });
    if (!response.ok) throw new Error('Failed to create teacher conversation');
    return response.json();
};

export const getTeacherConversationMessages = async (
    conversationId: string
): Promise<TeacherCopilotConversationMessage[]> => {
    const response = await fetch(`${API_BASE}/teacher/copilot/conversations/${conversationId}/messages`, {
        headers: authHeaders(),
    });
    if (!response.ok) throw new Error('Failed to fetch teacher conversation messages');
    return response.json();
};

export const appendTeacherConversationMessage = async (
    conversationId: string,
    body: {
        role: CopilotConversationRole;
        content: string;
        intent?: string;
        source?: string;
        metadata?: Record<string, unknown>;
    }
): Promise<TeacherCopilotConversationMessage> => {
    const response = await fetch(`${API_BASE}/teacher/copilot/conversations/${conversationId}/messages`, {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify(body),
    });
    if (!response.ok) throw new Error('Failed to append teacher conversation message');
    return response.json();
};

export const updateTeacherConversationTitle = async (
    conversationId: string,
    title: string
): Promise<TeacherCopilotConversation> => {
    const response = await fetch(`${API_BASE}/teacher/copilot/conversations/${conversationId}`, {
        method: 'PATCH',
        headers: authHeaders(),
        body: JSON.stringify({ title }),
    });
    if (!response.ok) throw new Error('Failed to update teacher conversation title');
    return response.json();
};

export const getParentConversationMessages = async (
    conversationId: string
): Promise<TeacherCopilotConversationMessage[]> => {
    const response = await fetch(`${API_BASE}/parent/copilot/conversations/${conversationId}/messages`, {
        headers: authHeaders(),
    });
    if (!response.ok) throw new Error('Failed to fetch parent conversation messages');
    return response.json();
};

export const appendParentConversationMessage = async (
    conversationId: string,
    body: {
        role: CopilotConversationRole;
        content: string;
        intent?: string;
        source?: string;
        metadata?: Record<string, unknown>;
    }
): Promise<TeacherCopilotConversationMessage> => {
    const response = await fetch(`${API_BASE}/parent/copilot/conversations/${conversationId}/messages`, {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify(body),
    });
    if (!response.ok) throw new Error('Failed to append parent conversation message');
    return response.json();
};

export const updateTeacherConversationPin = async (
    conversationId: string,
    isPinned: boolean
): Promise<TeacherCopilotConversation> => {
    const response = await fetch(`${API_BASE}/teacher/copilot/conversations/${conversationId}`, {
        method: 'PATCH',
        headers: authHeaders(),
        body: JSON.stringify({ isPinned }),
    });
    if (!response.ok) throw new Error('Failed to update teacher conversation pin');
    return response.json();
};

export const deleteTeacherConversation = async (
    conversationId: string
): Promise<void> => {
    const response = await fetch(`${API_BASE}/teacher/copilot/conversations/${conversationId}`, {
        method: 'DELETE',
        headers: authHeaders(),
    });
    if (!response.ok && response.status !== 204) throw new Error('Failed to delete teacher conversation');
};

// ── AI Generator API & Game Packs ───────────────────────────────────────────────

const fallbackGamePacks: Record<string, GamePack> = {
    'demo-game-1': {
        id: 'demo-game-1',
        title: 'Fractions Quest',
        topic: 'Fractions',
        level: 'Primary 5',
        questions: [
            { id: 'q1', prompt: 'What is 1/2 + 1/4?', options: ['1/8', '3/4', '1/6', '2/4'], correctIndex: 1, difficulty: 'medium', topic: 'Fractions' },
            { id: 'q2', prompt: 'Which fraction is equivalent to 2/3?', options: ['4/6', '1/3', '3/2', '4/9'], correctIndex: 0, difficulty: 'easy', topic: 'Fractions' },
            { id: 'q3', prompt: 'Subtract: 5/8 - 1/8 = ?', options: ['3/8', '2/8', '4/8', '6/8'], correctIndex: 2, difficulty: 'medium', topic: 'Fractions' }
        ]
    },
    'practice-general': {
        id: 'practice-general',
        title: 'General Math Practice',
        topic: 'General Math',
        level: 'Primary 5',
        questions: [
            { id: 'pq1', prompt: '10 x 5 = ?', options: ['15', '50', '500', '105'], correctIndex: 1, difficulty: 'easy', topic: 'Multiplication' },
            { id: 'pq2', prompt: 'What is the square root of 64?', options: ['6', '8', '12', '16'], correctIndex: 1, difficulty: 'medium', topic: 'Roots' },
            { id: 'pq3', prompt: '100 / 4 = ?', options: ['20', '25', '30', '40'], correctIndex: 1, difficulty: 'easy', topic: 'Division' }
        ]
    },
    'algebra-basics': {
        id: 'algebra-basics',
        title: 'Algebra Basics',
        topic: 'Algebra',
        level: 'Sec 3',
        questions: [
            { id: 'aq1', prompt: 'Factorise: x^2 + 5x + 6', options: ['(x+2)(x+3)', '(x-2)(x-3)', '(x+1)(x+6)', 'x(x+5)'], correctIndex: 0, difficulty: 'medium', topic: 'Algebra – Factorisation' },
            { id: 'aq2', prompt: 'Factorise completely: 4x^2 - 16', options: ['4(x-2)(x+2)', '(2x-4)(2x+4)', '4(x-4)(x+4)', '2(x^2-8)'], correctIndex: 0, difficulty: 'hard', topic: 'Algebra – Factorisation' },
            { id: 'aq3', prompt: 'Solve for x: x^2 - 4x = 0', options: ['x=0, x=4', 'x=2, x=-2', 'x=4', 'x=0'], correctIndex: 0, difficulty: 'medium', topic: 'Quadratic Equations' },
            { id: 'aq4', prompt: 'Solve for x: x^2 = 25', options: ['x=5', 'x=-5', 'x=5, x=-5', 'x=25'], correctIndex: 2, difficulty: 'easy', topic: 'Quadratic Equations' },
            { id: 'aq5', prompt: 'Solve: 2x > 6', options: ['x < 3', 'x > 3', 'x = 3', 'x > -3'], correctIndex: 1, difficulty: 'medium', topic: 'Linear Inequalities' },
        ]
    },
    'demo-game-2': {
        id: 'demo-game-2',
        title: 'Kinematics Lab',
        topic: 'Physics',
        level: 'Sec 4',
        questions: [
            { id: 'k1', prompt: 'A car accelerates from rest at 2 m/s² for 5s. What is its final velocity?', options: ['5 m/s', '10 m/s', '2.5 m/s', '20 m/s'], correctIndex: 1, difficulty: 'medium', topic: 'Kinematics' },
            { id: 'k2', prompt: 'What is the SI unit of acceleration?', options: ['m/s', 'm/s²', 'N', 'J'], correctIndex: 1, difficulty: 'easy', topic: 'Kinematics' },
            { id: 'k3', prompt: 'Distance travelled is the area under which graph?', options: ['Displacement-Time', 'Velocity-Time', 'Acceleration-Time', 'Force-Time'], correctIndex: 1, difficulty: 'medium', topic: 'Kinematics' }
        ]
    }
};

export const getGamePackById = async (id: string): Promise<GamePack> => {
    try {
        const response = await fetch(`${API_BASE}/assignments/${id}`, {
            headers: authHeaders(),
        });
        
        if (response.ok) {
            const json = await response.json();
            
            let parsedQuestions = [];
            if (json.questions) {
                try {
                    parsedQuestions = typeof json.questions === 'string' 
                        ? JSON.parse(json.questions) 
                        : (Array.isArray(json.questions) ? json.questions : []);
                } catch (e) {
                    console.error('Failed to parse questions JSON in dataService', e);
                }
            }

            return {
                id: json.id,
                title: json.title || 'Assignment',
                description: json.description,
                topic: json.subject || json.topic || 'Assignment',
                level: json.level || 'mixed',
                rewardXp: json.reward_xp || json.rewardXp || 150,
                questions: parsedQuestions,
                assignmentMode: json.assignment_mode || json.assignmentMode || 'standard',
                artifactHtml: json.artifact_html || json.artifactHtml || null,
                objectives: json.objectives || [],
                tasks: json.tasks || [],
            };
        }
    } catch (err) {
        console.warn(`[dataService] getGamePackById failed for "${id}", checking legacy fallback:`, err);
    }

    if (fallbackGamePacks[id]) {
        return fallbackGamePacks[id];
    }
    throw new Error(`Assignment or game pack with ID "${id}" not found.`);
}

export const generateGamePack = async (params: {
    topic: string;
    level: string;
    questionCount?: number;
    difficulty?: 'easy' | 'medium' | 'hard' | 'mixed';
}): Promise<GamePack> => {
    const response = await fetch(`${API_BASE}/ai/generate-game`, {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify(params),
    });
    if (!response.ok) {
        const err = await response.json().catch(() => ({}));
        throw new Error(err.error || 'Failed to generate game pack');
    }
    return response.json();
};

/**
 * @deprecated internal/temporary helper for legacy hardcoded flows.
 * Use getGamePackById instead where possible.
 */
export const getDemoGamePack = async (): Promise<GamePack> => {
    return Promise.resolve(fallbackGamePacks['demo-game-1']);
};

export const getAvailableGamePacks = async (): Promise<Partial<GamePack>[]> => {
    return [
        { id: 'practice-general', title: 'General Math Practice', topic: 'General Math' },
        { id: 'algebra-basics', title: 'Algebra Basics', topic: 'Algebra' },
        { id: 'demo-game-1', title: 'Fractions Quest', topic: 'Fractions' },
        { id: 'demo-game-2', title: 'Kinematics Lab', topic: 'Physics' },
    ];
};

const filterByClassId = <T extends { classId?: string | null }>(items: T[], classId?: string): T[] => {
    if (!classId) return items;
    return items.filter((item) => !item.classId || item.classId === classId);
};

export const getStudentClassroomMockData = async (classId?: string): Promise<ClassroomMockBundle> => {
    if (!isDemoUserId(_currentUser?.id)) {
        return { streamItems: [], assignments: [], practices: [], people: [] };
    }
    return {
        streamItems: filterByClassId(demoClassroomStreamItems, classId),
        assignments: filterByClassId(demoClassroomAssignments, classId),
        practices: filterByClassId(demoClassroomPractices, classId),
        people: filterByClassId(demoClassroomPeople, classId),
    };
};

export const getTeacherClassroomMockData = async (classId?: string): Promise<ClassroomMockBundle> => {
    if (!isDemoUserId(_currentUser?.id)) {
        return { streamItems: [], assignments: [], practices: [], people: [] };
    }
    return {
        streamItems: filterByClassId(demoClassroomStreamItems, classId),
        assignments: filterByClassId(demoClassroomAssignments, classId),
        practices: filterByClassId(demoClassroomPractices, classId),
        people: filterByClassId(demoClassroomPeople, classId),
    };
};

export const getTeacherReviewWorkItemsMock = async (): Promise<TeacherReviewWorkItem[]> => {
    if (!isDemoUserId(_currentUser?.id)) {
        try {
            const assignments = await getAssignments('teacher');
            return assignments.map((a: any) => ({
                id: a.id || a.assignment_id,
                type: 'assignment',
                title: a.title || 'Untitled',
                classId: a.class_id || a.classId || '',
                className: a.class?.name || a.class_name || 'Unknown Class',
                topic: a.description || a.topic || 'General',
                dueDate: a.due_date || new Date().toISOString(),
                status: (a.status || 'Active') as ClassroomWorkStatus,
                statusLabel: a.statusLabel || (a.status === 'published' ? 'Active' : (a.status || 'Active')),
                submittedCount: a.submitted_count || 0,
                totalCount: a.total_students || a.total_count || 0,
                averageScore: a.average_score || null,
                needsAttention: false,
            }));
        } catch (e) {
            console.error('Failed to get assignments for teacher review work items', e);
            return [];
        }
    }

    const assignmentItems: TeacherReviewWorkItem[] = demoClassroomAssignments.map((item) => ({
        id: item.id,
        type: 'assignment',
        title: item.title,
        classId: item.classId,
        className: item.className,
        topic: item.topic,
        dueDate: item.dueDate,
        status: item.status,
        statusLabel: item.statusLabel,
        submittedCount: item.submittedCount,
        totalCount: item.totalCount,
        averageScore: item.averageScore,
        needsAttention: item.needsAttention,
    }));

    const practiceItems: TeacherReviewWorkItem[] = demoClassroomPractices.map((item) => ({
        id: item.id,
        type: 'practice',
        title: item.title,
        classId: item.classId,
        className: item.className,
        topic: item.topic,
        dueDate: new Date(Date.now() + 4 * 86400000).toISOString(),
        status: item.status,
        statusLabel: item.statusLabel,
        submittedCount: item.submittedCount,
        totalCount: item.totalCount,
        averageScore: item.averageScore,
        needsAttention: item.needsAttention,
    }));

    return [...assignmentItems, ...practiceItems].sort((a, b) => new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime());
};

// ── Legacy mock pass-throughs (keep other pages working) ─────────────────────

export const getUpcomingAssignments = async (): Promise<any[]> => {
    const response = await fetch(`${API_BASE}/assignments`, {
        headers: authHeaders(),
    });
    if (!response.ok) throw new Error('Failed to fetch upcoming assignments');
    return response.json();
};

export interface TeacherLiveMetrics {
    className: string | null;
    classId: string | null;
    studentsNeedingSupport: number;
    pendingGrading: number;
    classesToday: number;
    activeStudents: number;
    averageScore: number | null;
    topStruggleTopic: string | null;
    topStruggleDetail: string | null;
    supportInitials: string[];
    hasActivity: boolean;
    hasGradedSubmissions: boolean;
    hasClassesTodayScheduled: boolean;
    statusMessage: string;
}

export const getTeacherMetrics = async (classId?: string): Promise<TeacherLiveMetrics> => {
    const url = classId ? `${API_BASE}/dashboard/teacher-metrics?classId=${encodeURIComponent(classId)}` : `${API_BASE}/dashboard/teacher-metrics`;
    const response = await fetch(url, {
        headers: authHeaders(),
    });
    if (!response.ok) throw new Error('Failed to fetch teacher live metrics');
    return response.json();
};

export const getTeacherDashboardAnalytics = async (classId?: string): Promise<any> => {
    const url = classId ? `${API_BASE}/assignments/analytics?classId=${encodeURIComponent(classId)}` : `${API_BASE}/assignments/analytics`;
    const response = await fetch(url, {
        headers: authHeaders(),
    });
    if (!response.ok) throw new Error('Failed to fetch teacher dashboard analytics');
    return response.json();
};

export const getRecentActivities = () =>
    Promise.resolve([]);

export const getLeaderboardData = () =>
    Promise.resolve([]);

export const getTeacherProfile = () =>
    Promise.resolve({ name: "Mr. Davis", lastActive: "October 12th", greetingSuffix: "Good afternoon" });

// ── Mission Builder API ───────────────────────────────────────────────────────

export interface CurriculumStandard {
    id: string;
    code: string;
    subject: string;
    level: string;
    strand: string;
    description: string;
    skillIds: string[];
}

export interface CurriculumSkill {
    id: string;
    standardId: string;
    label: string;
    bloomLevel: string;
}

export interface ClassSkillMastery {
    classId: string;
    skillId: string;
    masteryPct: number;
    lastUpdatedAt: string;
}

export interface MissionSuggestRequest {
    classId: string;
    topic: string;
    subject?: string;
    level?: string;
    partialConfig?: Record<string, unknown>;
}

export interface MissionSuggestResponse {
    missionType: string;
    standardIds: string[];
    difficulty: string;
    reward: { xp: number; badge?: string; label: string };
    objectives: { text: string; bloomLevel: string }[];
    tasks: { title: string; description: string; minutes: number; type: string }[];
    rationale: string;
}

export const getStandards = async (params: { subject?: string; level?: string }): Promise<CurriculumStandard[]> => {
    const q = new URLSearchParams();
    if (params.subject) q.set('subject', params.subject);
    if (params.level) q.set('level', params.level);
    return requestJson<CurriculumStandard[]>(`${API_BASE}/standards?${q.toString()}`, {
        headers: authHeaders(),
    });
};

export const getClassMastery = async (classId: string): Promise<ClassSkillMastery[]> => {
    return requestJson<ClassSkillMastery[]>(`${API_BASE}/classes/${encodeURIComponent(classId)}/mastery`, {
        headers: authHeaders(),
    });
};

export const suggestMission = async (payload: MissionSuggestRequest): Promise<MissionSuggestResponse> => {
    return requestJson<MissionSuggestResponse>(`${API_BASE}/ai/mission-suggest`, {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify(payload),
    });
};

// ── Daily Synthesis API ───────────────────────────────────────────────────────

export interface DailySynthesis {
    id: string;
    studentId: string;
    classId: string | null;
    className?: string;
    summaryContent: string;
    citations: {
        id: string;
        title: string;
        type: 'material' | 'post';
    }[];
    createdAt: string;
}

export const getLatestSynthesis = async (studentId?: string): Promise<DailySynthesis[]> => {
    const url = studentId ? `${API_BASE}/synthesis/latest?studentId=${studentId}` : `${API_BASE}/synthesis/latest`;
    return requestJson<DailySynthesis[]>(url, {
        headers: authHeaders(),
    });
};

export const getAiTeacherOverview = async (classId: string): Promise<any> => {
    return requestJson<any>(`${API_BASE}/ai/teacher-overview?classId=${encodeURIComponent(classId)}`, {
        method: 'GET'
    });
};

export const saveAssignmentDraft = async (draftData: any): Promise<{ success: boolean }> => {
    return requestJson<{ success: boolean }>(`${API_BASE}/assignments/draft`, {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify(draftData)
    });
};

export const triggerSynthesisGeneration = async (): Promise<any> => {
    return requestJson<any>(`${API_BASE}/synthesis/trigger`, {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({}),
    });
};

// ── Adaptive Practice API ─────────────────────────────────────────────────────

export interface PracticeQuestion {
    questionText: string;
    options: string[];
    correctOptionIndex: number;
}

export interface GeneratePracticeResponse {
    questions: PracticeQuestion[];
    classId: string | null;
    topic: string;
}

export interface SubmitPracticePayload {
    answers: number[];
    questions: PracticeQuestion[];
    classId?: string | null;
    topic?: string;
}

export interface SubmitPracticeResponse {
    submissionId: string;
    score: number;
    totalQuestions: number;
    percentage: number;
    topic: string;
}

export const generatePractice = async (): Promise<GeneratePracticeResponse> => {
    return requestJson<GeneratePracticeResponse>(`${API_BASE}/practice/generate`, {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({}),
    });
};

export const submitPractice = async (
    payload: SubmitPracticePayload,
): Promise<SubmitPracticeResponse> => {
    return requestJson<SubmitPracticeResponse>(`${API_BASE}/practice/submit`, {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify(payload),
    });
};

// ── Analytics / AI Class Insights ─────────────────────────────────────────────

export interface AiClassInsight {
    type: 'alert' | 'success' | 'info';
    message: string;
    targetTopic: string;
    studentId?: string;
    studentName?: string;
    score?: number;
}

export const getClassInsights = async (classId?: string | null): Promise<AiClassInsight[]> => {
    const qs = classId ? `?classId=${encodeURIComponent(classId)}` : '';
    return requestJson<AiClassInsight[]>(`${API_BASE}/analytics/insights${qs}`, {
        headers: authHeaders(),
    });
};

export const draftIntervention = async (
    studentId: string,
    targetTopic: string,
    score: number
): Promise<{ draftContent: string }> => {
    return requestJson<{ draftContent: string }>(`${API_BASE}/messages/draft-intervention`, {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({ studentId, targetTopic, score }),
    });
};

export interface QuestQuestion {
    prompt: string;
    correctAnswer: string;
    distractors: string[];
    factoid: string;
}

export interface PrismQuest {
    id: string;
    topic: string;
    gradeLevel: string;
    targetClassId?: string;
    status: 'draft' | 'published';
    questions: QuestQuestion[];
    createdAt: string;
}

export const generatePrismQuest = async (payload: { topic: string, gradeLevel: string }): Promise<PrismQuest> => {
    return requestJson<PrismQuest>(`${API_BASE}/quests/generate`, {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify(payload),
    });
};

export const getPrismQuests = async (): Promise<PrismQuest[]> => {
    return requestJson<PrismQuest[]>(`${API_BASE}/quests`, {
        headers: authHeaders(),
    });
};

import {
  AssignmentVersionConflict,
  AssignmentUpdateResult,
  UpdateTeacherAssignmentPayload,
} from '../types/assignmentTypes';

export class AssignmentConflictError extends Error {
  readonly conflict: AssignmentVersionConflict;
  constructor(message: string, conflict: AssignmentVersionConflict) {
    super(message);
    this.name = 'AssignmentConflictError';
    this.conflict = conflict;
  }
}

export const createAssignment = async (assignmentPayload: any): Promise<any> => {
    const selectedClassId = assignmentPayload.class_id || assignmentPayload.classId || assignmentPayload.targetClassId || assignmentPayload.classroomId || null;
    const payload = {
        ...assignmentPayload,
        class_id: selectedClassId,
        classId: selectedClassId,
    };
    const res = await fetch(`${API_BASE}/assignments`, {
        method: 'POST',
        headers: {
            ...authHeaders(),
            'Content-Type': 'application/json'
        },
        body: JSON.stringify(payload)
    });
    if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        const msg = errJson.details || errJson.error || 'Failed to create assignment';
        throw new Error(msg);
    }
    const json = await res.json();
    const created = json.data || json;
    const revision = Number(created?.revision ?? 1);
    if (created?.id) {
        assignmentSyncService.broadcastAssignmentSaved(created.id, revision);
    }
    return json;
};

// ── OPTIMISTIC CONCURRENCY CONTROL ARCHITECTURE ──────────────────────────────
// Assignment Creation:
//   Assignments start with revision 1 on initial creation (POST /api/assignments).
//
// Assignment Modification (Optimistic Concurrency Control):
//   Updates (PUT /api/assignments/:id) include expectedRevision.
//   The database atomically increments revision = COALESCE(revision, 1) + 1
//   matching WHERE id = ? AND revision = ?.
//   If a concurrent edit updated the record, HTTP 409 Conflict is returned
//   with structured details (clientRevision vs currentServerRevision).
//   The client catches AssignmentConflictError and offers reload / fork / overwrite options.
//
// Multi-Tab Coordination:
//   assignmentSyncService broadcasts new revisions via BroadcastChannel and storage events
//   to immediately alert other open tabs before uncommitted overwrites occur.

export const updateAssignment = async (
    id: string,
    payload: UpdateTeacherAssignmentPayload
): Promise<AssignmentUpdateResult> => {
    const res = await fetch(`${API_BASE}/assignments/${id}`, {
        method: 'PUT',
        headers: {
            ...authHeaders(),
            'Content-Type': 'application/json'
        },
        body: JSON.stringify(payload)
    });

    if (res.status === 409) {
        const errJson = await res.json().catch(() => ({}));
        const conflictData: AssignmentVersionConflict = errJson.conflict || {
            id,
            clientRevision: payload.expectedRevision ?? payload.expected_revision ?? 1,
            currentServerRevision: (payload.expectedRevision ?? payload.expected_revision ?? 1) + 1,
            currentServerUpdatedAt: new Date().toISOString()
        };
        const errorMsg = errJson.message || `Assignment update conflict: client revision ${conflictData.clientRevision} is stale (server is on revision ${conflictData.currentServerRevision}).`;
        throw new AssignmentConflictError(errorMsg, conflictData);
    }

    if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error || errJson.details || 'Failed to update assignment');
    }

    const json = await res.json();
    const updated = json.data || json;
    const newRevision = Number(updated?.revision ?? json.revision ?? 1);
    assignmentSyncService.broadcastAssignmentSaved(id, newRevision);

    return {
        success: true,
        data: updated,
        revision: newRevision
    };
};

export const getAssignmentById = async (id: string): Promise<any> => {
    // Fast-path: if we already confirmed this ID deleted in-session, skip the round-trip
    if (_deletedAssignmentIds.has(id)) {
        throw new AssignmentNotFoundError(id);
    }
    const res = await fetch(`${API_BASE}/assignments/${id}`, {
        headers: authHeaders()
    });
    if (!res.ok) {
        if (res.status === 404) {
            // Server-confirmed deletion — record in registry so subsequent reads stay gone
            _deletedAssignmentIds.add(id);
            throw new AssignmentNotFoundError(id);
        }
        // 5xx / timeout / network: do NOT treat as deleted
        throw new Error(`Failed to fetch assignment details (status ${res.status})`);
    }
    const json = await res.json();
    return json.data || json;
};

/**
 * Synchronizes local caches, drafts, and multi-tab state when an assignment is deleted.
 * Prevents deleted assignments from lingering in localStorage.elora_assignments or local drafts.
 */
export function syncLocalAssignmentDeletion(ids: string[]): void {
    if (!Array.isArray(ids) || ids.length === 0) return;
    const targetSet = new Set(ids.filter(Boolean));

    // Record in the module-level registry — prevents cache resurrection
    ids.forEach(id => { if (id) _deletedAssignmentIds.add(id); });

    try {
        if (typeof localStorage !== 'undefined') {
            const cached = localStorage.getItem('elora_assignments');
            if (cached) {
                const parsed = JSON.parse(cached);
                if (Array.isArray(parsed)) {
                    const filtered = parsed.filter((item: any) => !targetSet.has(item.id));
                    localStorage.setItem('elora_assignments', JSON.stringify(filtered));
                }
            }
        }
    } catch {}

    try {
        assignmentDraftService.clearDraftsForAssignments(ids);
    } catch {}

    try {
        assignmentSyncService.broadcastAssignmentDeleted(ids);
    } catch {}

    try {
        if (typeof window !== 'undefined') {
            window.dispatchEvent(new Event('elora_assignments_updated'));
        }
    } catch {}
}

export const deleteAssignment = async (id: string): Promise<{
    success: boolean;
    alreadyDeleted?: boolean;
    id: string;
    message?: string;
}> => {
    const res = await fetch(`${API_BASE}/assignments/${id}`, {
        method: 'DELETE',
        headers: authHeaders()
    });
    if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        // If the assignment was already deleted (404 / NOT_FOUND), treat as idempotent success
        // so UI state can safely clear the stale document without throwing a confusing error.
        if (res.status === 404 || errJson.error === 'NOT_FOUND' || errJson.alreadyDeleted) {
            syncLocalAssignmentDeletion([id]);
            return {
                success: true,
                alreadyDeleted: true,
                id,
                message: errJson.message || 'Assignment already deleted or not found'
            };
        }
        const err = new Error(errJson.message || errJson.error || errJson.details || 'Failed to delete assignment');
        (err as any).status = res.status;
        (err as any).code = errJson.error;
        (err as any).details = errJson;
        throw err;
    }
    const data = await res.json().catch(() => ({}));
    syncLocalAssignmentDeletion([id]);
    return {
        success: true,
        id,
        ...data
    };
};

export const bulkDeleteAssignments = async (ids: string[]): Promise<{
    success: boolean;
    deletedCount: number;
    deletedIds: string[];
    failedIds: string[];
    errors?: Array<{ id: string; error: string; message: string }>;
}> => {
    if (!ids || ids.length === 0) return { success: true, deletedCount: 0, deletedIds: [], failedIds: [] };
    try {
        const res = await fetch(`${API_BASE}/assignments/bulk-delete`, {
            method: 'POST',
            headers: {
                ...authHeaders(),
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({ ids })
        });
        if (res.ok) {
            const data = await res.json();
            const deletedIds = Array.isArray(data.deletedIds) ? data.deletedIds : [];
            syncLocalAssignmentDeletion(deletedIds);
            return {
                success: true,
                deletedCount: typeof data.deletedCount === 'number' ? data.deletedCount : (data.deletedIds?.length ?? 0),
                deletedIds,
                failedIds: Array.isArray(data.failedIds) ? data.failedIds : [],
                errors: Array.isArray(data.errors) ? data.errors : []
            };
        }
        // If 401 or 403, do not fallback to individual delete — propagate error directly
        if (res.status === 401 || res.status === 403) {
            const errJson = await res.json().catch(() => ({}));
            const err = new Error(errJson.message || errJson.error || 'Unauthorized to bulk delete assignments');
            (err as any).status = res.status;
            (err as any).code = errJson.error;
            throw err;
        }
    } catch (e: any) {
        if (e?.status === 401 || e?.status === 403) throw e;
        console.warn('[dataService] bulk-delete endpoint error, falling back to individual deletes:', e);
    }

    // Fallback: delete sequentially if bulk endpoint fails with 5xx or network issue
    let deletedCount = 0;
    const deletedIds: string[] = [];
    const failedIds: string[] = [];
    for (const id of ids) {
        try {
            const result = await deleteAssignment(id);
            if (result?.success) {
                deletedCount++;
                deletedIds.push(id);
            } else {
                failedIds.push(id);
            }
        } catch (err) {
            console.warn('[dataService] Individual delete fallback failed for id:', id, err);
            failedIds.push(id);
        }
    }
    return { success: true, deletedCount, deletedIds, failedIds };
};

export const renameAssignment = async (
    id: string,
    newTitle: string,
    expectedRevision: number
): Promise<AssignmentUpdateResult> => {
    return updateAssignment(id, {
        title: newTitle.trim(),
        expectedRevision,
    });
};

/**
 * BUG-3 FIX: Computes authoritative due date for duplicated assignments.
 * Product semantics:
 * 1. If original due date is still in the future, preserve it (teacher's intentional target).
 * 2. If original due date is past/expired, renew relative to now preserving the original duration (created_at -> due_date).
 * 3. If no valid duration or date exists, default to +1 day from now.
 */
export function computeDuplicateDueDate(existing: {
    due_date?: string | null;
    dueDate?: string | null;
    created_at?: string | null;
    createdAt?: string | null;
}): string {
    const rawDue = existing.due_date || existing.dueDate;
    const now = Date.now();
    if (rawDue) {
        const dueTime = new Date(rawDue).getTime();
        // If the original assignment's due date is still in the future, preserve it
        if (!isNaN(dueTime) && dueTime > now) {
            return new Date(dueTime).toISOString();
        }
        // If the original due date is in the past, renew it preserving the original duration if available
        const rawCreated = existing.created_at || existing.createdAt;
        if (rawCreated) {
            const createdTime = new Date(rawCreated).getTime();
            const originalDuration = dueTime - createdTime;
            if (!isNaN(originalDuration) && originalDuration > 0) {
                return new Date(now + originalDuration).toISOString();
            }
        }
    }
    // Default fallback if no due date or past date with no duration: +1 day from now
    return new Date(now + 86400000).toISOString();
}

export const duplicateAssignment = async (id: string): Promise<any> => {
    const existing = await getAssignmentById(id);
    if (!existing) throw new Error('Original assignment not found');

    let questions = existing.questions;
    if (typeof questions === 'string') {
        try { questions = JSON.parse(questions); } catch { questions = []; }
    }

    const duplicatePayload = {
        title: `${existing.title || 'Untitled Assignment'} (Copy)`,
        description: existing.description || '',
        assignmentMode: existing.assignment_mode || existing.assignmentMode || 'standard',
        artifactHtml: existing.artifact_html || existing.artifactHtml || null,
        class_id: existing.class_id || existing.classId || null,
        classId: existing.class_id || existing.classId || null,
        targetClassId: existing.class_id || existing.classId || null,
        dueDate: computeDuplicateDueDate(existing),
        status: 'draft',
        questions: Array.isArray(questions) ? questions : [],
        reward_xp: existing.reward_xp ?? 100,
        reward_badge: existing.reward_badge ?? 'Scholar',
    };

    return createAssignment(duplicatePayload);
};


export const getAssignments = async (role: string, targetId?: string): Promise<any[]> => {
    try {
        const query = targetId ? `?targetId=${targetId}&role=${role}` : `?role=${role}`;
        const res = await fetch(`${API_BASE}/assignments${query}`, {
            headers: authHeaders()
        });
        if (!res.ok) throw new Error('Failed to fetch assignments');
        const json = await res.json();
        const rawData: any[] = json.data || [];
        // BUG-4 FIX: Strip any IDs confirmed deleted this session before caching.
        // A stale server response (propagation lag) must never resurrect a deleted
        // assignment in localStorage or in the return value seen by UI consumers.
        const data = Array.isArray(rawData)
            ? rawData.filter((item: any) => !_deletedAssignmentIds.has(item?.id))
            : rawData;
        if (Array.isArray(data)) {
            try { localStorage.setItem('elora_assignments', JSON.stringify(data)); } catch {}
        }
        return data;
    } catch (err) {
        if (err instanceof RedirectError) throw err;
        console.warn('[dataService] Soft error in getAssignments:', err);
        return [];
    }
};


/**
 * Fetch assignments linked to a specific class from the real database.
 * Used in the Class Detail classwork tab to show live data alongside (or
 * instead of) the demo mock bundle.
 */
export const getAssignmentsByClassId = async (classId: string): Promise<any[]> => {
    try {
        const res = await fetch(`${API_BASE}/assignments?classId=${encodeURIComponent(classId)}`, {
            headers: authHeaders(),
        });
        if (!res.ok) throw new Error('Failed to fetch assignments by classId');
        const json = await res.json();
        return json.data || [];
    } catch (err) {
        console.warn('[dataService] getAssignmentsByClassId failed, returning []', err);
        return [];
    }
};

export const getClassroomData = async (role: string): Promise<any> => {
    try {
        if (role === 'student') {
            const classes = await getStudentClasses();
            return { classes };
        } else if (role === 'parent') {
            const children = await getParentChildren();
            return {
                students: children || [],
                milestones: []
            };
        }
        return {};
    } catch (err) {
        console.warn('[dataService] Soft error in getClassroomData:', err);
        return role === 'student' ? { classes: [] } : { students: [], milestones: [] };
    }
};


export interface WidgetActionResult {
    ok: boolean;
    result?: string;
    action?: string;
    payload?: any;
    error?: string;
    message?: string;
}

/**
 * Executes or validates an interactive widget action from copilot/cards.
 * Returns explicit failure on invalid/unknown actions; never silently succeeds.
 */
export const executeWidgetAction = async (payload: any): Promise<WidgetActionResult> => {
    if (!payload || typeof payload !== 'object') {
        return {
            ok: false,
            error: 'INVALID_PAYLOAD',
            message: 'Widget action rejected: payload must be a non-empty object',
        };
    }

    const action = payload.action;
    if (!action || typeof action !== 'string') {
        return {
            ok: false,
            error: 'MISSING_ACTION',
            message: 'Widget action rejected: payload.action is required',
        };
    }

    switch (action) {
        case 'CREATE_ASSIGNMENT': {
            const targetClassId = payload.targetClassId || payload.classId || null;
            const title = payload.title || payload.intent || 'New Assignment';
            const enriched = {
                ...payload,
                title,
                targetClassId,
                action: 'CREATE_ASSIGNMENT',
            };
            return {
                ok: true,
                result: 'ASSIGNMENT_CREATED_PENDING_STUDIO',
                action,
                payload: enriched,
            };
        }
        case 'NAVIGATE': {
            const destination = payload.destination || payload.url || payload.path;
            if (!destination) {
                return {
                    ok: false,
                    error: 'MISSING_DESTINATION',
                    message: 'NAVIGATE action requires a destination path',
                };
            }
            return {
                ok: true,
                result: 'NAVIGATION_PROCESSED',
                action,
                payload: { destination },
            };
        }
        default: {
            return {
                ok: false,
                error: 'UNKNOWN_ACTION',
                message: `Unknown or unhandled widget action: ${action}`,
            };
        }
    }
};

/**
 * Fetches the authoritative library catalog resources from the server.
 * Returns genuine assignments, templates, and video resources.
 */
export const getLibraryCatalog = async (): Promise<any[]> => {
    const res = await fetch(`${API_BASE}/assignments/catalog`, {
        headers: authHeaders(),
    });
    if (!res.ok) {
        throw new Error(`Failed to load library catalog (status ${res.status})`);
    }
    const json = await res.json();
    return json.data || [];
};

