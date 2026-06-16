# Refund Copilot — AI Customer Support Agent

A full-stack web app where an AI agent **processes or denies refund requests** by
reasoning over a strict policy and dynamically calling validation tools. It ships with
a customer-facing request UI (text **and voice**), and an **admin dashboard** that shows
each request's status plus the agent's step-by-step reasoning logs in near real time.

The LLM runs on **Groq** (`openai/gpt-oss-120b` for the agent, Whisper Large v3 for voice) via an
OpenAI-compatible gateway — swappable with a single env var.

---

## Architecture

```
client/                 React + Vite + Tailwind + shadcn/ui
  pages/CustomerChat     refund request form + 🎤 voice input + decision card
  pages/AdminDashboard   live request table, stats, per-request reasoning logs
server/
  agent.ts               raw function-calling agent loop + defensive policy guard
  refund-router.ts       tRPC: submitRequest, getPolicy, getCustomerOrders, admin*
  voice-router.ts        tRPC: transcribe (audio → Groq Whisper)
  db.ts                  Drizzle queries (customers, orders, refund requests, agent logs)
  _core/llm.ts           OpenAI-compatible LLM client (pointed at Groq)
  _core/voiceTranscription.ts  Whisper transcription helper
drizzle/schema.ts        MySQL schema: users, customers, products, orders,
                         refundPolicy, refundRequests, agentLogs
seed-db.mjs              seeds 15 customers, 15 products, ~55 orders, the policy
```

**Agent loop** (`server/agent.ts`): builds a system prompt from the stored policy, then
loops (up to 5 iterations) calling Groq with four tools —
`validate_return_window`, `validate_product_category`, `validate_product_condition`,
`check_customer_history`. Each tool call + result + reasoning is written to the
`agentLogs` table, which the admin dashboard reads. A final **defensive policy guard**
re-checks the deterministic tool outputs and overrides any approval that violates a hard
rule (window exceeded / non-returnable category) — so a lenient or mistaken LLM can never
approve an ineligible refund ("holding the line").

**Policy** (condition-based partial refunds): 30-day return window (Electronics 15 days,
Digital Products non-returnable); refund % by condition — unopened/like-new 100%, good
90%, fair 75%, poor 50%; defective items full refund.

---

## Run it locally

Prereqs: **Node 20+**, **pnpm**, **Docker** (for MySQL).

```bash
# 1. Install deps
pnpm install

# 2. Start MySQL (Docker)
docker run -d --name refund-mysql \
  -e MYSQL_ROOT_PASSWORD=refundpass -e MYSQL_DATABASE=refunds \
  -p 3307:3306 mysql:8

# 3. Create your .env from the template, then add your Groq key
cp .env.example .env
#    Then set BUILT_IN_FORGE_API_KEY=<your-groq-key> in .env.
#    Sensible defaults are pre-filled for the rest:
#      DATABASE_URL=mysql://root:refundpass@127.0.0.1:3307/refunds
#      BUILT_IN_FORGE_API_URL=https://api.groq.com/openai
#      BUILT_IN_FORGE_API_KEY_BACKUP=   (optional 2nd key; used on rate-limit)
#      LLM_MODEL=openai/gpt-oss-120b
#      WHISPER_MODEL=whisper-large-v3
#      DEV_FAKE_AUTH=1

# 4. Create schema + seed data
grep -v 'statement-breakpoint' drizzle/0001_quiet_quicksilver.sql \
  | docker exec -i refund-mysql mysql -uroot -prefundpass refunds
node --env-file=.env seed-db.mjs    # or: export DATABASE_URL=... && node seed-db.mjs

# 5. Run
pnpm dev
```

Open **http://localhost:3000**:
- `/chat` — customer refund request (text + voice)
- `/admin` — admin dashboard (requests, stats, agent reasoning logs)

> **Auth:** the app was generated on the Manus platform and normally authenticates via
> Manus OAuth. Off-platform, `DEV_FAKE_AUTH=1` injects a local admin so the admin
> dashboard works without an OAuth provider. Disable in production.

---

## Demo scenarios

On `/chat`, enter the customer email, pick the order from the dropdown, choose a
condition + reason, and submit. Suggested cases:

| Email | Order | Condition | Expected |
|---|---|---|---|
| `karen.thomas@email.com` | recent electronics (#40) | like_new | ✅ Approved 100% |
| `frank.miller@email.com` | recent accessory (#21) | good | ✅ Approved 90% |
| `alice.johnson@email.com` | electronics ~20 days (#2) | good | ⛔ Denied — past 15-day electronics window |
| `iris.taylor@email.com` | electronics ~45 days (#29) | good | ⛔ Denied — outside 30-day window |

(Exact order numbers appear in the dropdown after entering the email.) Then open `/admin`,
click **View** on a request to see the full tool-by-tool reasoning trace.

**Voice:** click *Start Voice Input*, speak your reason, stop — it's transcribed by Groq
Whisper into the reason field.

> The app is a single page (`/`) with a **Customer / Admin** toggle in the top bar — no
> route navigation needed. (`/chat` and `/admin` still work as deep links.)

---

## Demo script (walkthrough)

A ~8-minute path that exercises every requirement:

1. **Standard refund (approve).** Customer tab → `frank.miller@email.com` → pick a recent
   order (e.g. the backpack) → reason → condition **Like New** → Submit → green
   **Approved 100%** card. The agent verified identity, window, category, condition, and
   customer history before approving.

2. **Edge case — "holding the line" (deny).** Same email → **Digital Camera** (electronics,
   ~20 days old) → reason *"the camera lens is defective and scratched"* → Submit. Result:
   red **Denied** card —
   *"[Policy guard] Refund denied on a hard policy rule: …exceeds the 15-day return window
   for Electronics."* Even though the customer claims it's defective and the model leans
   toward approving, the **defensive guard enforces the window** — no exceptions.

3. **Voice.** Customer tab → 🎤 *Start Voice Input* → speak the reason → stop → it's
   transcribed by Groq Whisper into the reason field → Submit.

4. **Reasoning logs.** Admin tab → live stats + requests table → **View** on the denied
   camera request → the **Request Details** view shows every tool call
   (`validate_return_window` → `validate_product_category` → `validate_product_condition`
   → `check_customer_history`) with its input/output/reasoning, plus the
   **`policy_guard_override`** entry. All persisted per request in the `agentLogs` table.

---

## Failure & retry handling

- **LLM retries with backoff** — `server/_core/llm.ts` → `fetchWithBackoff()` retries
  rate-limit (429) and server (5xx) responses with equal-jitter exponential backoff,
  honoring `Retry-After`. This keeps the agent resilient to Groq free-tier rate limits.
- **Defensive policy guard** — `server/agent.ts` re-reads the deterministic tool outputs
  after the model answers; a return-window or non-returnable-category violation **always
  denies**, overriding a lenient or mistaken LLM. The override is written to `agentLogs`
  as `policy_guard_override` (visible in the admin reasoning trace) and shown to the
  customer. The decision can never be left `pending`.
- **Tool errors are fed back, not fatal** — each tool call in the agent loop is wrapped in
  try/catch; on failure the error is returned to the model as a tool result so it can
  recover within the loop instead of crashing the request.
- **Robust intent parsing** — the final decision is detected by word stem
  (`approv` / `den…`) rather than exact-string match, so phrasings like "approving" /
  "approval" are not misread.

---

## Swapping the LLM provider

The agent and voice both call an OpenAI-compatible gateway defined by
`BUILT_IN_FORGE_API_URL` + `BUILT_IN_FORGE_API_KEY`. To use a different provider, change
those two values (and `LLM_MODEL` / `WHISPER_MODEL`). Examples:

- **Groq** (default): `https://api.groq.com/openai`, `openai/gpt-oss-120b`
- **OpenAI**: `https://api.openai.com`, `gpt-4o-mini`, `whisper-1`

Set `BUILT_IN_FORGE_API_KEY_BACKUP` to a second key — on a rate-limit (429) the agent
fails over to it automatically. On Groq's free tier, the per-day token limit is
per-model, so picking a model with fresh budget is the easiest way to avoid limits. If a
limit is hit, the customer UI shows a clear "rate limit reached" banner + toast.

---

## Notes

- Refund decisions and agent logs are persisted to MySQL; the admin dashboard polls every
  4s for near-real-time updates.
- The defensive guard makes policy enforcement deterministic regardless of LLM behavior.
- Originally scaffolded on the Manus platform; adapted here to run fully self-hosted with
  Docker MySQL and Groq.
