# ThreeFold website

This repository publishes [threefold.build](https://threefold.build), including the [public Studio](https://threefold.build/studio), [guides](https://threefold.build/docs) and [Bellwether comparisons](https://threefold.build/bellwether). The [ThreeFold SDK](https://github.com/itsthisjustin/threefold) runs independently. Cloning the SDK never checks out this site or its media.

## Run locally

Use Node.js 23.6 or newer, npm and Git. The website pins the SDK as the `sdk/` submodule. The setup command checks out that revision and installs each project's locked dependencies.

```sh
git clone https://github.com/itsthisjustin/threefold-site.git
cd threefold-site
npm run setup
npm run site:preview
```

Open [the preview](http://127.0.0.1:4173/). Set `PORT` to change the port. Run `npm run site:build` to assemble just the static files in `.cache/site-dist/`. The website build needs neither Java nor Defold.

## Make changes

- Edit pages, media and styles under `site/`. The Bellwether slider uses `site/bellwether.js` and two WebP images per view. Keep the camera position and lens identical across each pair.
- Edit Studio, generators, the starter catalog and Markdown guides in the SDK repo. The site build reads those sources, generates HTML guides and preserves the original Markdown URLs. It copies the required browser files, including Three.js and its license, from the SDK checkout.
- To pick up a newer SDK release, run `git submodule update --remote sdk`, then `npm --prefix sdk ci`. Check the changes with `git diff --submodule=log`. Commit the tested `sdk` revision in this repository. Use `npm run setup` after pulling a change to that revision.

## Verify

```sh
./sdk/node_modules/.bin/playwright-core install chromium
npm test
npm run site:check
```

The browser checks exercise desktop and mobile layouts, the comparison slider, guide links, Studio generators, starter games and exports. Screenshots go to `artifacts/site-check/`. The default checks serve the two pinned third-party modules locally. Use `SITE_CDN=live npm run site:check` to exercise their public URLs.

## Publish

The `release` branch tracks the deployed source. With Wrangler 4 installed and authenticated for the existing `threefold-site` Worker, run `npm run deploy`. Wrangler rebuilds the static site and publishes it to `threefold.build` and `www.threefold.build`. Only `.cache/site-dist/` is served.

See the [license](LICENSE) and [third-party notices](THIRD_PARTY_NOTICES.md).
