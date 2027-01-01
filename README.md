# MAESTRO

An AI workspace for a company's own documents. People ask in plain words and get answers that link to the passage they came from.

## What works today

- Website with a contact form
- Open sign-up: anyone can create an account for their company
- Sign-up with a code sent by email, password reset, and "Continue with Google", each once its keys are set
- A bot check from Cloudflare on the public forms, once its keys are set
- Light and dark mode
- Company accounts, invitations by email or link, and three roles: owner, admin, member
- Upload of PDF, Word, Excel, PowerPoint, CSV, text and images, with a choice of who can see each file
- Chat that searches those documents, cites its sources and saves reports as Word files
- Google Drive, once its keys are set: people pick files in Google's window, and MAESTRO copies them and keeps the copies up to date
- ClickUp, monday.com, Notion and Linear, without any keys, and Asana once its keys are set: each person connects their own account, and MAESTRO looks things up there when it answers. It only reads. Tested against a stand-in, not yet with real accounts
- A log of what people and MAESTRO did

**Not built yet:** the other connections (the Connections page lists what is planned), billing, and a page for reading messages from the website form.

## Run it on your computer

You need Node 22 and PostgreSQL 16 or newer.

```sh
psql postgres -c "create role maestro login password 'maestro'" -c "create database maestro owner maestro"
cp .env.example .env     # then fill in BETTER_AUTH_SECRET, and ANTHROPIC_API_KEY for answers
npm install
DATABASE_URL=postgres://maestro:maestro@localhost:5432/maestro npm run migrate
npm run dev
```

## Put it on Render

1. In Render, choose **New > Blueprint** and pick this repository. It reads `render.yaml` and creates the web service and the database on free plans, which suit testing only. The comments at the top of `render.yaml` say what to change before real customers use it.
2. Enter `ANTHROPIC_API_KEY` from [platform.claude.com](https://platform.claude.com). The other values can wait.
3. When you add your own domain, set `APP_URL` to it, for example `https://www.example.com`.

## Put it on Vercel

1. In Vercel, import this repository. `vercel.json` holds the build settings and deploys only `main`.
2. Under **Storage**, create a **Neon** Postgres database and connect it to the project. This sets `DATABASE_URL`.
3. Add `BETTER_AUTH_SECRET`, `DATABASE_ROLE` with the value `maestro_app`, and `ANTHROPIC_API_KEY`. Set them for Production only.

Neon's own role skips the rules that keep companies apart. With `DATABASE_ROLE` set, each build creates an ordinary role with that name, and MAESTRO connects as that role. Its password comes from `BETTER_AUTH_SECRET`.

Vercel's free Hobby plan is for personal, non-commercial use. Move to Pro before charging customers.

MAESTRO has one public address, `APP_URL`. Vercel gives each deployment several more, and on production they all send visitors to that one, so nobody lands on a different link.

To send visitors from an old address to a new one, set `MOVED_TO` on the old site, for example `https://www.example.com`, and deploy it again.

### Email, Google and the bot check

Each one is off until its values are set in Render under **Environment**, or in Vercel under **Settings > Environment Variables**. Vercel needs a new deployment afterwards.

| What it adds | Values | Where they come from |
| --- | --- | --- |
| Sign-up codes, password reset, emailed invitations | `BREVO_API_KEY`, `EMAIL_FROM` | Brevo: create an API key. `EMAIL_FROM` is a sender verified there. If Brevo limits keys to known addresses, allow Render's. |
| An email to you for each message from the website form | `NOTIFY_EMAIL` | Your own address |
| "Continue with Google" | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Google Cloud console: an OAuth client of type Web application, with the return address `https://<your site>/api/auth/callback/google` |
| Google Drive | `GOOGLE_API_KEY`, and the two Google values above | See below |
| Asana | `ASANA_CLIENT_ID`, `ASANA_CLIENT_SECRET` | Asana developer console: a new app of type MCP app, with the return address `https://<your site>/api/connections/apps/callback`, distributed to any workspace |
| Bot check on the public forms | `TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY` | Cloudflare dashboard: Turnstile, a Managed widget for your site's address |

Each start in Render, and the first visit to `/api/health` after each deployment on Vercel, writes one line per service to the log, such as `Service check: AI answers: working`. A refused key shows as `failing` with the reason.

For Google Drive, in the same Google Cloud project as "Continue with Google":

1. Enable the **Google Drive API** and the **Google Picker API**.
2. Add a second return address to the OAuth client: `https://<your site>/api/connections/google/callback`.
3. Under **Data access**, add the scope `https://www.googleapis.com/auth/drive.file`. It covers only files people pick, and Google lists it as non-sensitive.
4. Under **Audience**, press **Publish app**. While the app is in testing, only listed test users can connect, and Google ends each connection after 7 days.
5. Create an API key as `GOOGLE_API_KEY`. Browsers see this key, so restrict it to the Google Picker API and to the websites `https://<your site>/*` and `https://docs.google.com/*`.

Keep `BETTER_AUTH_SECRET` unchanged: it also encrypts these connections, and people would have to connect again.

Email goes through Brevo's web API because Render's free plan blocks mail ports. Anyone can sign up, so `DAILY_TOTAL_LIMIT` (1,000 by default) caps the AI messages of all companies together.

Set a monthly spend limit in the Anthropic console. `DAILY_MESSAGE_LIMIT` caps messages per company per day.

To see who wrote through the website form, open the service's shell in Render (paid plans only) and run `npm run --silent early-access`.

## Tests

```sh
psql postgres -c "create database maestro_test owner maestro"
npm test                                        # permissions, file reading, answers
npm run build && npm run e2e -- --trace off     # the product in a real browser
```

The tests use stand-ins for the Claude API, Brevo and Cloudflare, so they cost nothing and send no email. They do not show how good real answers are, and they stop at the door of Google's own sign-in page.

How it is built, and why: [docs/architecture.md](docs/architecture.md).
