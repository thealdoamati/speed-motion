# Security

**Status:** ready to use and test **on your own computer**. **Do not publish it as a service** before the "Before production" list.

## Keys
- Only in the root `.env` (outside Git), read only by the API. Never in code, in chats with agents or in the browser.
- Nothing secret with the `VITE_` prefix: Vite puts those variables into the JavaScript sent to the browser.
- One key per project and environment, with a spending limit in the provider console. Leaked: revoke it and create another.
- Prompts hold no secrets: treat `system` as something the person may end up reading.

## What the API already does (`apps/api/src/security.ts`, tests in `security.test.ts`)
| Risk | Barrier |
|---|---|
| Another site using the API through the browser | checks `Origin`; no CORS |
| An outside domain pointed at 127.0.0.1 | checks `Host` |
| Other devices on the network | listens only on `127.0.0.1` (Docker too) |
| A file that becomes a page and runs code | only image, SVG, audio and font; served with `nosniff` and CSP `sandbox` |
| A malformed request taking the server down | every error is handled; 400 without details |
| A hostile page freezing the site reader | the parsing is interrupted after 2 seconds per step (`bounded` in `site.ts`) |
| The site field used to reach the internal network | public addresses only, checked again at connection time and on every redirect |
| Giant upload | 100 MB per file (`MAX_UPLOAD_MB`), 10 MB per project, 100 KB per AI request |
| Runaway AI spending | 20 requests per minute (`AI_REQUESTS_PER_MINUTE`) and a token ceiling per answer |

## Prompt injection
No prompt can fully prevent it. The defense is **the AI having no power to cause damage**, and code checking everything.

| Rule | Where |
|---|---|
| The AI only picks tools that change the video. No files, network, database, code or messaging | `packages/ai/src/tools.ts` |
| Every call is checked: known tool, exact parameters, ranges, hex color, short text without invisible characters, at most 20 per answer | `packages/ai/src/check.ts` |
| The script goes through `validate()`; the logo (SVG) and brand never come from the AI | `video/plan.ts` |
| The on screen confirmation is written by code, so the person sees what really changed and can undo it | `ai/apply.ts` |
| Data is not an order: stated in the prompts; request and history are cut at 600 characters | `packages/ai/src/prompts/` |
| AI text is shown as plain text (never HTML) and drawn on the canvas | Create screen |

**If the AI ever gets more power** (reading reference files, searching logos, publishing), the risk changes level:
- Outside content is read by a call without tools that only returns data in a fixed format; the one that acts never sees the raw text.
- An address given by the person is fetched only by the server, blocking internal addresses (SSRF). The name is checked again at connection time (`publicLookup` in `apps/api/src/site.ts`), so a domain cannot switch IPs midway.
- Any action leaving the video (sending, publishing, paying, deleting a project) asks for confirmation on screen.
- Never render remote links or images written by the AI: the address can carry data out.

## Before production
Each item is mandatory.
1. Login, with each person seeing only their own projects and files (today everything is shared).
2. Per person request limit and daily AI spending ceiling, on the server.
3. HTTPS, with `ALLOWED_HOSTS` and `ALLOWED_ORIGINS` filled in, and CSP headers on the site.
4. Real Postgres and storage passwords, not the `docker-compose.yml` defaults.
5. Verify uploaded file contents (not only the declared type) and set a per person quota.
6. Usage logs without keys or request text, and a privacy notice (requests go to the AI provider; voice uses the browser service).
7. Keep dependencies updated (`pnpm audit`).
