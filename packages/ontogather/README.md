# ontogather

A site for your online gathering, such as a study group or a seminar series, on your own server. It has your sessions, applications, meetings and minutes, and an assistant that answers visitors and hands facts to other gatherings' assistants. The assistant runs in the visitor's browser on the visitor's own AI key. **The key never reaches your server.**

## Try it

Node.js 24 or later.

```sh
npx ontogather demo
```

Open http://localhost:3000. The gathering and the people are made up, and nothing is kept.

## Run it

You need a domain name, a web server that adds https, and a Google OAuth client for sign-in.

1. In a new folder, run `npx ontogather init` and fill in `.env`. Each line is explained there.
2. Pass the domain to the server. With [Caddy](https://caddyserver.com): `caddy reverse-proxy --from study.example.com --to 127.0.0.1:3000`
3. Run `npx ontogather`, and keep it running with systemd, launchd or a similar tool.
4. Open the site and sign in with the address in `ORGANIZER_EMAIL`. Only this person can set up the gathering.

All data is in `ontogather.db`. Copy it while the server is stopped, together with `ontogather.db-wal` if that file is there.

## Without a server: GitHub Pages

For organizers who take applications with a form and meet on Meet or Zoom.

1. Run `npx ontogather static`. It writes an example `gathering.json`. Fill in your sessions, with `apply_url` for your form.
2. Run it again. It writes the folder `site/`.
3. Put the contents of `site/` in a repository named `<your-name>.github.io` and turn on GitHub Pages. The site has to be at the top of its host, so a folder such as `<your-name>.github.io/club/` does not work. A domain of your own does.
4. Ask the board to read it once, with the command that is printed.

To add a session cover, put a 16:9 image in `site/assets/covers/` and set the session’s `cover_url` to its full address, such as `https://study.example.com/assets/covers/intro.jpg`. The board needs `Access-Control-Allow-Origin: *` on these images.

Visitors can then find your sessions on the board and ask about past ones with their own AI. After a change, run step 2 again and push. Pages you wrote yourself are never replaced. Everything in `gathering.json` becomes public.

## Be found

Set `BOARD` to a board's address. The board then lists your gathering, and visitors can find it and ask it questions. The site publishes `/ontoshelf.json` for this: the subjects and languages of the gathering, and the facts of its coming sessions. It holds no past sessions, no people, no minutes and none of your descriptions. You can leave the board on the manage page at any time.

## Meetings and minutes

Choose one:

- **Another service.** Give its link when you create the site. Without a meeting server of your own, the site asks for it. People who applied see it during the session. You write the minutes on the manage page.
- **Mail.** With `RESEND_API_KEY` and `MAIL_FROM`, people who applied hear by mail when they are confirmed, move up from the waiting list or are cancelled, and when a session moves or is called off. Presenters you name get the link. The text is fixed, and nobody is shown an address.
- **AI for the organizer.** With `OPENAI_API_KEY` and `OPENAI_MODEL`, a few words become a draft of the whole form, and a subject the board does not have yet gets the other names people search for. You pay OpenAI for this. Without a key you type everything yourself.
- **Your own meeting server.** `npx ontogather livekit` writes a folder with LiveKit, a sound recorder and the steps to follow. With `OPENAI_API_KEY`, each recording becomes a draft of the minutes. You can edit the text and the summary, and save them for later. Others see them only after you confirm: members read everything, and you can open the summary alone to everyone.

## Many gatherings on one server

With `MANY_GROUPS=true`, anyone who signs in at `ORIGIN` can start a gathering, and each gathering gets a subdomain. This needs a wildcard domain and a certificate for each gathering. `/tls-check?domain=` says whether a gathering exists, for Caddy's `on_demand_tls`.

## Language

Pages open in English. A visitor can switch to Japanese in the header, and the site remembers it. Your own words are never translated.

## Included software

`dist/runtime/` is an unmodified copy of the runtime of [agentic-web](https://github.com/cognizant-ai-labs/agentic-web) (Apache-2.0, license in the folder).

`dist/assets/vision/` holds [MediaPipe](https://github.com/google-ai-edge/mediapipe) and its model of a person's outline (Apache-2.0). It changes the background of a camera picture inside the visitor's browser.

`dist/assets/fonts/` holds [Gabarito](https://github.com/naipefoundry/gabarito) and [Hanken Grotesk](https://github.com/marcologous/hanken-grotesk) (SIL Open Font License 1.1, licenses in the folder).

## License

Apache-2.0
