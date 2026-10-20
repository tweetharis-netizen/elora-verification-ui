# Elora Backend Upgrade - Integration Guide

## For Frontend & Integration Teams

This document explains how to integrate the new device-context-aware backend features into your frontend applications.

---

## **Quick Start**

### **1. Initialize Device Context on App Startup**

```typescript
import { initializeDeviceContext } from '@/lib/deviceContext';

// In your App.tsx or main.tsx
function App() {
  useEffect(() => {
    // Initialize device context detection and injection
    initializeDeviceContext();
  }, []);
  
  return <YourAppContent />;
}
```

### **2. Automatic Header Injection (Recommended)**

The backend now expects timezone information via the `x-timezone` header on every request.

**Using Fetch API:**
```typescript
import { withDeviceContext } from '@/lib/deviceContext';

// Wrap your fetch calls
const [url, init] = withDeviceContext('/api/llm/teacher_chat', {
  method: 'POST',
  body: JSON.stringify({ messages: [...] })
});

const response = await fetch(...withDeviceContext(url, init));
```

**Using Axios:**
```typescript
import axios from 'axios';
import { createFetchInterceptor } from '@/lib/deviceContext';

const interceptor = createFetchInterceptor();
axios.interceptors.request.use(interceptor.request);
```

### **3. Manual Header Addition**

If you prefer manual control:

```typescript
import { buildDeviceContextHeaders } from '@/lib/deviceContext';

const headers = {
  ...buildDeviceContextHeaders(),
  'Content-Type': 'application/json',
  'Authorization': `Bearer ${token}`,
};

const response = await fetch('/api/llm/teacher_chat', {
  method: 'POST',
  headers,
  body: JSON.stringify({ messages: [...] })
});
```

---

## **What Gets Captured**

### **Server-Side** (Automatic):
- ✅ Timezone (from `x-timezone` header)
- ✅ Device type (from User-Agent)
- ✅ Locale (derived from timezone)
- ✅ IP address (for geolocation hints)
- ✅ Country/region (if provided in headers)

### **Client-Side** (Optional Enhancement):
```typescript
import { getStoredDeviceContext } from '@/lib/deviceContext';

const context = getStoredDeviceContext();
console.log(context);
// Output:
// {
//   timezone: "America/New_York",
//   locale: "en-US",
//   deviceType: "mobile"
// }
```

---

## **Impact on Responses**

### **Before (Generic Responses)**
```
"Your assignment is due on August 20th at 11:59 PM."
(Ambiguous timezone - user might be confused)
```

### **After (Timezone-Aware)**
```
"Your assignment is due on August 20th at 11:59 PM in your timezone (Eastern Time)."
(Clear timezone reference - prevents confusion)
```

### **Device-Specific Formatting**
- **Mobile**: Responses optimized for readability on small screens
- **Desktop**: More detailed, structured responses
- **Tablet**: Balanced formatting

---

## **API Response Changes**

No breaking changes to API response format. The system prompt improvements are **invisible to the API** — they enhance the Copilot's reasoning internally.

**Example LLM Response** (same structure as before):
```json
{
  "type": "stream",
  "status": "Generating response...",
  "chunk": "Based on your timezone (Eastern Time)...",
  "final": true
}
```

The difference is that the Copilot now **understands your timezone** and uses it in its reasoning.

---

## **Monitoring & Debugging**

### **Check if Device Context is Captured**

```typescript
// In browser console
console.log(window.__ELORA_DEVICE_CONTEXT__);
// {
//   timezone: "America/New_York",
//   locale: "en-US", 
//   deviceType: "desktop"
// }
```

### **Enable Debug Logging**

```typescript
// In your .env file
VITE_DEBUG_DEVICE_CONTEXT=true
```

Then check the browser console for detailed logs:
```
[DeviceContext] Initialized: { timezone: "America/New_York", locale: "en-US", deviceType: "desktop" }
[DeviceContext] Updated headers: { x-timezone: "America/New_York", ... }
```

### **Check Backend MCP Health**

```bash
# Terminal
curl http://localhost:3000/api/internal/mcp/status

# Response
{
  "timestamp": "2026-08-15T10:30:00.000Z",
  "connections": {
    "workspace": { "isHealthy": true, "consecutiveFailures": 0 },
    "memory": { "isHealthy": true, "consecutiveFailures": 0 }
  }
}
```

---

## **Common Integration Patterns**

### **Pattern 1: React Hook**

```typescript
import { useEffect } from 'react';
import { initializeDeviceContext, getStoredDeviceContext } from '@/lib/deviceContext';

export function useDeviceContext() {
  useEffect(() => {
    initializeDeviceContext();
  }, []);
  
  return getStoredDeviceContext();
}

// Usage in component
function TeacherDashboard() {
  const deviceContext = useDeviceContext();
  
  return <div>Using timezone: {deviceContext?.timezone}</div>;
}
```

### **Pattern 2: Custom Fetch Hook**

```typescript
import { withDeviceContext } from '@/lib/deviceContext';

export function useLLMChat() {
  const sendMessage = async (useCase: string, messages: any[]) => {
    const [url, init] = withDeviceContext(
      `/api/llm/${useCase}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages })
      }
    );
    
    return fetch(url, init);
  };
  
  return { sendMessage };
}
```

### **Pattern 3: Axios Interceptor**

```typescript
import axios from 'axios';
import { buildDeviceContextHeaders } from '@/lib/deviceContext';

// Setup interceptor
axios.interceptors.request.use((config) => {
  const headers = buildDeviceContextHeaders();
  return {
    ...config,
    headers: { ...config.headers, ...headers }
  };
});

// All requests now include device context automatically
```

---

## **Environment Variables**

No new required environment variables. The feature works out of the box.

### **Optional Enhancements**

```bash
# Enable debug logging
DEBUG_DEVICE_CONTEXT=true

# For backend monitoring
MCP_HEALTH_CHECK_INTERVAL=30000    # milliseconds
MCP_MAX_CONSECUTIVE_FAILURES=3
MCP_RETRY_BACKOFF_MS=500
```

---

## **Troubleshooting**

### **Issue: Timezone not being sent to backend**

**Solution**: Ensure `initializeDeviceContext()` is called on app startup:
```typescript
// app.tsx or main.tsx
useEffect(() => {
  initializeDeviceContext(); // Must be called before any API calls
}, []);
```

### **Issue: "Invalid timezone format" warning**

**Solution**: Verify browser's timezone is valid IANA format. Most are, but if custom headers are added, ensure format like `America/New_York`.

### **Issue: Mobile responses too verbose**

**Solution**: Backend now detects mobile and should optimize. If not working:
1. Check browser's User-Agent is correct
2. Verify server logs show `deviceType: 'mobile'`
3. Check backend system prompt injection

### **Issue: MCP tools failing**

**Solution**: Check health status:
```bash
curl http://localhost:3000/api/internal/mcp/health
# Should return 200 OK with status: "healthy"
```

If degraded, check backend logs for connection errors.

---

## **Testing Checklist**

- [ ] Device context initialized on app startup
- [ ] `x-timezone` header sent with all API requests
- [ ] Copilot responses mention user's timezone for time-sensitive topics
- [ ] Mobile device formatting is optimized (shorter responses)
- [ ] MCP health check passing: `/api/internal/mcp/health`
- [ ] No console errors or warnings
- [ ] All existing features still working (regression test)

---

## **Performance Expectations**

- ✅ No perceptible latency increase
- ✅ Device context extraction: <2ms per request
- ✅ Reduced retry latency due to backoff strategy
- ✅ Improved MCP reliability (fewer timeouts)

---

## **Questions?**

Refer to the main implementation document:  
`BACKEND_UPGRADE_IMPLEMENTATION.md`

Or check the source files:
- Browser utility: `src/lib/deviceContext.ts`
- Server middleware: `server/middleware/deviceContext.ts`
- Connection manager: `server/lib/mcpConnectionManager.ts`
