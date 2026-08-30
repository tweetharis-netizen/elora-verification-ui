# Cloudflare Edge Security & "Server" Header Suppression Guide

This guide details how to eliminate the `Server: cloudflare` header and prevent infrastructure fingerprinting across our production domain (`e-lora.dev` / `www.e-lora.dev`).

---

## Method 1: Cloudflare Transform Rules (Recommended — Free & No Code)

Cloudflare natively allows stripping HTTP response headers at the edge via **Transform Rules**.

### Steps:
1. Log in to the [Cloudflare Dashboard](https://dash.cloudflare.com/).
2. Select your domain (`e-lora.dev`).
3. In the left navigation, navigate to **Rules** → **Transform Rules**.
4. Select the **Modify Response Header** tab.
5. Click **Create Rule**.
6. Configure the rule:
   - **Rule name**: `Strip Server & Fingerprint Headers`
   - **When incoming requests match...**: Select **All incoming requests** (or Expression: `true`).
   - **Modify response headers**:
     - Action: **Remove** | Header name: `Server`
     - Action: **Remove** | Header name: `server`
     - Action: **Remove** | Header name: `X-Powered-By`
     - Action: **Remove** | Header name: `x-powered-by`
     - Action: **Remove** | Header name: `x-render-origin-server`
     - Action: **Remove** | Header name: `x-vercel-id`
7. Click **Deploy**.

*Changes take effect immediately across all edge nodes worldwide.*

---

## Method 2: Cloudflare Edge Worker / Snippet

If your zone uses Cloudflare Workers or Edge Snippets, deploy the included script in `cloudflare/edge-worker.js`:

```bash
# Using Wrangler (optional)
npx wrangler deploy cloudflare/edge-worker.js --name strip-server-headers
```

Or paste the contents of [`cloudflare/edge-worker.js`](./edge-worker.js) into Cloudflare Dashboard → **Workers & Pages** → **Create Application**.

---

## Verification

After applying either method, test with `curl`:
```bash
curl -I https://e-lora.dev/
```

Confirm that:
- `Server` header is completely absent (or custom).
- `X-Powered-By` is absent.
- `Permissions-Policy` is present with restrictive policy.
- `Strict-Transport-Security`, `X-Content-Type-Options: nosniff`, and `X-Frame-Options: SAMEORIGIN` are present.
