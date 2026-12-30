import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import posthog from 'posthog-js';
import { PostHogProvider } from 'posthog-js/react';
import { AuthProvider } from './auth/AuthContext';
import App from './App.tsx';
import ErrorBoundary from './components/ErrorBoundary';
import { initializeDeviceContext } from './lib/deviceContext';
import { MotionConfig } from 'motion/react';
import './index.css';
// Initialize device context detection (timezone, device type, etc.)
// This must run before any API calls to ensure device headers are available
initializeDeviceContext();

window.addEventListener('error', (event) => {
  document.body.innerHTML = `
    <div style="background:#2D213F; color:white; padding:2rem; font-family:sans-serif; min-height:100vh;">
      <h1 style="color:#ff6b6b;">FATAL REACT CRASH</h1>
      <p>The app failed to mount. Here is the raw error:</p>
      <pre style="background:#1a1025; padding:1rem; border-radius:8px; overflow-x:auto;">${event.error?.stack || event.message}</pre>
    </div>
  `;
});

const posthogKey = import.meta.env.VITE_POSTHOG_KEY;
if (typeof posthogKey === 'string' && posthogKey.trim().length > 0) {
  posthog.init(posthogKey, { api_host: import.meta.env.VITE_POSTHOG_HOST });
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <PostHogProvider client={posthog}>
        <BrowserRouter>
          {/* AuthProvider wraps the whole app so all routes can access auth state */}
          <AuthProvider>
            <MotionConfig reducedMotion='user'>
              <App />
            </MotionConfig>
          </AuthProvider>
        </BrowserRouter>
      </PostHogProvider>
    </ErrorBoundary>
  </StrictMode>,
);
