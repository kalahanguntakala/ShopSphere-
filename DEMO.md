# Refund Copilot — Loom Walkthrough Script (7–10 min)

A word-for-word teleprompter. **[SCREEN]** = what's visible, **[DO]** = action,
**[SAY]** = narration. Target ~9 minutes. Submit refunds **one at a time, ~20–30s apart**
(Groq free tier ≈ 8k tokens/min on this model). If a limit is hit, the UI shows a clear
"rate limit reached" banner + toast.

---

## Pre-flight (before recording)
- App open at **http://localhost:3000** (Customer tab showing).
- Editor open with these files in tabs: `server/agent.ts`, `server/_core/llm.ts`,
  `server/voice-router.ts`, `server/refund-router.ts`, `drizzle/schema.ts`.
- Mic permission granted (so it doesn't prompt on camera).
- Loom: **screen + mic + camera bubble**. Close noisy browser tabs.
- Demo accounts you'll use:
  - `karen.thomas@email.com` → **Smart Watch Series 5** (recent electronics) → approve
  - `frank.miller@email.com` → **Travel Backpack** (recent) → partial approve
  - `frank.miller@email.com` → **Digital Camera 4K** (electronics, ~20 days) → DENY

---

## NODE 1 — Intro & architecture (0:00 – 0:45)

[SCREEN] Customer page.
[SAY] "Hi — this is **Refund Copilot**, an AI customer-support agent that decides
e-commerce refunds. A customer submits a refund request in plain language or by voice,
and an LLM agent on **Groq** validates it against a strict policy by calling tools, then
approves, partially approves, or denies it — and holds the line on policy violations.
It's one page with two views: the **customer** request flow, and an **admin dashboard**
with the agent's real-time reasoning. Stack is React, tRPC, Drizzle on MySQL, and Groq's
Groq for reasoning plus Whisper for voice. Let me show it."

---

## NODE 2 — Standard refund → APPROVED (0:45 – 2:15)

[DO] In **Email**, type `karen.thomas@email.com`. Pause — point at the **Your Orders**
card that appears on the right.
[SAY] "As soon as I enter the email, it pulls this customer's order history from the CRM."

[DO] Open **Select Order** → choose **Smart Watch Series 5**.
[DO] **Reason**: "The smart watch screen flickers intermittently." **Condition**: Like New.
[DO] Click **Submit Refund Request**. Let the button show "Processing…".
[SAY] "Now the agent runs: it verifies the customer, checks the return window, confirms
the category is returnable, scores the product condition, and reviews the customer's
refund history — each as a separate tool call."

[SCREEN] Green **Refund Approved · 100% refund** card appears.
[SAY] "Approved — full refund. It's within the window, returnable, and like-new condition
qualifies for 100%. Notice the decision comes back in about a second — that's Groq."

---

## NODE 3 — Partial refund (2:15 – 3:00)

[DO] Change email to `frank.miller@email.com` → order **Travel Backpack** → reason
"A strap seam came loose after light use." → Condition **Good** → Submit.
[SCREEN] Green card, **90% refund**.
[SAY] "Same flow, different outcome — 'Good' condition maps to a 90% partial refund. The
policy supports tiered refunds by condition: 100, 90, 75, 50 percent."

---

## NODE 4 — Edge case: holding the line → DENIED (3:00 – 4:30)

[SAY] "Now the important one — an edge case where the agent has to **hold the line**."
[DO] Email `frank.miller@email.com` → order **Digital Camera 4K** → reason
"The camera lens is defective and scratched — it arrived damaged." → Condition **Good** →
Submit.
[SAY] "This camera is electronics, ordered about 20 days ago. Electronics have a tighter
**15-day** window. And watch — the customer is claiming it's defective, which normally
pushes toward approval…"

[SCREEN] Red **Refund Denied** card.
[DO] Read the reasoning line aloud.
[SAY] "Denied. The message says *'Policy guard: exceeds the 15-day return window for
Electronics.'* This is key: the model's judgment is **advisory** — a deterministic policy
guard re-checks the tool results and **overrides** any approval that breaks a hard rule.
So the agent can't be talked into an out-of-policy refund, even with a sympathetic story.
That's the 'holding the line' behavior."

---

## NODE 5 — Voice (4:30 – 5:30)

[DO] Set email `karen.thomas@email.com`, pick an order.
[DO] Click **Start Voice Input**. Point at the red **"Listening…"** banner.
[SAY] "Voice is wired to Groq's Whisper model. The UI shows it's recording…"
[DO] Speak: "The watch stopped charging after two days and I'd like a refund." Click
**Stop Recording**. Point at the green **"Transcribing…"** banner.
[SAY] "…it uploads the audio, transcribes it, and drops the text straight into the reason
field." [DO] Submit → show the decision.

---

## NODE 6 — Admin dashboard & reasoning logs (5:30 – 7:15)

[DO] Click the **Admin** toggle (top-right).
[SAY] "This is the support-team view."
[DO] Point at the four **stat cards**.
[SAY] "Live counts — total, approved, denied, pending — polling every few seconds."
[DO] Click **Denied** card.
[SAY] "Each card is also a filter — now the table shows only denied requests." [DO] Click
**clear filter**.
[DO] Point at the **Decisions breakdown** donut.
[SAY] "A live breakdown of outcomes."
[DO] In the table, point at the **Submitted** column and the **CSV** button.
[SAY] "Relative timestamps, and decisions export to CSV for audit."

[DO] Click **View** on the **denied camera** request → it opens **Request Details**.
[SAY] "Here's the full agent reasoning trace, persisted per request." [DO] Scroll the log
cards.
[SAY] "Each tool call — return-window check, category, condition, customer history — with
its result shown as these readable pills, and the raw tool input/output one click away
under here." [DO] Expand a **raw input / output** toggle, then collapse it.
[DO] Scroll to the red **Policy guard override** card.
[SAY] "And this red entry is the guard catching the model's approval and enforcing the
denial — the same 'holding the line' moment, now visible in the logs."

---

## NODE 7 — Code tour (7:15 – 9:00)

[DO] Switch to editor → `server/agent.ts`.
[SAY] "The agent loop. We build a system prompt from the stored policy, then loop calling
Groq with four tools" [DO] point at the tool `switch` "— return window, category,
condition, customer history. Each call and result is written to the database for the
admin trace."
[DO] Scroll to the guard block.
[SAY] "After the model answers, this **defensive guard** re-reads the deterministic tool
outputs — a window or category violation always denies, regardless of what the model
concluded. That's what makes policy enforcement reliable rather than 'hope the LLM got it
right.'"

[DO] Open `server/_core/llm.ts` → `fetchWithBackoff`.
[SAY] "This is failure and retry handling — the LLM client retries rate-limit and server
errors with exponential backoff and honors Retry-After. And every tool call is wrapped in
try/catch, so a tool error is fed back to the model instead of crashing the request."

[DO] Open `server/voice-router.ts`.
[SAY] "Voice: the recorded audio is posted to Groq's Whisper transcription endpoint —
same gateway, just the audio route."

[DO] Open `drizzle/schema.ts`.
[SAY] "And the data model — customers, products, orders, the refund policy, refund
requests, and the agent-logs table that powers the reasoning view. The LLM gateway is
OpenAI-compatible, so swapping Groq for another provider is one env var."

---

## NODE 8 — Wrap (9:00 – 9:30)

[SAY] "To recap: a real agent loop calling policy tools on Groq, a deterministic guard
that holds the line, voice via Whisper, and an admin dashboard with the full reasoning
trace. The README has setup instructions, this demo script, and a section on the
failure/retry handling. Repo link is in the description. Thanks for watching!"

---

### If something rate-limits mid-demo
Groq free tier ≈ 8k tokens/min on this model. The UI shows a clear amber "rate limit
reached" banner + toast — just wait ~15–20s and resubmit. Submitting one at a time
(~20–30s apart) avoids it.
