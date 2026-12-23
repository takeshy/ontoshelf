# OntoShelf

English | [日本語](README.ja.md)

Every study group gets its own site and its own agent. A board helps people find groups and compare them, and the path goes on from there: applying, meeting online, and keeping the minutes. An entry for [Open Agentic Web](https://github.com/cognizant-ai-labs/agentic-web), live at https://ontoshelf.com. The demo groups and people are fictional.

There are two servers.

| | What it does | Who runs it |
| --- | --- | --- |
| **Study group** [`packages/ontoshelf`](packages/ontoshelf/README.md) | The group's site and agent, sign-in, applications, meetings with sound recording (LiveKit), minutes. An npm package | The organizer, or an operator for many groups at once |
| **Board** `board` | The guide, search, comparison, the public catalog (`llms.txt`), the vocabulary of subjects | An operator |

- **Listing:** A group's site publishes the facts of its sessions at `/ontoshelf.json` and tells the board when they change. The board reads them, and lists only sites whose organizer chose this board. It also reads them again every 10 minutes. Members, minutes and the organizer's own descriptions are never passed on.
- **Finding:** The search and the list on the start page need no AI key and no sign-in. The AI guide picks up to three of the listed sessions. A subject has one ID in every language and spelling, and the search follows broader and narrower subjects.
- **Comparing:** With the visitor's permission, the agent on the comparison page asks each group's agent. Only typed facts pass between them, inside the browser. Rules in [onto-ts](https://www.npmjs.com/package/onto-ts-core) then decide "fits", "does not fit" or "undecided", and give the reasons.
- **Visiting:** A group opened from the board appears as its own site under a thin bar. Its assistant uses the AI connected on the board. The key stays there: the site hands its request to the board, which asks the visitor once and sends it to the provider (40 requests in 30 minutes, then it asks again). A group's site can be shown in a frame only by the board it is listed on.
- **Describing:** Organizers write the descriptions of the group and its sessions in Markdown, in [wysimark-lite](https://www.npmjs.com/package/wysimark-lite), as they will look or as plain text. Images and files (5 MB each) are kept in the server's own database. Raw HTML never runs.
- **Taking part:** People can add a few words when they apply. The organizer sees everyone and can cancel an application. The list is public only if the organizer opens it, and then names only those who were told so when they applied. A session can have places for presenters, on top of its capacity: the organizer names some by their Google address, which nobody else sees, and anyone can apply for the rest by saying what they will talk about.
- **Applying:** The visitor signs in on the group's site and confirms in person. On the board, every candidate, on a card or under an answer in the chat, has two buttons: Details opens the group's own page inside the board, and Apply opens a small window of the group's own site to sign in and confirm. The agent on the comparison page can pass on an application too: it asks the group's agent, and the same window opens. So one AI connection, made on the board, is enough to search, compare and apply. Applicants can cancel until the session starts, on its page or through the assistant, and the seat goes to the first person on the waiting list. A full session keeps taking applications for that list. A server with a Resend key tells people by mail when they are confirmed, move up or are cancelled, and when a session moves or is called off.
- **Meeting and minutes:** Only people who applied can enter, and only during the session. The meeting shows up to 30 people at once. It has screen sharing, blurred or replaced backgrounds, chat with files (kept nowhere), and a little window that stays over other tabs and apps. Only the sound is recorded, and it becomes a draft of the minutes. Only topics the organizer confirms appear in the search as covered.

The agents run in the visitor's browser, on the visitor's own AI key or on the model built into desktop Chrome (Gemini Nano), which needs no key. **The key never reaches any server.** The built-in model only turns a sentence into a form. The page then runs the same actions and rules, and answers in fixed words. The study group server has an OpenAI key of its own, used only for the minutes and for suggesting subjects to organizers.

## Language

Pages open in English for everyone. "日本語" in the header switches to Japanese, and a cookie of that site remembers it. Links between the board and the groups keep the chosen language. Adding `?lang=ja` to an address also works.

- Every text is written in English and Japanese together (`say`, `HttpError`, `Words`). If one is missing, the type check fails.
- The organizer's own words are not translated.
- The chat belongs to the reference runtime, which is in English only. `shared/web/chat-ja.ts` puts it into Japanese from the outside. After changing the runtime, `tests/chat.test.ts` finds translations whose English text is no longer there. New texts stay in English until you add them.

## Look

Black on white, with a single highlighter colour. The board's is yellow, and each group has its own. The colour comes from the group's ID (`shared/tone.ts`), so it is the same on the group's site and on the comparison page.

- There is one style sheet, `shared/web/static/styles.css`. The chat is styled with CSS only, and its code stays as it is.
- Headings use Gabarito and text uses Hanken Grotesk (both SIL OFL 1.1). The build copies them to `dist/assets/fonts/`, and nothing is loaded from elsewhere. Japanese text uses the device's own font.

## Run it on your machine

Node.js 24 or later.

```sh
npm install
npm run dev
```

The board is at http://localhost:3000, and the page for starting a group is at http://localhost:3010. The data is in memory and is gone when you stop. To sign in, you choose one of the fictional people. A stand-in takes the place of the meeting room, but the check of who may enter, and when, is the real one. To try real meetings and minutes, copy `.env.example` to `.env` and fill it in.

To try the agents without a key, run `node scripts/dev-model.mjs` in another terminal and enter `http://localhost:3999/v1` as the router in the AI model settings. This is a stand-in that calls the tools in a fixed order, not a language model.

## See each screen

```sh
npm run storybook
```

http://localhost:6007 shows every page and part of the board and the group site in each state, such as full, not signed in, or waiting for the meeting server. The toolbar switches the language (English at first).

- The pages and scripts are the real ones. Only the server's answers are replaced, by the fictional data in `stories/`. Nothing goes to other servers, and saved AI keys are not read.
- After a change in `shared/`, `board/web/` or `packages/ontoshelf/web/`, it builds and loads again.
- The inside of a LiveKit meeting (the people, the chat, the little window) and conversations with an AI have no story.
- `npm run build:storybook` writes it to `storybook-static/`. The server that hosts it must send `.mjs` files as JavaScript.

## Checks

```sh
npm run check
npm test
npm run check:package
npm run build && npm run check:site -- <your copy of agentic-web> [path to Chrome]
```

- `check:package` packs the study group package, installs it in an empty folder and runs it. It publishes nothing.
- `check:site` runs the contest's own check on the start page, the comparison page and two group sites at once. A stand-in answers for the model, so it costs nothing.

## Layout

| Place | What is there |
| --- | --- |
| `shared/` | Parts built into both servers: the types of the facts and their checks, the rules, the [vocabulary](shared/vocab/README.md), storage, sign-in, the base of every page |
| `packages/ontoshelf/` | The study group. `livekit/` has the whole meeting server ([steps](packages/ontoshelf/livekit/README.md)) |
| `board/` | The board |
| `stories/`, `.storybook/` | The screens and parts (Storybook) |
| `vendor/agentic/` | The reference runtime, unchanged |
| `infra/cloud/` | Hosting for the board and a server for many groups (Google Cloud) |

Decisions:

- The members of a group are its organizer and everyone who applied to one of its sessions.
- A session without a capacity or a closing time takes no applications.
- The seats shown on the board are from its last reading. Comparing and applying ask the group's site.
- A site that has not answered for a day leaves the search until it answers. A site the operator took down stays away until the operator brings it back.
- The board and the study group server each run on one machine.
- An organizer can delete a session, or a group with everything in it. Of a group, only its address and owner's ID are kept, so the board drops it and nobody else can take the address. Recordings go after 30 days, like all others.
- The organizer's own text is only shown on the page. It is never given to agents or other sites.

## Put it online

`infra/cloud/` is what runs https://ontoshelf.com. It costs money, and the database is protected against deletion. One VM runs both servers.

1. Create an OAuth client at Google, and register `<address>/auth/google` of the board and of the group server as redirect addresses.
2. Copy `infra/cloud/app.env.example` to `app.env` and fill it in. Git ignores this file. It is stored as the secret `ontoshelf-env`.
3. Run `bash infra/cloud/deploy.sh <project id>`. It creates the registry, the image, the settings and the VM in this order. Terraform asks before it changes anything. Recordings are deleted after 30 days (`recording_days`). Minutes stay.
4. Point the board's host, the group server's host and its wildcard (`board.example.com`, `groups.example.com`, `*.groups.example.com`) to the IP address it prints.

After changing the code or the settings, commit and do step 3 again. The VM restarts, and the sites are down for a few minutes. Terraform keeps its state in `infra/cloud/terraform.tfstate`. Git ignores this file, so keep a copy.

For a meeting server at home, set `RECORDING_BUCKET` to the output `recording_bucket`, and put a key of `recorder_account` in `livekit/keys/recorder.json`. This key can only add recordings.

The demo sessions are dated from the first start and go on for six to eight weeks. One more group, Open Room, has a meeting that is open at any hour: a new session each day. Sessions added to `packages/ontoshelf/server/seed.ts` reach a running site at its next deployment, a week apart after the last one, and change nothing that is there.

## License

[Apache-2.0](LICENSE)
