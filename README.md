# OntoShelf

English | [日本語](README.ja.md)

An open-source platform for online gatherings that meet more than once: study groups, seminar series, regular talks. Every gathering gets its own site and AI agent, connected by a central board to **find, ask, apply, meet online, and keep minutes** in one seamless flow.

Built as an entry for [Open Agentic Web](https://github.com/cognizant-ai-labs/agentic-web) and live at https://ontoshelf.com (the demo gatherings and people are fictional).

> **Key idea — No AI cost for organizers to answer visitors, your choice of AI (or free built-in Nano) for visitors**
> - **For organizers:** Every gathering gets its own AI assistant for answering visitors, with **no AI API cost to the organizer**. (Drafting minutes from a recording is optional. It uses an OpenAI key on the server, and whoever runs the server pays for it.)
> - **For visitors:** Choose a provider, connect an OpenAI-compatible model server, or use Gemini Nano for free in supported versions of desktop Chrome.
> - **Who gets your key?** Agents run in your browser. It sends your AI key directly to the provider you select. OntoShelf and the gatherings you ask never receive it.

## What It Does

### 1. Find a Gathering
Search and browsing on the start page require no AI key and no sign-in. Ask the AI guide in your own words and it lists the gatherings that match, each with its next session, level and things to bring. The board answers questions about coming sessions from its own copy of what gatherings publish. Subjects share a single ID across languages and spellings, and search traverses broader and narrower subjects.

<img src="board/web/static/lp/find-en.webp" width="520" alt="The AI guide listing matching gatherings with Details and Apply buttons">

### 2. Pick Some and Ask Them
Ask one of the candidates, or remove the ones you do not want and ask up to four at once: what they covered before, what their public minutes say, how full the next session is. With the visitor's permission, the board's agent asks each gathering's own agent, and the page shows each answer as that gathering gave it.

The page also checks each next session against the visitor's conditions. Rules in [onto-ts](https://www.npmjs.com/package/onto-ts-core) say **fits**, **does not fit**, or **undecided**, with reasons. What a gathering has not stated stays "unknown", and the page asks the visitor what only they can tell. The rules and their tests are one Markdown file, [shared/rules/session.md](shared/rules/session.md), which you can open in [onto-ts Studio](https://www.npmjs.com/package/onto-ts-studio).

Select **See the decision diagram** on a card to see how each condition contributed to the result. On the session page, the diagram for a regular seat shows availability, the deadline and whether you have already applied. The browser draws the diagram locally. You can save it as Mermaid or SVG and download the rules and tests as Markdown.

<img src="board/web/static/lp/ask-en.webp" width="396" alt="A gathering's answer: past sessions, topics covered and a public summary">

### 3. Apply Safely in Person
Every candidate on the board—whether on a card or under a chat answer—has **Details** and **Apply** buttons. Clicking **Apply** opens a small window of the gathering's own site so you sign in with Google and confirm yourself. The AI never applies on your behalf.

- The session page shows whether you can take a regular seat and explains why. It includes the waiting list and presenter places only when the session offers them.
- Add a few words when applying (the attendee list is public only if the organizer opts in, and shows only people who were informed when they applied)
- Optional presenter slots on top of regular capacity—organizers can invite presenters by Google email (hidden from others) or leave slots open for volunteers
- Full sessions accept waiting-list applications; cancellations before the start automatically promote the next person in line
- Servers configured with a Resend key send email notifications for confirmations, waiting-list promotions, cancellations, reschedules, and called-off sessions

<img src="board/web/static/lp/apply-en.webp" width="520" alt="Small confirmation window on the gathering's own site to review and confirm an application">

### 4. Meet in the Browser and Keep Minutes
Only people who applied can enter the meeting, and only during the session window—no app install needed. Up to 30 participants appear at once, with screen sharing, background blur/replacement, ephemeral chat with file sharing (stored nowhere), and a picture-in-picture window over other tabs and apps.

<img src="shared/web/static/screens/meet-en.webp" width="600" alt="In-browser online meeting with shared slide and participants">

Only audio is recorded (announced before entry and automatically deleted after 30 days) to generate a draft of the minutes. The organizer reviews and edits the transcript and summary, chooses whether the summary is members-only or public (the full transcript is always members-only), and confirms the topics covered, so the gathering's assistant can tell visitors which session covered what.

<img src="shared/web/static/screens/draft-en.webp" width="520" alt="Draft minutes editor showing full transcript, summary, visibility, and topics covered">

### 5. Run Your Own Gathering Site
Organizers write gathering and session descriptions in Markdown using [wysimark-lite](https://www.npmjs.com/package/wysimark-lite), switching freely between WYSIWYG and raw text (attachments up to 5 MB each are stored in the server's database; raw HTML never runs). Each session can have a cover image that appears in listings, on the session page and in link previews. Each site includes its own AI assistant that answers questions about dates, seats, and past topics.

<img src="board/web/static/lp/site-en.webp" width="600" alt="A gathering's own site with organizer description and built-in AI assistant">

---

## Architecture & Privacy

OntoShelf is split into **two servers**:

| Server | What it does | Who runs it |
| --- | --- | --- |
| **Board** `board/` | AI guide, search, questions to gatherings, public catalog (`llms.txt`), subject vocabulary | An operator |
| **Gathering** [`packages/ontogather/`](packages/ontogather/README.md) | Gathering site, agent, sign-in, applications, meetings with audio recording (LiveKit), minutes (npm package) | An organizer, or an operator hosting many gatherings |

```mermaid
flowchart LR
  subgraph Browser["Visitor's Browser (AI key never leaves here)"]
    BoardAgent["Board Agent\n(Guide & Ask)"]
    GroupAgent["Group Agent\n(Q&A & Apply)"]
    BoardAgent <-->|"Past sessions, public summaries, seats\n(with permission)"| GroupAgent
  end

  BoardServer["Board Server (board/)"]
  GroupServer["Gathering Server (packages/ontogather/)"]
  LLM["AI Provider / Chrome Built-in Gemini Nano"]

  GroupServer -->|"/ontoshelf.json\n(session facts only + change ping)"| BoardServer
  Browser <--> BoardServer
  Browser <--> GroupServer
  Browser -->|"Direct request"| LLM
```

- **No organizer AI cost for visitor chat & user's choice of AI:** Agents run in the visitor's browser using either their own preferred AI key or—at zero cost—the built-in desktop Chrome model (Gemini Nano, no key needed). Organizers never pay for visitor chat/assistant usage, and API keys never reach any server. The built-in model only converts a sentence into structured fields; the page then runs the same actions and rules and replies in fixed text. (The gathering server's optional OpenAI key is used solely to help organizers: drafting a new gathering, its subjects and the minutes, and is billed to whoever runs that server.)
- **Keys stay on the board when visiting a gathering:** Opening a gathering from the board displays its site under a thin bar. Its assistant uses the AI connected on the board without ever seeing the key—the gathering site hands its request to the board, which asks the visitor once and forwards it to the provider (re-confirming after 40 requests in 30 minutes). A gathering site can only be framed by the board it is listed on.
- **Only what is public leaves a gathering:** A gathering's site publishes session facts at `/ontoshelf.json` and notifies the board on changes. The board lists only sites whose organizer chose it, and re-reads them every 10 minutes. When a visitor asks a gathering from the board, its agent hands over past sessions, seat counts, talks, and the minutes summaries the organizer made public. The page shows summaries and talks as they are; the asking model never reads them. Members, full minutes, and other summaries stay on the gathering's own site.

---

## Quick Start

**Requirements:** Node.js 24 or later.

```sh
npm install
npm run dev
```

- Board: http://localhost:3000
- Start a gathering: http://localhost:3010

Data is stored in memory and cleared on stop. Sign-in lets you pick from fictional users, and a stand-in replaces the meeting room (entry eligibility and timing checks are the real ones). To try real meetings and minutes, copy `.env.example` to `.env` and fill it in.

### Try a local LLM with an OpenAI-compatible API

Start a single model in another terminal. In Windows PowerShell, run this from the directory containing the executable.

```powershell
.\llama-server.exe -hf "empero-ai/Qwen3.8-4B-Distill-GGUF:Q4_K_M" -c 16384 --host 127.0.0.1 --port 8082
```

In **AI model settings** select **Other provider** and enter your server's base URL. Select **Refresh models** to choose a model or use **Enter ID** to type its name. Select **Save and start** to save this setup in your browser.

- HTTPS and an API key are required by default. Saving keeps the key in this browser with the selected URL and model. Changing the URL clears the key field. Allow CORS from the site origin on your server so the browser can connect directly.
- `npm run dev` sets `NODE_ENV=development`. Only this environment accepts HTTP and an empty key, including for servers on other machines. The example above uses the default development URL `http://127.0.0.1:8082/v1`.
- **Prefer ontology rules** is available under **Other provider**. It starts checked for the default development URL. When enabled, the model fills a JSON Schema form and the [assistant ontology](shared/rules/assistant.md) selects tools and coordinates requests. Uncheck it to send the conversation and tool results to a model that supports tool calls and let it choose tools and write answers.

- If port 3000 is busy, run `npm run dev -- 3200` and try “How full are the coming sessions?” on the [demo question page](http://localhost:3200/ask/ts-circle,type-night/#ai).
- Run `npm run check:local-llm` to check the real model's interpretation, tool selection and handoffs through the display step. The check simulates tool results and needs no demo sites. The regular `npm test` suite runs offline.

### Try agents with a stub
Start the stub in another terminal. In **AI model settings**, choose **Other provider**, enter `http://localhost:3999/v1` and a dummy key, then select **Refresh models** and **Save and start**. The stub calls tools in a fixed order.

```sh
node scripts/dev-model.mjs
```

### Try a Standalone Gathering Server
See [`packages/ontogather/README.md`](packages/ontogather/README.md) to run a single gathering site via `npx ontogather demo` or self-host it on your own domain.

No server? `ontogather static` turns one JSON file into a site of plain files for GitHub Pages or any static host. People apply through your own link, such as a Google Form, you meet on Meet or Zoom, and visitors can still ask about your sessions with their own AI.

---

## Development

### Screen Catalog (Storybook)

```sh
npm run storybook
```

http://localhost:6007 shows every page and component of the board and gathering site across states (full, signed out, waiting for the meeting server, etc.). Switch the language from the toolbar (English by default).

- Uses the real pages and scripts; only server responses are mocked with fictional data in `stories/` (no external network requests, no reading saved AI keys).
- Rebuilds and reloads automatically when editing `shared/`, `board/web/`, or `packages/ontogather/web/`.
- LiveKit meeting interiors (participant grid, chat, picture-in-picture) and live AI conversations do not have stories.
- `npm run build:storybook` outputs to `storybook-static/` (your static host must serve `.mjs` files as JavaScript).

### Checks & Tests

```sh
npm run check                                                             # Type check
npm test                                                                  # Unit & integration tests
npm run check:package                                                     # Pack & test ontogather in an empty folder (no publish)
npm run build && npm run check:site -- <copy of agentic-web> [Chrome path] # Contest verification (uses stub model, no cost)
```

`check:site` runs the contest's verification against the start page, asking page, and two gathering sites at once.

### Repository Layout

| Path | Description |
| --- | --- |
| `board/` | The board server and frontend |
| `packages/ontogather/` | The gathering npm package; `livekit/` contains the meeting server setup ([steps](packages/ontogather/livekit/README.md)) |
| `shared/` | Shared code built into both servers: fact types & validation, rules, [vocabulary](shared/vocab/README.md), storage, sign-in, page shell |
| `stories/` & `.storybook/` | Screens and components catalog (Storybook) |
| `vendor/agentic/` | Unmodified reference runtime from Open Agentic Web |
| `infra/cloud/` | Google Cloud deployment for the board and multi-group host |
| [`docs/`](docs/index.md) | System wiki (Japanese) covering architecture, data models, flows, and APIs |

<details>
<summary>Language, Visual Design, and Design Decisions</summary>

#### Language
- Pages open in English by default. Clicking "日本語" in the header switches to Japanese and remembers the choice in a cookie; links between the board and gatherings preserve it. `?lang=ja` also works.
- Every UI string is written in English and Japanese together (`say`, `HttpError`, `Words`); missing either fails type checking. Organizer-written text is never translated.
- The chat widget comes from the English-only reference runtime; `shared/web/chat-ja.ts` translates it from the outside, and `tests/chat.test.ts` catches stale translations when the runtime changes.

#### Visual Design
- Black on white with a single highlighter colour: yellow for the board, and a deterministic per-group colour derived from its ID (`shared/tone.ts`) shared across the gathering's site and the asking page.
- Single stylesheet (`shared/web/static/styles.css`); the chat widget is styled purely via CSS without modifying its code.
- Headings use Gabarito and body text uses Hanken Grotesk (both SIL OFL 1.1), copied to `dist/assets/fonts/` during build with no external font requests. Japanese text uses system fonts.

#### Design Decisions
- A gathering's members are its organizer and everyone who has applied to any of its sessions.
- A session without a capacity or closing time accepts no applications.
- The board has no seat counts, since they change with every application. Only each gathering knows them: ask it, or open its site.
- A site that does not respond for a day drops out of search until it responds again. A site taken down by the operator stays unlisted until restored.
- The board and gathering servers each run on a single machine.
- Organizers can delete individual sessions or an entire gathering. When a gathering is deleted, only its address and owner ID are retained so the board drops it and no one else can claim the address. Recordings are deleted after 30 days like all others.
- Organizer-written text is displayed on the page only and never passed to agents or other sites.

</details>

---

## Deployment (Google Cloud)

`infra/cloud/` powers https://ontoshelf.com (incurs cloud costs; the database has deletion protection). A single VM runs both servers.

1. Create a Google OAuth client and register `<origin>/auth/google` for both the board and the gathering server as redirect URIs.
2. Copy `infra/cloud/app.env.example` to `infra/cloud/app.env` and fill it in (git-ignored; stored as the `ontoshelf-env` secret).
3. Run `bash infra/cloud/deploy.sh <project id>`. It provisions the registry, image, config, and VM in order, prompting via Terraform before applying changes. Recordings expire after 30 days (`recording_days`); minutes stay.
4. Point the board host, gathering server host, and its wildcard (`board.example.com`, `groups.example.com`, `*.groups.example.com`) to the printed IP address.

To deploy updates, commit your changes and re-run step 3 (the VM restarts with a few minutes of downtime). Keep a backup of `infra/cloud/terraform.tfstate`, as it is git-ignored.

- **Self-hosted meeting server:** Set `RECORDING_BUCKET` to the `recording_bucket` output and place a key for `recorder_account` at `livekit/keys/recorder.json` (this key can only upload recordings).
- **Demo seed data:** Demo sessions are dated from the first start and span 6–8 weeks. **Open Room** creates a new always-open session every day. Sessions added to `packages/ontogather/server/seed.ts` are appended one week apart on the next deployment without altering existing sessions.

## License

[Apache-2.0](LICENSE)
