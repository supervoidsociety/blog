## Workflow

Use the CLI, not MCP, for this project: commit and push directly with
`git`/`gh` (GitHub CLI auth) to `supervoidsociety/blog`. Cloudflare Workers
Builds deploys automatically from the GitHub repo on push to `main`; do not
deploy manually or manage Cloudflare via MCP unless Mark asks.

## Development

When starting the dev server, use background mode:

```
astro dev --background
```

Manage the background server with `astro dev stop`, `astro dev status`, and `astro dev logs`.

## CMS architecture

- Articles live in Cloudflare D1 (`blog-cms`, binding `DB`); the Markdown files
  in `src/content/blog/` are an archive of the original template posts only.
- `/stories` is content only (Mark, 2026-12-31; renamed from
  `/dashboard`, which redirects): Stories, Write,
  and Edit. Anything not editor/author related lives outside it:
  Settings at `/settings`, user management at `/admin/users`
  (old `/dashboard/settings` and `/dashboard/users*` redirect).
  The CMS itself is React + TipTap. Who may enter lives in the D1
  `users` table, managed at `/admin/users` (roles: admin, editor,
  author, reader; the first three are writers, readers only read,
  comment, love, and bookmark). Admins manage role and access only
  (change role, disable, delete the account); display name and bio
  belong to the account owner and are edited in their own Settings,
  never by an admin (Mark, 2026-12-31). Never hardcode allowed logins in env or
  code. Sign-in is GitHub OAuth or username/email + password
  (`/sign-in`, `/sign-up`; PBKDF2-SHA256 hashes in `users.password_hash`,
  see `src/lib/password.ts`); registering creates a reader, and a new
  GitHub account auto-joins as a reader too (an admin promotes writers).
  GitHub sign-in never walks into a password account that owns the same
  username. Turnstile guards the sign-in/sign-up forms
  (`src/lib/turnstile.ts`; `TURNSTILE_SITE_KEY` +
  `TURNSTILE_SECRET_KEY` are dashboard secrets Mark sets, read from
  env, not declared in `cloudflare.config.ts`; until both exist no
  widget renders and the server skips verification). Writers land on `/stories` after sign-in, readers on `/`;
  readers hitting `/stories*` redirect to `/bookmarks`. Settings is
  `/settings` for every role (Mark, 2026-12-31; `/dashboard/settings`
  redirects there). Session cookies carry the login plus a random token
  whose SHA-256 hash is a row in the D1 `sessions` table; role/status
  and the session row are re-read from D1 per request, so revoking a
  user or a session (in `/settings`) takes effect
  immediately. Settings manages the profile, email and password as
  separate sections/forms (Mark, 2026-12-31; changing the password
  requires the current password and ends other sessions; an account
  with no password yet sees only a Reset password button that emails
  the reset link), notification preferences, connected agents, and
  sessions. Notification preferences (`notification_prefs`,
  `/api/settings/notifications`): email per type (mention/reply/
  comment default on, love default off; sent via Resend only to a
  verified email) and browser notifications while the site is open
  (Header polls `/api/notifications` every 45s when enabled and
  permission is granted; no Web Push yet). Email verification
  and password reset go through Resend (`src/lib/email.ts`;
  `RESEND_API_KEY` + `EMAIL_FROM` are dashboard secrets Mark sets, read
  from env, not declared in `cloudflare.config.ts` so deploys work
  before they exist). Until both are set, no mail is attempted and
  emails count as verified; once set, a new/changed email starts
  unverified (24h single-use hashed token in `email_tokens`,
  `/verify-email`, resend from Settings) and commenting waits for
  verification, while love/bookmark still work. Existing accounts
  were grandfathered verified. Forgot password (`/forgot-password`,
  1h reset token) always answers generically; a reset ends all
  sessions.
  Email is serialized only to its owner (Settings) and admins (Users);
  the password hash never leaves the server. Password accounts may
  have no avatar: identity renders as an initial-letter circle plus
  full name, and the `github.com/<login>.png` fallback applies only to
  GitHub-linked accounts. See `src/lib/auth.ts`, `src/lib/cms.ts`, and
  `src/pages/api/`.
- Engagement lives in D1 too: `comments` (plain text, one reply level,
  soft delete, snapshot byline, @mention autocomplete in the composer
  via `/api/users/search`, validated mentions link to profiles),
  `post_loves`, `bookmarks`, `notifications` (mention, reply, comment
  on your story, love; one per person per event, most specific type
  wins, never for your own actions, repeated unread loves do not
  stack), plus a `rate_limits` table throttling password failures,
  registrations, comments, and verification/reset emails. The article page carries a love/comment/bookmark bar and a
  comments section (`src/components/Engagement.tsx`, two islands synced
  by a window event); feed rows show love/comment counts on the left and the bookmark
  toggle at the far end of the card, under the cover (Mark,
  2026-12-31; `StoryRow` + `BookmarkScript`); `/bookmarks` lists the
  viewer's saved stories. Deleting a story deletes its engagement;
  deleting a user deletes their loves/bookmarks but comments stay with
  their snapshot byline, like stories do.
- Public article pages are on-demand rendered (`prerender = false`) from D1,
  so publishing in the CMS needs no redeploy.
- Secrets (`GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, `SESSION_SECRET`) are
  Worker secrets / `.dev.vars` locally. Never commit real values.

## Math (LaTeX)

Articles support LaTeX math: `$...$` inline, `$$...$$` display. Storage
keeps the source, never rendered markup: `<span class="math-inline">`
and `<div class="math-display">` with the escaped LaTeX as text
(`src/lib/math.ts`); the sanitiser allows exactly those two elements
and nothing else span/div-shaped. The editor has custom TipTap atom
nodes (`inlineMath`/`displayMath`, latex attribute, click to edit with
live preview, Sigma toolbar panel, `$...$`/`$$...$$` input and paste
rules with price guards so "$5 and $10" stays prose); MCP Markdown
converts the same delimiters to the same storage form, so the editor
opens agent-written math through the HTML fallback. Rendering is
KaTeX, server-side via `renderArticleHtml` in `src/lib/cms.ts` for the
article page and the editor preview (`contentHtmlPreview` in
types.ts - `contentHtml` stays the storage form, rendered markup must
never round-trip into storage). Invalid LaTeX shows its source in
quiet mono gray (`.math-error`), never KaTeX's red error. The KaTeX
stylesheet is imported by `TipTapField` so it rides the lazy editor
chunk with Vite-processed fonts; the article layout and editor
link that same asset via `katex/dist/katex.min.css?url` only when the
story has math - keep both imports, the `?url` asset alone is an
unprocessed copy with broken relative font URLs. Display math is
stripped from excerpts like code blocks; inline math reads as `$...$`
in excerpts, search, and plain text.

## MCP and OAuth

The blog is a remote MCP server at `/mcp` (Streamable HTTP, stateless,
JSON replies, GET/DELETE 405) so every user can connect an agent to their
own account; `/connect` is the human instructions page. Auth is OAuth 2.1
with the conventional endpoint names - `/oauth/authorize` (consent page),
`/oauth/token`, `/oauth/register` (dynamic client registration, RFC 7591),
`/oauth/revoke` - plus discovery at
`/.well-known/oauth-protected-resource` (+ `/mcp` suffix form) and
`/.well-known/oauth-authorization-server`. PKCE S256 is required; access
tokens last 1h, refresh tokens rotate and last 90d; only SHA-256 hashes
of codes/tokens are stored in D1 (`oauth_clients`,
`oauth_authorization_codes`, `oauth_tokens`, applied by `ensureSchema`
like the rest). Each approval is a token family, listed as a connected
agent in `/settings` and revocable there with immediate effect.
Scopes are `stories:read`, `stories:write`, `profile:read`,
`profile:write` (`src/lib/scopes.ts`); consent checkboxes may narrow the
request. Tools (`src/lib/mcp.ts`) mirror CMS permissions exactly (author
own stories only, editor/admin all, readers no stories at all even with
stories scopes granted - the consent page only offers them profile
scopes - and profile always the approving user's)
and take Markdown content, stored as sanitised HTML with `contentJson`
null so the editor falls back to HTML. `tools/list` only advertises
tools the grant covers. The GitHub sign-in flow supports a validated
local `return_to` so consent can send users to sign in and come back.
Never log or serialize raw codes/tokens; CORS is wildcard only on `/mcp`
and the OAuth machine endpoints, never on consent or CMS APIs.

## Design

Use the skills vendored in `.claude/skills/` for UI work
(`frontend-design`, `web-design-guidelines`, `react-best-practices`,
`webapp-testing`). The established direction is "Jurnal hijau tua" (Mark,
2026-12-31): Medium-level cleanliness with Hengker's own identity, never
a Medium clone. White `#FFFFFF` dominant, warm ink `#1C1B18`, warm gray
`#6F6A61`, warm hairlines `#F1EFE9`/`#E3E0D6`, deep green `#0C4A32`
(hover `#093A27`) as the only color, used sparingly: links, active
states, quote rule, selection, focus rings. Buttons mix two fills
(Mark, 2026-12-31 - not everything green): near-black `#171717`
(hover `#262626`) for navigation/start actions (navbar Sign in,
Write a story, the Users header Add user, Search, back-to-stories),
deep green only for commit actions (Publish/Save in the editor,
Save in Settings and user edit, the Add user form submit, the
password Sign in / Create account submit, Post comment, editor insert
confirmations; Sign in with GitHub is the outline secondary next to
the password form). Never the Medium light
green `#1A8917`. The site title is **Hengker's Blog**
everywhere (navbar wordmark in Instrument Serif with a deep-green
period, page titles); no `~/hengker` labels. There is no footer.
Modern Minimal type (Mark's pick, 2026-12-31): Instrument Serif for
the wordmark, headlines, and article titles - it has only a 400
weight, so never faux-bold it and run display sizes large; Instrument
Sans for UI and article body (~19px/1.68); JetBrains Mono for meta
(dates, status) and code, as the quiet hengker signature. The
feed is a journal list, not Medium rows: date in a narrow left rail
(serif day, mono month), serif title, excerpt below, author as profile
photo plus full name only, everywhere identity is shown — feed, article
byline, sidebar, profile menu, CMS story list, Users, and Settings.
No `@username` identity displays at all; the login survives only inside
sentences that name the account being acted on (notices, confirmations), thumbnail at the right. 680px reading column,
pill buttons, near-zero shadows. Text buttons are a flatter 36px high
(`min-h-9`, Mark, 2026-12-31 - more rectangular, less square-looking);
icon buttons, navigation, and menu rows keep 44px touch targets.
Fully responsive (360px up). No visible scrollbars anywhere
(scrollbar-width: none globally; scrolling stays enabled).

One app shell everywhere (public + CMS), navigation in exactly one place:
slim fixed top navbar (wordmark, no Write link in the top bar
(Mark, 2026-12-31; Write lives in the sidebar/bottom nav),
notification bell with unread badge and dropdown for
signed-in users, avatar profile menu with just Settings, then Sign out
(Mark, 2026-12-31; Bookmarks/Stories/Users live in the sidebar, and
Stories/Users have no mobile nav entry), or Sign in when signed
out; no search bar in the navbar, search lives in the sidebar/bottom
nav and on its own page; the three-line (hamburger) button in the
navbar closes/opens the desktop sidebar and the choice persists in
`localStorage` across pages, content recentering when closed), left
sidebar navigation on desktop, reading first then the newsroom below
a hairline (Home, Search, Notifications for signed-in users with an
unread badge, Bookmarks always — signed-out visitors tapping it sign
in first and return to their saved list — then Write when shown,
Stories for writers, Users for admins), bottom navigation bar below
lg capped at five (Home, Search, Write when shown, Notifications
when signed in, Bookmarks). No stacked
or duplicated navigation, no right-hand widget sidebar, no page-level tab
bars duplicating the shell. Each page does one thing: home is just the
feed, an article is just the article (byline at the top, no author
section below it), an author profile at `/users/<username>` is just
avatar, full name, bio, and that author's published stories (linked
from the feed and article bylines; no `@username` shown on the page),
search is its own page, Stories is
just the list, Users is three pages (list at `/admin/users`, add at
`/admin/users/new`, edit at `/admin/users/<login>`), Settings is just account,
email, password, connected agents, and sessions, the editor is just
writing, sign-in/sign-up/forgot-password/reset-password/verify-email
are one form or message each, bookmarks is just the saved list,
notifications is just the notification list. Logout lives only in the profile
menu, never as a standalone button.
Action buttons sit on their own line below the heading/text they belong
to, right-aligned, at every width: never squeezed beside a heading,
description, meta line, or list-row text. Search boxes that are narrower
than the column (e.g. the stories search) also sit on the right.
Exceptions are only the navbar, sidebar/bottom nav, profile menu,
editor toolbar, and tab bars.
Never two buttons for the same action in one view: an empty state
does not repeat an action the shell or page header already offers -
no "Write your first story" under "No stories yet." when the header
has "Write a story", and no "Start writing" on the empty home feed
when the navbar already has Write.
The editor has exactly one tool surface: the very dark green
(`#0A2E20`) multifunction toolbar. No "+" insert menu and no selection bubble: selecting text
summons no floating toolbar from us, because Android already shows
its own selection bar and a second floating bar only fights it. On
desktop (lg+) the toolbar is a sticky top bar directly under the
navbar, aligned to the 680px writing column and always visible while
editing; the shell reserves its height in the SSR first paint so
nothing shifts when TipTap loads. Below lg the same toolbar is the
sticky bottom bar above the bottom navigation, visible while the
editor is focused. Image, code block, divider, and quote all live in
that toolbar, alongside Copy, Cut, Paste, and Select all; link
and image panels anchor to the bar (below it on desktop, above it on
mobile). The native long-press/right-click menu is
suppressed on the editor title and body (`contextmenu` prevented,
`-webkit-touch-callout: none`) so Android's copy/paste/select-all UI
does not fight the toolbar; text selection itself stays enabled, and
form fields (caption, language selector, link/image panels) keep
native behavior. Android Chrome's floating selection bar itself
cannot be suppressed from the web; our UI simply adds no competing
floating toolbar.
Text never truncates with an ellipsis: no `truncate`, `line-clamp`, or
`text-ellipsis` on visible text. Names, usernames, titles, and excerpts
wrap to a new line (`break-words`, `min-w-0` on flex children); excerpts
are kept short server-side and shown in full without a trailing "…". Focus highlights follow each field's
border radius (pill fields get a pill ring, never a square outline).

The UI is in English, including endpoints, query params, error codes,
and date formatting (en-US, Asia/Jakarta timezone). Article content is
whatever the author writes.
No long explanatory copy in the UI: no helper paragraphs under headings
explaining what a page or button obviously does ("The hengker.tech
newsroom. Sign in to write and manage stories." is the kind of text
Mark rejected). Headings, labels, and buttons speak for themselves.
Keep only errors, confirmations, role hints, and the consequences of
destructive actions.
No AI-design slop: no decorative arrows (→ ↗ ← chevrons, "read more"
suffixes, arrow icons in buttons/links/nav), no gradient washes, no emoji
as UI icons, no tracked-out ALL-CAPS eyebrow labels, no numbered 01/02/03
markers, no separator-joined meta strings at all, and no inline label
runs: at most two words share a line (a label plus its value, e.g.
"Role Admin" with the label gray and the value dark/medium). Anything
more goes on its own line with styling that tells the items apart
(gray label column, mono value, or a chip) — never a plain inline run
like "@supervoidsociety Admin Active". No reading-duration ("min read")
anywhere in the UI. Links and buttons
are plain text or a genuinely functional icon (search, edit). Keep it
plain and functional. The code-block copy control is the plain copy icon
(two overlapping sheets) at the top-right, no card and no "Copy" text;
it swaps to a check icon briefly after copying. Article sharing
(Mark, 2026-12-31): copying the story link shows a visible toast
("Link copied", above the mobile bottom nav) plus the check swap, and
Share on X / WhatsApp first opens a confirmation dialog naming the
platform and the story; only confirming opens the share page in a new
tab (modified clicks keep native behavior).

Articles are **title + content only**. No categories/tags, no description,
cover, slug, or date fields anywhere in the UI or API: the slug is derived
from the title on create (unique-ified, never changed on edit), the publish
date is set when a draft is published, the feed/SEO excerpt is derived from
the content text, and the thumbnail/og:image is the first image inside the
content. Legacy `description`/`cover_url`/`tags` DB columns may still exist;
app code must not read or write them.

## Documentation

Full documentation: https://docs.astro.build

Consult these guides before working on related tasks:

- [Adding pages, dynamic routes, or middleware](https://docs.astro.build/en/guides/routing/)
- [Working with Astro components](https://docs.astro.build/en/basics/astro-components/)
- [Using React, Vue, Svelte, or other framework components](https://docs.astro.build/en/guides/framework-components/)
- [Adding or managing content](https://docs.astro.build/en/guides/content-collections/)
- [Adding styles or using Tailwind](https://docs.astro.build/en/guides/styling/)
- [Supporting multiple languages](https://docs.astro.build/en/guides/internationalization/)

## Routes and account

- Article URLs are `/posts/<slug>/`. Legacy `/blog/<slug>/` 301-redirects
  there and `/blog` redirects home; never link to `/blog/...` internally.
- Author profiles are `/users/<username>` (public, SSR from D1: avatar
  or initial, full name, bio, published stories only; readers with no
  stories show no Stories section; unknown login 404s). Reader
  profiles stay out of the sitemap.
- There is no About page (Mark removed it 2026-12-31); `/about`
  301-redirects home and no nav item links to it. Sign-in is
  `/sign-in` and registration `/sign-up` (username/email + password,
  or GitHub), both honouring a validated local `return_to`.

## SEO and sharing

Every page renders through `BaseHead`: canonical URL, robots meta
(`noindex` on `/search` and the newsroom), Open Graph (site name,
locale, type website/article/profile, image with alt; articles also
published/modified times and author profile URL) and Twitter
`summary_large_image` tags. Pages without their own image (article
first image, profile avatar) fall back to `public/og-default.png`
(1200x630). JSON-LD: Blog on home, BlogPosting on articles,
ProfilePage on author profiles. `/sitemap.xml` is a dynamic endpoint
(home, published posts with lastmod, writer profiles) because content
lives in D1; `public/robots.txt` allows everything except
`/stories` and `/api/` and points at that sitemap. No twitter:site/
creator handles - none are known, never invent one.

## Rendering and loading

Full SSR everywhere: every route is `prerender = false`, including the CMS.
`src/pages/stories/[...path].astro` resolves the session and the route's
initial data on the server and passes it as props to `CmsApp`
(`client:load`, never `client:only`), so the first paint is real content
or the login screen and hydration only adds interactivity. Permissions in
that server fetch mirror the APIs exactly; never serialize session tokens
into props. The API routes remain the mutation/refetch path; client
fetching only happens when a server field is null.

TipTap is lazy: `ArticleEditor` is a server-rendered shell showing the
static title + content in the editor layout, and dynamically imports
`TipTapField` after mount, swapping it in without layout shift. Keep
TipTap imports out of the shell, `CmsApp`, and `types.ts` so
stories/users/settings never download the editor chunk. Loading states
are skeleton blocks shaped like the content plus GSAP-animated dots
(`src/components/cms/Loading.tsx`, GSAP dynamically imported, CMS-only,
honors `prefers-reduced-motion`); never show "Memuat…" text.
