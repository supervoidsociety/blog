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
- `/admin` is the CMS (React + TipTap). Login is GitHub OAuth; who may enter
  lives in the D1 `users` table, managed at `/admin/users` (roles: admin,
  editor, author). Never hardcode allowed logins in env or code. Session
  cookies only carry the login; role/status are re-read from D1 per request.
  See `src/lib/auth.ts`, `src/lib/cms.ts`, and `src/pages/api/`.
- Public article pages are on-demand rendered (`prerender = false`) from D1,
  so publishing in the CMS needs no redeploy.
- Secrets (`GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, `SESSION_SECRET`) are
  Worker secrets / `.dev.vars` locally. Never commit real values.

## Design

Use the skills vendored in `.claude/skills/` for UI work
(`frontend-design`, `web-design-guidelines`, `react-best-practices`,
`webapp-testing`). The established direction is Medium-like, chosen by Mark
on 2026-12-31: white `#FFFFFF`, text `#242424`, secondary `#6B6B6B`,
hairlines `#F2F2F2`/`#E6E6E6`, green accent `#1A8917` (hover `#156D12`),
Inter for UI and headlines, Source Serif 4 for article body (~20px/1.6),
680px reading column, pill buttons, grey `#F2F2F2` topic chips, near-zero
shadows. Fully responsive (360px up), touch targets at least 44px.

## Documentation

Full documentation: https://docs.astro.build

Consult these guides before working on related tasks:

- [Adding pages, dynamic routes, or middleware](https://docs.astro.build/en/guides/routing/)
- [Working with Astro components](https://docs.astro.build/en/basics/astro-components/)
- [Using React, Vue, Svelte, or other framework components](https://docs.astro.build/en/guides/framework-components/)
- [Adding or managing content](https://docs.astro.build/en/guides/content-collections/)
- [Adding styles or using Tailwind](https://docs.astro.build/en/guides/styling/)
- [Supporting multiple languages](https://docs.astro.build/en/guides/internationalization/)
