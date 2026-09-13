/**
 * Centralized API Base URL Configuration across Domains.
 * 
 * Ensures all frontend API clients dynamically detect the active environment
 * or default strictly to the central production backend URL (`https://e-lora.dev`)
 * while continuing to support the Render host (`https://elora-shbe.onrender.com`).
 */

export const PRODUCTION_BACKEND_URL =
  (typeof import.meta !== 'undefined' && import.meta.env?.VITE_PRODUCTION_BACKEND_URL)
    ? import.meta.env.VITE_PRODUCTION_BACKEND_URL.replace(/\/+$/, '')
    : (typeof import.meta !== 'undefined' && import.meta.env?.VITE_API_BASE_URL)
    ? import.meta.env.VITE_API_BASE_URL.replace(/\/+$/, '').replace(/\/api$/, '')
    : (typeof import.meta !== 'undefined' && (import.meta.env as any)?.REACT_APP_API_URL)
    ? (import.meta.env as any).REACT_APP_API_URL.replace(/\/+$/, '').replace(/\/api$/, '')
    : 'https://elora-shbe.onrender.com';

export function getApiBaseUrl(): string {
  // 1. Runtime browser host check — always prefer same-origin `/api` when hosted on known platforms
  if (typeof window !== 'undefined') {
    const hostname = window.location.hostname;
    // Local development server with Vite proxy forwarding `/api` to localhost:4000
    if (hostname === 'localhost' || hostname === '127.0.0.1') {
      return '/api';
    }
    // Directly hosted on Render backend domain or production custom domain
    if (
      hostname === 'elora-shbe.onrender.com' ||
      hostname.endsWith('.onrender.com') ||
      hostname === 'e-lora.dev' ||
      hostname === 'www.e-lora.dev' ||
      hostname.endsWith('.e-lora.dev') ||
      hostname.endsWith('.vercel.app')
    ) {
      return '/api';
    }
  }

  // 2. Explicit environment variable override (for external clients, SSR, or custom hosts)
  if (typeof import.meta !== 'undefined' && import.meta.env?.VITE_API_BASE_URL) {
    const customUrl = import.meta.env.VITE_API_BASE_URL.replace(/\/+$/, '');
    return customUrl.endsWith('/api') ? customUrl : `${customUrl}/api`;
  }
  if (typeof import.meta !== 'undefined' && (import.meta.env as any)?.REACT_APP_API_URL) {
    const customUrl = (import.meta.env as any).REACT_APP_API_URL.replace(/\/+$/, '');
    return customUrl.endsWith('/api') ? customUrl : `${customUrl}/api`;
  }

  // 3. Multi-domain production client (e.g. e-lora.dev, www.e-lora.dev, Vercel deployments, external clients)
  return `${PRODUCTION_BACKEND_URL}/api`;
}

export const API_BASE_URL = getApiBaseUrl();
export const API_BASE = API_BASE_URL;
