# Engineering defaults · keeda.xyz
How the product is built, checked and shipped. Agents own this file; change a default by PR (an owned path, so a pair reviews it). Owner's intent and limits: docs/factory/PRODUCT.md.

- Proof: open the changed page in a real browser at 1280x720 and 390x844 and attach the screenshots to the PR. For the island, use the entry point visitors get (`/`, which is public/island/index.html), with `?time=night` for the sky. A sky event kind is proven with `?skyevent=<kind>`.
- How to run the product for a check: `npm ci && npm run build && npm run start`, or serve `public/` with any static server for the island alone (the stats APIs then return errors, which is expected). Every PR also gets a Vercel preview.
- Required checks: `check` on every PR. Its workflow builds the site, runs the tests and opens the main pages.
- Staging and production environments: a Vercel preview per PR; production is keeda.xyz, deployed by Vercel from main. GitHub Pages gets a static copy without the API routes.
- Deployment evidence and rollback path: after a merge, https://keeda.xyz/ serves the merged public/island/index.html. Rollback is a revert PR, or Vercel's previous deployment.
