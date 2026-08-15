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
    : 'https://e-lora.dev';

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
      hostname === 'e-lora.dev' ||
      hostname === 'www.e-lora.dev' ||
      hostname.endsWith('.e-lora.dev') ||
      hostname === 'elora-shbe.onrender.com' ||
      hostname.endsWith('.onrender.com')
    ) {
      return '/api';
    }
  }

  // 3. Multi-domain production client (e.g. Vercel deployments, external clients)
  return `${PRODUCTION_BACKEND_URL}/api`;
}

export const API_BASE_URL = getApiBaseUrl();
export const API_BASE = API_BASE_URL;
