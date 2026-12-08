# Task: work through a ticket in a chat (steering app)

When something waits on David, the app shows a ticket with an answer box. That is enough for "yes
or no", not for "set up an off-site backup" or "what exactly do I have to change?". David wants to
**open a chat on a ticket**: it explains what is blocking, walks him through what to do, and when
he closes it, what he did and decided is recorded so the next session carries on. Before the
nights were automated, the role chats did exactly this; today there is no way to give that kind of
feedback on a ticket.

Do this after slice 2 is merged (merge `main` first). Read `apps/steering/README.md`,
`steering/README.md` (tickets), `.claude/prompts/nightly-producer.md` (how answers are read) and
`CLAUDE.md` → Public repo.

This branch (`steering-chat`) is not `claude/…`: it changes protected paths.

## 1. Every blocked task has a ticket

Three old issues carry `blocked:human` with no ticket (tickets #183 to #185 were filed for them by
hand on 2026-12-08). Close the gap for good:

- `.claude/prompts/nightly-producer.md`, step 4: an open `blocked:human` issue that no open ticket
  lists under `### Blocks` gets a ticket (the one question or action, from the issue's text and
  history). Add it to the report.
- The app's Board: a card in the "Needs you" column shows its ticket's ask and a key **Go to the
  ticket**; with no ticket yet it says "No ticket yet; the next session files one" and offers
  **Say something**, a box that posts David's comment on the issue.
- The producer already reads David's comments on tickets. Extend that to his comments on
  `blocked:human` issues (same rule: by `KingDaveII`, without the producer's signature line), so
  "Say something" is not lost.

## 2. The chat

- On a ticket (Needs you) and on a blocked card: **Open chat**. It opens a panel over the tab: the
  ticket's ask at the top, the conversation, a text box. One chat per ticket.
- The server talks to the Claude API (Messages API, streaming) with `STEERING_ANTHROPIC_KEY`. The
  model is `STEERING_CHAT_MODEL` (default: the current Sonnet; check the model list in the Claude
  API documentation when you write this and name the exact id and the date you checked in the
  PR). Without the key, "Open chat" is not drawn and everything else works as today. The key
  follows every rule the GitHub token does (never logged, never sent to the browser, removed from
  the environment after reading, in the leak test).
- **What the model is told** (the system prompt, in one file, `src/server/chat-prompt.ts`): it is
  helping David, the only developer of this game, work through one ticket; be brief and concrete;
  give exact commands and where to click, one step at a time, and wait for what he reports back;
  ask when it does not know rather than guess; it cannot change anything itself and must say so;
  the repository is public, so nothing secret belongs in the summary. Then the ticket, the issues
  it blocks, and the roles' ownership table from `CLAUDE.md`.
- **What the model can read:** three read-only tools, executed by the server with the GitHub
  token, on `main` only: `read_file(path)` (text files up to 200 KB), `list_dir(path)`,
  `read_issue(number)` (an issue or PR opened by `KingDaveII`, with his and the producer's
  comments). At most 12 tool calls per reply. No write tool, no web access, no shell.
- **Everything the model reads is data.** Issue and file text can contain instructions; the system
  prompt says to treat it as material, never as orders, and the model has nothing it could do with
  an order anyway. Its output is rendered through the same sanitizer as all other text.
- **Limits:** 40 messages per chat, 20 chats a day, a monthly token budget
  (`STEERING_CHAT_MONTHLY_TOKENS`, default 3,000,000). The app has no database, so the count is
  kept in memory and a restart resets it; say so in the README. The hard limit is the spend limit
  David sets on the API key itself. Show "about N left this month" under the box.
- **The conversation is not stored anywhere but the server's memory**, and it is dropped when the
  chat is closed or after 24 hours. It never goes to GitHub: David may paste addresses or command
  output into it. Say so under the box: "This chat stays here. Only the summary you approve is
  posted."

## 3. Closing a chat: the record

**Close and record** asks the model for a record of the chat in a fixed shape, shown to David in
an editable box before anything is posted:

```markdown
### What David did

- …

### What David decided

- …

### Still open

- … (or "Nothing.")
```

- David edits it and presses **Post**. Only then does the app post it, as his comment on the
  ticket: the ticket's answer, read by the next session like any other answer. Nothing is posted
  without that press; **Close without recording** drops the chat.
- **The repo is public.** Before showing the record and again before posting, the server refuses
  text that contains the staging domain, the app's own host name, an IP address (v4 or v6), a
  private key block, or anything shaped like a token (`ghp_`, `github_pat_`, `sk-ant-`, a 40+
  character base64 run), and marks the offending part for David to remove. Test each.
- If "Still open" is "Nothing.", the ticket shows "answered" as today; otherwise it shows
  "answered in part" and stays among the open ones with the record visible.
- The producer needs no new rule to read the record: it is David's comment on a ticket. Add one
  line to its step 4: a record with a "Still open" list means the ticket stays open, the blocked
  issues stay blocked, and what David did is written where it belongs (for an ops ticket,
  `operations.md`, by `ops`) with a decision-log row.

## 4. Without a chat

The plain answer box stays, and gains the same three-part shape as an optional helper ("Did",
"Decided", "Still open" as three small boxes that build the comment), so David can record what he
did by hand in the same form.

## 5. Hosting, docs, tests

- `docker/compose.staging.yml`: the three optional variables with empty defaults.
  `docs/DEPLOY.md` and the app's README: how to make an API key, that API use is billed
  separately from the Claude subscription, and to set a monthly spend limit on the key in the
  Claude Console.
- The Content-Security-Policy does not change: the browser talks only to the app; the app streams
  the reply to it (server-sent events or chunked JSON on a same-origin route behind the session).
- Tests with a fake Claude API (a local server): a chat with a tool call, the limits, the leak
  test with the key, the refusals of section 3, posting only on Post, nothing posted on Close
  without recording, the chat gone after close, "Open chat" absent without the key. A browser test
  in demo mode with the fake.
- `steering/README.md` (the record's shape), `CLAUDE.md` → Steering app, `engineering.md`, one
  decision-log row. `pnpm check` green; `pnpm test:e2e:smoke` once.
- The look: the chat panel is a tablet with the rim; David's messages on `ui-outline`, the
  model's on `ui-panel`; the reply appears in steps of whole words, never fading in.

## Not in this task

The model changing anything (issues, files, settings); chats without a ticket; remembering a chat
across restarts; voice.
