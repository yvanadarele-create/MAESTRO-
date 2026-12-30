# Architecture

One Next.js application and one PostgreSQL database.

```
Browser ── pages and server actions ─┐
        ── /api/chat (streamed) ─────┼─ lib/ ── PostgreSQL (accounts, files, search index, log)
        ── /api/documents ───────────┘    └─── Claude API (answers, reading scans)
```

| Folder | Holds |
| --- | --- |
| `app/` | Pages, server actions (`actions.ts`) and the two API routes |
| `components/` | Shared interface parts; `chat.tsx` is the main screen |
| `lib/` | Everything on the server: database access, accounts, documents, conversations |
| `lib/ai/` | The assistant: its instructions, tools, and report writer |
| `migrations/` | Database changes, applied in order by `npm run migrate` |

## Decisions

**Company separation is enforced twice.** Every query about company data runs through `asMember` in `lib/db.ts`, which tells the database who is asking. Row-level security then hides every row that person may not see, including restricted documents, their contents and their search index. The application refuses to run as a database superuser, because superusers bypass these rules. A new table with company data needs a policy in its migration and a line in `tests/isolation.test.ts`.

**One assistant with a few tools.** `lib/ai/chat.ts` runs a loop on Claude's Messages API: the model asks for a search or a document, the server runs it as the signed-in person, and the model answers. The loop runs here rather than on Anthropic's hosted agents, so conversations and permission checks stay in our database. Specialised agents can be added behind this loop when one is needed.

**Full-text search before vectors.** PostgreSQL's own search needs no second vendor. The model rewords and repeats searches, which covers much of what meaning-based search would add. If real use shows misses, add an embedding column to `chunk` and combine both rankings in `searchPassages`.

**Citations come from the API.** Search results are sent as `search_result` blocks, and Claude returns which one supports each statement. The quote shown to the person is our stored copy of the passage. The model cannot create a citation mark by writing one.

**MAESTRO's own reports are not sources.** They are left out of search unless named, so a mistake in a draft cannot come back later as a company fact.

**Files live in the database.** They share its isolation and backups. Past a few gigabytes, move the bytes to object storage by changing `document_file` reads and writes in `lib/documents.ts`.

**Accounts use Better Auth, without its public routes.** All sign-up goes through `app/actions.ts`, which applies the limits and the bot check first.

**Google Drive sees only picked files.** The connection asks for the `drive.file` permission, so Google itself limits MAESTRO to files a person picks in Google's window. Each connection belongs to one person: not even the company's owner can use it. The lasting key is encrypted with a key derived from `BETTER_AUTH_SECRET`. Files are copied, because search and citations need the text here, and the person chooses who may read each copy. Changes are looked for when that person uses MAESTRO, at most every 15 minutes, because the free plan runs nothing while nobody is here. Only the page that opens Google's window may load Google's script.

**Other applications are read through their own MCP servers.** ClickUp, monday.com, Notion, Linear and Asana each run one, so a single module (`lib/apps.ts`) covers them all, and most let MAESTRO introduce itself without a hand-made registration. Each person signs in on the application's own page, and the encrypted keys belong to that person alone. Nothing is copied: MAESTRO looks things up while it answers. The server addresses are fixed in `lib/app-catalog.ts`. Only actions that the application marks as reading are offered or run, and where it says nothing, the action's name has to make it plain.

## Safeguards against misleading documents

Text in a document can contain instructions. The assistant is told to treat documents as information. More importantly, its tools can only read what the person may read, and save a private report. It cannot send, delete or change anything. Pictures in answers are never loaded, because an image address could carry data out.

Before adding a tool that changes something outside MAESTRO, add a confirmation step that shows the person the exact action and waits for a yes.

## Known limits

- Until the email keys are set, addresses are not verified and there is no password reset.
- Copies from Drive are updated only while the person who added them uses MAESTRO.
- Files are read during the upload request. Very large files take memory; raise the Render plan if uploads fail.
- Scans are limited to 40 pages, and all files to 20 MB.
- The limit on messages per day counts messages, not cost. Set a spend limit in the Anthropic console too.
