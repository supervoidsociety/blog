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
- `/admin` is the CMS (React + TipTap). Login is GitHub OAuth restricted to
  `ALLOWED_GITHUB_LOGINS`; see `src/lib/auth.ts` and `src/pages/api/`.
- Public article pages are on-demand rendered (`prerender = false`) from D1,
  so publishing in the CMS needs no redeploy.
- Secrets (`GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, `SESSION_SECRET`) are
  Worker secrets / `.dev.vars` locally. Never commit real values.

## Design

Use the Anthropic `frontend-design` skill vendored at
`.claude/skills/frontend-design/SKILL.md` for UI work. The established
direction is editorial on a white `#FFFFFF` background: Newsreader headlines
and article text, Libre Franklin interface text, ink `#171512`, rule
`#E8E2D6`, accent `#B33A2B`. Spend boldness on the masthead and lead
headline; keep the rest quiet.

## Documentation

Full documentation: https://docs.astro.build

Consult these guides before working on related tasks:

- [Adding pages, dynamic routes, or middleware](https://docs.astro.build/en/guides/routing/)
- [Working with Astro components](https://docs.astro.build/en/basics/astro-components/)
- [Using React, Vue, Svelte, or other framework components](https://docs.astro.build/en/guides/framework-components/)
- [Adding or managing content](https://docs.astro.build/en/guides/content-collections/)
- [Adding styles or using Tailwind](https://docs.astro.build/en/guides/styling/)
- [Supporting multiple languages](https://docs.astro.build/en/guides/internationalization/)
