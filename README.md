# Apple Interiors WhatsApp Manager

Private internal WhatsApp communication, marketing, and automation platform for **Apple Interiors Hyderabad** (`whatsapp.appleinteriors.in`).

- **WhatsApp Number**: `+91 96039 60337`
- **Phone Number ID**: `1106654362528252`
- **WhatsApp Business Account ID**: `1260734152705882`
- **Meta App ID**: `1111352711538064`
- **Graph API Version**: `v25.0`

## Tech Stack
- **Frontend & API**: Next.js 16 (App Router), TypeScript, Tailwind CSS, Lucide Icons, TanStack Query, React Flow (`@xyflow/react`), Recharts
- **Database, Auth, Realtime, Storage**: Supabase PostgreSQL (with strict RLS), Supabase Auth (invite-only), Supabase Realtime, Supabase Storage (`whatsapp-media` private bucket)
- **Durable Background Jobs**: Trigger.dev (`src/trigger/campaign-dispatch.ts`, `src/trigger/automation-step.ts`)
- **Testing**: Vitest

## Local Setup
1. Copy `.env.example` to `.env.local` and fill in your Supabase, Meta WhatsApp Cloud API, CRM, and Trigger.dev credentials.
2. Install dependencies:
   ```bash
   npm install
   ```
3. Run database migrations in your dedicated Supabase project (separate from Apple Interiors Manager CRM):
   - Apply `supabase/migrations/0001_initial_schema.sql`
   - Apply `supabase/migrations/0002_rls_policies.sql`
   - Apply `supabase/migrations/0003_seed_defaults.sql`
4. Create the first `SUPER_ADMIN` employee in Supabase Auth, then insert their `profiles` and `user_roles` (`SUPER_ADMIN`) rows.
5. Start the development server:
   ```bash
   npm run dev
   ```
   Set `DEMO_MODE=true` in `.env.local` if you want to test outbound messaging UI without sending live Meta API messages.

## Vercel Deployment
1. Push the repository to GitHub and import into Vercel.
2. Add all environment variables from `.env.example` in Vercel Project Settings (keep `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_APP_SECRET`, `SUPABASE_SERVICE_ROLE_KEY`, `CRM_API_KEY`, and `TRIGGER_SECRET_KEY` server-only).
3. Configure custom domain `whatsapp.appleinteriors.in`.

## Trigger.dev Setup
1. Create a Trigger.dev project matching `trigger.config.ts`.
2. Deploy background tasks:
   ```bash
   npx trigger.dev@latest deploy
   ```

## Meta Webhook Configuration & Safe Migration
- **New Callback URL**: `https://whatsapp.appleinteriors.in/api/webhooks/whatsapp`
- **Verify Token**: Must match `WHATSAPP_WEBHOOK_VERIFY_TOKEN`.
- **Signature Verification**: Validated via `X-Hub-Signature-256` against `WHATSAPP_APP_SECRET`.
- **Existing Webhook**: `https://appleinteriors.in/api/whatsapp-webhook` is **not** modified or removed. Verify whether any existing integration relies on it before switching or forwarding webhook events.
- **Coexistence (`smb_message_echoes`, `smb_app_state_sync`, `history`)**: Supported in `/api/webhooks/whatsapp` when enabled on the Meta WABA. Do not deregister or reconnect the production number solely to fetch historical messages.

## CRM Integration (`https://app.appleinteriors.in`)
- Uses `CRM_BASE_URL` and `CRM_API_KEY` (`x-api-key` + `Authorization: Bearer`).
- Inbound CRM webhook endpoint: `POST /api/crm/webhook`.
- Includes idempotency keys, sync loop prevention (`x-integration-source: whatsapp-manager`), and synchronization logs in `/crm`.

## Security & Testing Checklists
- [x] Public signups disabled; employee accounts managed by `SUPER_ADMIN`
- [x] Server-side RBAC + Supabase RLS on all tables
- [x] Server-side 24-hour customer service window enforcement
- [x] Raw-body HMAC-SHA256 webhook signature verification
- [x] Opt-out keyword suppression (`STOP`, `UNSUBSCRIBE`, etc.)
- [x] Private media bucket (`whatsapp-media`) with signed URLs
- [x] Redacted credential status in Settings and Audit Logs
- Run tests: `npm test`
- Run typecheck: `npm run typecheck`
- Run lint: `npm run lint`
- Run production build: `npm run build`
