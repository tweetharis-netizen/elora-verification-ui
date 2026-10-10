#!/usr/bin/env tsx
import assert from 'node:assert/strict';
import React from 'react';
import { create, act } from 'react-test-renderer';

// --- MOCKS ---
const mockLocalStorage = new Map<string, string>();
const mockSessionStorage = new Map<string, string>();

(global as any).localStorage = {
  getItem: (k: string) => mockLocalStorage.get(k) || null,
  setItem: (k: string, v: string) => mockLocalStorage.set(k, String(v)),
  removeItem: (k: string) => mockLocalStorage.delete(k),
  clear: () => mockLocalStorage.clear(),
  get length() { return mockLocalStorage.size; },
  key: (i: number) => Array.from(mockLocalStorage.keys())[i] || null,
};

(global as any).sessionStorage = {
  getItem: (k: string) => mockSessionStorage.get(k) || null,
  setItem: (k: string, v: string) => mockSessionStorage.set(k, String(v)),
  removeItem: (k: string) => mockSessionStorage.delete(k),
  clear: () => mockSessionStorage.clear(),
  get length() { return mockSessionStorage.size; },
  key: (i: number) => Array.from(mockSessionStorage.keys())[i] || null,
};

(global as any).window = {
  location: { pathname: '/', search: '', hash: '', origin: 'http://localhost', hostname: 'localhost' },
  dispatchEvent: () => true,
  addEventListener: () => {},
  removeEventListener: () => {},
};

let fetchResponses: Record<string, any> = {};
const originalFetch = global.fetch;
(global as any).fetch = async (url: string | URL | Request, options: any) => {
  const urlStr = url.toString();
  console.log(`[MOCK FETCH] ${options?.method || 'GET'} ${urlStr}`);
  if (fetchResponses[urlStr]) {
    return new Response(JSON.stringify(fetchResponses[urlStr]), { status: 200, headers: { 'Content-Type': 'application/json' } });
  }
  return new Response(JSON.stringify({}), { status: 404 });
};

// Import actual modules to mutate them for tests
import { supabase } from '../src/lib/supabase.js';
// Mock Supabase methods
let authStateCallback: any = null;
let currentSession: any = { session: null };
let profilesTable: Record<string, any> = {};

(supabase.auth as any).getSession = async () => ({ data: currentSession });
(supabase.auth as any).onAuthStateChange = (cb: any) => {
  authStateCallback = cb;
  return { data: { subscription: { unsubscribe: () => {} } } };
};
(supabase.auth as any).signOut = async () => {
  currentSession = { session: null };
  if (authStateCallback) authStateCallback('SIGNED_OUT', null);
};

(supabase as any).from = (table: string) => ({
  select: () => ({
    eq: (col: string, val: string) => ({
      single: async () => {
        if (table === 'profiles' && profilesTable[val]) {
          return { data: profilesTable[val], error: null };
        }
        return { data: null, error: new Error('Not found') };
      }
    })
  }),
  upsert: async (payload: any) => {
    if (table === 'profiles') {
      profilesTable[payload.id] = { ...profilesTable[payload.id], ...payload };
    }
    return { data: null, error: null };
  }
});

// Now import after mocks
const { AuthProvider, useAuth } = await import('../src/auth/AuthContext.js');

function TestComponent({ onContext }: { onContext: (ctx: any) => void }) {
  const ctx = useAuth();
  onContext(ctx);
  return null;
}

async function runTest() {
  console.log('🧪 Starting AuthContext Hydration Tests');

  let currentContext: any;
  const updateCtx = (ctx: any) => { currentContext = ctx; };
  
  let root: any;
  const renderApp = async () => {
    await act(async () => {
      root = create(
        <AuthProvider>
          <TestComponent onContext={updateCtx} />
        </AuthProvider>
      );
    });
  };

  const resetState = () => {
    mockLocalStorage.clear();
    mockSessionStorage.clear();
    profilesTable = {};
    fetchResponses = {};
    currentSession = { session: null };
    (global as any).window.location.pathname = '/';
    if (root) {
        act(() => { root.unmount(); });
    }
  };

  // --- CASES ---

  // CASE A: Authenticated teacher + stale pending_signup_role=student -> final role is teacher
  console.log('Running Case A...');
  resetState();
  currentSession = { session: { user: { id: 'u1', email: 'teacher@elora.com', user_metadata: {} } } };
  mockSessionStorage.set('pending_signup_role', 'student');
  fetchResponses['/api/auth/me/u1'] = { role: 'teacher' };
  
  await renderApp();
  assert.equal(currentContext.role, 'teacher', 'Case A: Teacher role must prevail over stale student role');
  assert.equal(mockSessionStorage.get('pending_signup_role'), undefined, 'Stale role should be cleared');

  // CASE B: Authenticated student + stale pending_signup_role=teacher -> final role is student
  console.log('Running Case B...');
  resetState();
  currentSession = { session: { user: { id: 'u2', email: 'student@elora.com', user_metadata: {} } } };
  mockSessionStorage.set('pending_signup_role', 'teacher');
  fetchResponses['/api/auth/me/u2'] = { role: 'student' };

  await renderApp();
  assert.equal(currentContext.role, 'student', 'Case B: Student role must prevail over stale teacher role');

  // CASE D: Brand-new OAuth user with no provisioned backend role -> no role
  console.log('Running Case D...');
  resetState();
  currentSession = { session: { user: { id: 'u3', email: 'new@elora.com', user_metadata: {} } } };
  mockSessionStorage.set('pending_signup_role', 'student');

  await renderApp();
  assert.equal(currentContext.role, null, 'Case D: New user cannot self-assign a role from pending state');

  // CASE E: Brand-new OAuth user with pending_signup_role=teacher -> no role
  console.log('Running Case E...');
  resetState();
  currentSession = { session: { user: { id: 'u4', email: 'new@elora.com', user_metadata: {} } } };
  mockSessionStorage.set('pending_signup_role', 'teacher');

  await renderApp();
  assert.equal(currentContext.role, null, 'Case E: New user cannot self-assign teacher role');

  // CASE F: Teacher logout -> student login -> no teacher role remains
  console.log('Running Case F...');
  resetState();
  mockLocalStorage.set('elora_current_user', JSON.stringify({ id: 'u1', role: 'teacher' }));
  mockLocalStorage.set('role', 'teacher');
  
  await renderApp();
  await act(async () => {
    await currentContext.logout();
  });
  
  assert.equal(mockLocalStorage.get('role'), undefined, 'Role must be cleared on logout');
  
  // Now student logs in
  currentSession = { session: { user: { id: 'u2', email: 'stu@elora.com', user_metadata: {} } } };
  fetchResponses['/api/auth/me/u2'] = { role: 'student' };
  
  await act(async () => {
    await authStateCallback('SIGNED_IN', currentSession.session);
  });
  assert.equal(currentContext.role, 'student', 'Case F: Role switches to student cleanly');

  // OAUTH RACE TEST
  console.log('Running OAuth Race Test...');
  resetState();
  (global as any).window.location.pathname = '/auth/callback';
  mockSessionStorage.set('pending_signup_role', 'student');
  currentSession = { session: null };
  
  await renderApp();
  assert.equal(currentContext.role, null, 'Race: Role is null before session resolves');
  
  // Now session resolves (simulate delay)
  currentSession = { session: { user: { id: 'u1', email: 'teacher@elora.com', user_metadata: {} } } };
  fetchResponses['/api/auth/me/u1'] = { role: 'teacher' };
  
  await act(async () => {
    await authStateCallback('SIGNED_IN', currentSession.session);
  });
  
  assert.equal(currentContext.role, 'teacher', 'Race: Final role MUST be teacher from backend authorization');

  console.log('✅ AuthContext Hydration Tests Passed');
}

runTest().then(() => {
    global.fetch = originalFetch;
    process.exit(0);
}).catch(err => {
  console.error('❌ Tests failed:', err);
  process.exit(1);
});
