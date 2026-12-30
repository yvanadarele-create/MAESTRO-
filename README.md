# MAESTRO

An AI workspace for a company's own documents. People ask in plain words and get answers that link to the passage they came from.

## What works today

- Website with an early-access form
- Sign-up with a code sent by email, password reset, and "Continue with Google", each once its keys are set
- A bot check from Cloudflare on the public forms, once its keys are set
- Light and dark mode
- Company accounts, invitations by email or link, and three roles: owner, admin, member
- Upload of PDF, Word, Excel, PowerPoint, CSV, text and images, with a choice of who can see each file
- Chat that searches those documents, cites its sources and saves reports as Word files
- A log of what people and MAESTRO did

**Not built yet:** connections to other applications (the Connections page lists what is planned), billing, and a page for managing early-access requests.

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
2. Enter the two values it asks for: `ANTHROPIC_API_KEY` from [platform.claude.com](https://platform.claude.com), and an `EARLY_ACCESS_CODE` of your choice. New companies need that code to sign up. Without it, sign-up stays closed.
3. When you add your own domain, set `APP_URL` to it, for example `https://www.example.com`.

### Email, Google and the bot check

Each one is off until its values are set on the web service in Render, under **Environment**.

| What it adds | Values | Where they come from |
| --- | --- | --- |
| Sign-up codes, password reset, emailed invitations | `BREVO_API_KEY`, `EMAIL_FROM` | Brevo: create an API key. `EMAIL_FROM` is a sender verified there. If Brevo limits keys to known addresses, allow Render's. |
| An email to you for each early-access request | `NOTIFY_EMAIL` | Your own address |
| "Continue with Google" | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Google Cloud console: an OAuth client of type Web application, with the return address `https://<your site>/api/auth/callback/google` |
| Bot check on the public forms | `TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY` | Cloudflare dashboard: Turnstile, a Managed widget for your site's address |

Email goes through Brevo's web API because Render's free plan blocks mail ports. `SIGNUP_OPEN=true` lets anyone sign up once `EARLY_ACCESS_CODE` is removed. `DAILY_TOTAL_LIMIT` (1,000 by default) then caps the AI messages of all companies together.

Set a monthly spend limit in the Anthropic console. `DAILY_MESSAGE_LIMIT` caps messages per company per day.

To see who asked for early access, open the service's shell in Render (paid plans only) and run `npm run --silent early-access`.

## Tests

```sh
psql postgres -c "create database maestro_test owner maestro"
npm test                                        # permissions, file reading, answers
npm run build && npm run e2e -- --trace off     # the product in a real browser
```

The tests use stand-ins for the Claude API, Brevo and Cloudflare, so they cost nothing and send no email. They do not show how good real answers are, and they stop at the door of Google's own sign-in page.

How it is built, and why: [docs/architecture.md](docs/architecture.md).
