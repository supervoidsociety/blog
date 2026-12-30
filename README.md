# blog

Blog for [blog.hengker.tech](https://blog.hengker.tech), built with Astro, React, and Tailwind CSS, deployed to Cloudflare Workers.

## Stack

- [Astro](https://astro.build) (blog template, MDX, RSS, sitemap)
- [React](https://react.dev) via `@astrojs/react` — see `src/components/Counter.tsx`
- [Tailwind CSS v4](https://tailwindcss.com) via `@tailwindcss/vite` — imported in `src/styles/global.css`
- [Cloudflare Workers](https://developers.cloudflare.com/workers/) via `@astrojs/cloudflare` — see `cloudflare.config.ts`

## Commands

| Command           | Action                                      |
| :---------------- | :------------------------------------------ |
| `npm install`     | Install dependencies                        |
| `npm run dev`     | Start the local dev server                  |
| `npm run build`   | Build the production site                   |
| `npm run preview` | Preview with the Cloudflare dev server      |
| `npm run deploy`  | Deploy to Cloudflare Workers (`cf deploy`)  |

Requires Node.js >= 22.23.4.

## Content

Posts live in `src/content/blog/` as Markdown/MDX. Site title and description are in `src/consts.ts`, and the canonical site URL is set in `astro.config.mjs`.
