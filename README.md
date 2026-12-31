# Hengker's Blog

Blog for [blog.hengker.tech](https://blog.hengker.tech) with a built-in CMS at
[`/dashboard`](https://blog.hengker.tech/dashboard) — the *ruang redaksi*.

## How it works

- **Astro + React + Tailwind CSS v4**, deployed to **Cloudflare Workers**.
- **Articles live in Cloudflare D1** (`blog-cms`, binding `DB`), not in the repo.
  Publishing, editing, and deleting in the CMS takes effect immediately,
  with no rebuild or redeploy. Schema: `migrations/` (applied automatically on cold start, see `ensureSchema` in `src/lib/cms.ts`).
- **Editor: TipTap** (`src/components/cms/ArticleEditor.tsx`) with headings,
  quotes, lists, code blocks, links, images by URL, and LaTeX math
  (`$...$` inline, `$$...$$` display, rendered with KaTeX; MCP Markdown
  supports the same syntax). An article is just
  a title and content — no categories/tags, description, cover, slug, or
  date to fill in. The slug, publish date, feed excerpt, and thumbnail
  (first image in the content) are all derived automatically. Drafts are
  supported.
- **Login: GitHub OAuth** (`src/pages/api/auth/`). Who may enter lives in the
  D1 `users` table, managed in the CMS at `/dashboard/users` with three roles:
  admin (everything, including user management), editor (all articles), and
  author (own articles only). Sessions are HMAC-signed, HttpOnly cookies that
  only carry the login; role and status are re-read from D1 on every request,
  so revoking access takes effect immediately.
- **Design: clean reading layout with its own identity** — white `#FFFFFF`
  white background, deep green `#0C4A32` accent as the only color,
  site title Hengker's Blog, Instrument Serif headlines, Instrument
  Sans UI/article text, JetBrains Mono meta, 680px reading column. Skills vendored in `.claude/skills/`.

The original template posts in `src/content/blog/` were migrated into D1 with
`scripts/seed-from-markdown.mjs` (output: `migrations/0002_seed_posts.sql`) and
are kept only as an archive.

## Connect an agent (MCP)

Every blog user can connect an AI agent to their own account over the
[Model Context Protocol](https://modelcontextprotocol.io). The remote MCP
server (Streamable HTTP) lives at `https://blog.hengker.tech/mcp`; the
human-readable instructions are at
[`/connect`](https://blog.hengker.tech/connect).

- **Auth: OAuth 2.1** with dynamic client registration (RFC 7591), PKCE
  S256, protected-resource and authorization-server discovery
  (`/.well-known/oauth-protected-resource/mcp`,
  `/.well-known/oauth-authorization-server`), and the conventional
  endpoints `/oauth/authorize`, `/oauth/token`, `/oauth/register`,
  `/oauth/revoke`. In Claude, ChatGPT, Cursor, or another MCP client, add
  a custom connector with the server URL and the client runs the flow.
- **Scopes:** `stories:read`, `stories:write`, `profile:read`,
  `profile:write` - chosen on the consent page, per connection.
- **Tools:** `get_profile`, `update_profile`, `list_stories`,
  `get_story`, `create_story`, `update_story`, `delete_story`. Story
  content is Markdown; new stories default to drafts. Permissions mirror
  the CMS roles (authors only their own stories, editors/admins all).
- **Manage:** connected agents are listed in `/dashboard/settings` with
  their access and last use, and can be disconnected there; revocation
  takes effect immediately. Only token hashes are stored in D1
  (`src/lib/oauth.ts`, `src/lib/mcp.ts`, `migrations/0005_mcp_oauth.sql`).

## Configuration

Worker bindings are declared in `cloudflare.config.ts`. These secrets must be
set on the Worker (never committed):

| Secret | Purpose |
| :----- | :------ |
| `GITHUB_CLIENT_ID` | GitHub OAuth App client ID |
| `GITHUB_CLIENT_SECRET` | GitHub OAuth App client secret |
| `SESSION_SECRET` | Signs CMS session cookies (long random string) |

Create the GitHub OAuth App at <https://github.com/settings/developers> with:

- Homepage URL: `https://blog.hengker.tech`
- Authorization callback URL: `https://blog.hengker.tech/api/auth/callback`

For local development, copy `.dev.vars.example` to `.dev.vars` and use a second
OAuth App (or add the localhost callback) pointing at
`http://localhost:4321/api/auth/callback`.

## Commands

| Command           | Action                                      |
| :---------------- | :------------------------------------------ |
| `npm install`     | Install dependencies                        |
| `npm run dev`     | Start the local dev server                  |
| `npm run check`   | Type-check Astro/React/TypeScript           |
| `npm run build`   | Build the production site                   |
| `npm run preview` | Preview with the Cloudflare dev server      |
| `npm run deploy`  | Deploy to Cloudflare Workers (`cf deploy`)  |

Requires Node.js >= 22.23.4.

## Deployment

Pushing to `main` on GitHub deploys automatically via Cloudflare Workers
Builds (build: `npm run build`, deploy: `npx cf deploy --force`). Work with
the CLI (`git`/`gh`); no manual Cloudflare deploys or MCP needed.
