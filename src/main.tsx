import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import posthog from 'posthog-js';
import { PostHogProvider } from 'posthog-js/react';
import { AuthProvider } from './auth/AuthContext';
import App from './App.tsx';
import ErrorBoundary from './components/ErrorBoundary';
import { initializeDeviceContext } from './lib/deviceContext';
import './index.css';
// Initialize device context detection (timezone, device type, etc.)
// This must run before any API calls to ensure device headers are available
initializeDeviceContext();

window.addEventListener('error', (event) => {
  console.error('Uncaught application error:', event.error ?? event.message);

  const wrapper = document.createElement('div');
  wrapper.setAttribute('role', 'alert');
  wrapper.style.cssText = 'background:#2D213F;color:white;padding:2rem;font-family:sans-serif;min-height:100vh;';

  const title = document.createElement('h1');
  title.style.color = '#ff6b6b';
  title.textContent = 'FATAL REACT CRASH';

  const description = document.createElement('p');
  description.textContent = 'The app encountered an unexpected error. Please refresh the page.';

  if (import.meta.env.DEV) {
    const details = document.createElement('pre');
    details.style.cssText = 'background:#1a1025;padding:1rem;border-radius:8px;overflow-x:auto;';
    details.textContent = String(event.error?.stack || event.message || 'Unknown error');
    wrapper.append(title, description, details);
  } else {
    wrapper.append(title, description);
  }

  document.body.replaceChildren(wrapper);
});

posthog.init(import.meta.env.VITE_POSTHOG_KEY, { api_host: import.meta.env.VITE_POSTHOG_HOST });

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <PostHogProvider client={posthog}>
        <BrowserRouter>
          {/* AuthProvider wraps the whole app so all routes can access auth state */}
          <AuthProvider>
            <App />
          </AuthProvider>
        </BrowserRouter>
      </PostHogProvider>
    </ErrorBoundary>
  </StrictMode>,
);
