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

On macOS, use `SITE_WEBGL=metal npm run site:check` to run the same checks with Metal when software rendering is slow.

## Publish

The `release` branch tracks the deployed source. With Wrangler 4 installed and authenticated for the existing `threefold-site` Worker, run `npm run deploy`. Wrangler rebuilds the static site and publishes it to `threefold.build` and `www.threefold.build`. Only `.cache/site-dist/` is served.

## CLI downloads

The terminal commands and copy buttons use the stable [CLI download](https://threefold.build/downloads/threefold.tgz). The public [release record](https://threefold.build/downloads/threefold.json) identifies the versioned archive and SHA-256 checksum.

The [SDK release workflow](https://github.com/itsthisjustin/threefold/actions/workflows/release-cli.yml) is the publisher. It tests the archive and requests a short-lived GitHub identity tied to the exact version and checksum. The Worker accepts only the SDK repository’s `release` push job at `.github/workflows/release-cli.yml`. Keep its repository, workflow path and branch in sync with `worker/cli-release.mjs`.

On a verified upload the Worker stores a new immutable `cli/packages/threefold-x.y.z.tgz`, reads it back, then switches `cli/stable.json` conditionally. The website and the CLI updater both read that pointer. A site deployment preserves the current release. The checked-in `worker/cli.json` supplies the original release before the first promotion. Keep previous packages available for pinned games. `tools/stage-cli.mjs` can check or restore that bootstrap archive without promoting it.

To recover, re-run the current GitHub job for a transient failure. For a faulty build, revert the SDK change and publish a new patch. If the public download check failed after promotion, compare the live release record with the workflow artifact before retrying. The signed editor has its own release process. For each editor release, copy the tested SDK descriptor and `site/install.txt` to its two resources and test the private installer.

## Editor downloads and updates

The [Mac download](https://threefold.build/downloads/ThreeFold-Editor-mac.zip), [release metadata](https://threefold.build/updates/editor/latest.json) and [Sparkle feed](https://threefold.build/updates/editor/appcast.xml) share one release record. The Worker in `worker/releases.mjs` reads `editor/stable.json` from the private `threefold-editor-releases` R2 bucket through the `EDITOR_RELEASES` binding in `wrangler.jsonc`. Versioned packages stay available for clients with an older feed.

Publish editor versions with the editor repository’s `scripts/release/publish.py` after signing, notarization and verification. The publisher writes the versioned package and release record first, then promotes the verified record. A site rebuild is only needed for changes to the pages or the Worker. Run `npm test` to exercise the release routes without accessing production.

See the [license](LICENSE) and [third-party notices](THIRD_PARTY_NOTICES.md).
