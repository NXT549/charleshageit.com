# Keeping the site fresh

The site is static, so "updating" means rebuilding. A rebuild asks GitHub about every public repo of `NXT549`
and redeploys. This is what sets one off, from automatic to manual.

| Trigger | When | Setup |
| --- | --- | --- |
| Push to `main` in this repo | every change to the site | none |
| Schedule | every 6 hours (`23 */6 * * *`) | none; catches new repos, commits and releases |
| `repository_dispatch` (`repo-updated`) | right after another repo changes | one workflow + one secret per repo (below) |
| Manual | on demand | Actions tab > Build and deploy > Run workflow |

The 6-hourly schedule alone already picks up everything, within hours. The dispatch is only for
"I just shipped, show it now". Pull requests build and run Lighthouse but never deploy.

## Rebuild when another repo changes (optional)

1. Create a fine-grained personal access token with access to `NXT549/charleshageit.com` only and the
   **Contents: read and write** permission (GitHub requires this to send a dispatch event).
2. In each other repo, add it as an Actions secret named `SITE_DISPATCH_TOKEN`.
3. Copy `docs/notify-site.yml` into that repo as `.github/workflows/notify-site.yml`.

It fires on pushes to `main` and on published releases, and the site rebuilds within a minute or two.
Repos without it are still picked up by the schedule. Nothing is added to other repos automatically.

## Optional: a higher API rate limit

Add a repo secret `SHOWCASE_TOKEN` (a personal token) to this repo and the build uses it in place of the default
`GITHUB_TOKEN`, which is plenty for now. Either way, only public repos are ever fetched.

## The saved copy

`data/github-raw.json` is a copy of GitHub's answers, kept for building offline and for when GitHub is down. A deploy
never needs it otherwise, so it's fine for it to be a little behind. `npm run sync` refreshes it, `npm run sync -- --check`
says how old it is and whether a featured project is missing, and `npm run sync -- --summary` prints what's in it.

If GitHub is down during a deploy and the copy is missing a featured project, the deploy stops there and the last good
site stays up. Publishing it would take that project's page away.

## When a rebuild shows nothing new

- GitHub Pages Source must be **GitHub Actions** (Settings > Pages).
- Check the latest **Build and deploy** run. A warning that it "couldn't reach GitHub" means it used the saved copy.
- A repo needs to be public, not a fork, not archived and not listed under `hide` in `showcase/config.json`.
