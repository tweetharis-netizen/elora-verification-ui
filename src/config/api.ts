/**
 * Centralized API Base URL Configuration across Domains.
 * 
 * Ensures all frontend API clients dynamically detect the active environment
 * or default strictly to the central production backend URL (`https://elora-shbe.onrender.com`)
 * so multi-domain requests never orphan or silo user data.
 */

export const PRODUCTION_BACKEND_URL = 'https://elora-shbe.onrender.com';

export function getApiBaseUrl(): string {
  // 1. Explicit environment variable override
  if (typeof import.meta !== 'undefined' && import.meta.env?.VITE_API_BASE_URL) {
    return import.meta.env.VITE_API_BASE_URL.replace(/\/+$/, '');
  }

  // 2. Runtime browser host check
  if (typeof window !== 'undefined') {
    const hostname = window.location.hostname;
    // Local development server with Vite proxy forwarding `/api` to localhost:4000
    if (hostname === 'localhost' || hostname === '127.0.0.1') {
      return '/api';
    }
    // Directly hosted on Render / custom domains (e.g. e-lora.dev, elora-shbe.onrender.com)
    if (
      hostname === 'elora-shbe.onrender.com' ||
      hostname.endsWith('.onrender.com') ||
      hostname === 'e-lora.dev' ||
      hostname === 'www.e-lora.dev'
    ) {
      return '/api';
    }
  }

  // 3. Multi-domain production client (e.g. e-lora.dev, www.e-lora.dev, Vercel deployments)
  // Default strictly to central PostgreSQL live backend domain
  return `${PRODUCTION_BACKEND_URL}/api`;
}

export const API_BASE_URL = getApiBaseUrl();
export const API_BASE = API_BASE_URL;
