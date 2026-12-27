# pulpreader.com landing page

Static one-page site (ES/EN). No build step, no cookies, no third-party requests except the waitlist POST to Supabase.

- `index.html`: the whole page (inline CSS and JS). Spanish is the default; `?lang=en` or the ES/EN toggle switches language (saved in localStorage).
- Waitlist: POSTs to the Supabase table `public.pulp_waitlist` (project "personal") with the publishable key. Row Level Security allows anonymous INSERT only; nobody can read the list from the browser. Read it in the Supabase dashboard (Table Editor > pulp_waitlist) or export CSV there.
- `og-v2.png` (1200x630), `favicon.ico`, `apple-touch-icon.png`, `img/`: icons and share image.
- `_headers`: security/cache headers for Cloudflare Pages (ignored by GitHub Pages).
- Fonts: Hanken Grotesk and Dela Gothic One (subset), both SIL Open Font License 1.1, self-hosted.

## Deploy on Cloudflare Pages (pulpreader.com)
Workers & Pages > Create > Pages > Connect to Git > jjbarrosoF2G/comics, branch `main`, framework preset None, build command empty, build output directory `site`. Then Custom domains > add `pulpreader.com` (and `www.pulpreader.com`).
