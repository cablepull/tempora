# Releasing and CDN use

## Using tempora from a CDN

The library is plain ES modules with relative imports, so it can be loaded straight from a tagged
commit through jsDelivr's GitHub endpoint. No build step and no npm package are needed.

```html
<div id="app" style="height:100vh"></div>
<script type="module">
  const base = 'https://cdn.jsdelivr.net/gh/cablepull/tempora@531b52ac3822d0b62089606ca6c3c0bcc39c11eb/';
  const { mount } = await import(base + 'src/index.js');
  await mount('#app', dataset);
</script>
```

Import only what you need to keep the request count down:

| Need | Module |
|---|---|
| Core only (no DOM) | `src/core/timeline.js` |
| 2D renderer | `src/render/canvas2d.js` |
| 3D renderer | `src/render/webgl3d.js` |
| Full viewer | `src/ui/viewer.js` |
| WASM engine binary | `dist/tempora.wasm` (optional; the JS engine is used if it is missing or blocked) |

Things to know:

- **The repository must be public.** jsDelivr's GitHub endpoint does not serve private repositories.
- **Pin a commit hash or a tag**, never a branch. A full commit hash is immutable and needs no
  release; `@main` is cached and may lag behind by hours. No release tag exists yet, so the
  examples here pin a commit.
- **Tags are effectively permanent.** jsDelivr keeps its own copy of what it has served, so a bad
  release cannot be replaced by moving the tag. Publish a new patch version instead.
- **raw.githubusercontent.com is not a substitute**: it is not a CDN and does not serve files with
  a JavaScript content type, so module imports from it fail.
- **Request count.** Unbundled, the full viewer is about 15 small module requests on first load.
  A single-file build removes that (see below).
- **Content security policy.** A page with a strict CSP needs `script-src` and `connect-src` for
  `cdn.jsdelivr.net`, and `'wasm-unsafe-eval'` for the WASM engine. Without the latter the library
  falls back to the JS engine with identical results.

## Optional single-file build

Not committed yet. To produce one:

```
npx esbuild src/index.js --bundle --format=esm --minify --target=es2022 --outfile=dist/tempora.js
```

Commit `dist/tempora.js` before tagging so the CDN can serve it, then import
`…/tempora@vX.Y.Z/dist/tempora.js` instead of `src/index.js`. esbuild is a build-time tool only;
the library keeps zero runtime dependencies.

## Cutting a release

1. `npm test` (all tests, including JS/WASM parity on every scenario).
2. If anything under `wasm/` changed: `npm run build:wasm`, then `npm test` again, and commit
   `dist/tempora.wasm`. The binary is committed on purpose so the CDN can serve it.
3. Bump `version` in `package.json` and `wasm/Cargo.toml`.
4. Update the version in the URLs in this file and in the README.
5. Commit, then tag and push:

   ```
   git tag -a vX.Y.Z -m "tempora X.Y.Z"
   git push origin main --follow-tags
   ```

6. Optionally create a GitHub release from the tag for release notes. jsDelivr serves the tag
   either way.
7. Check `https://cdn.jsdelivr.net/gh/cablepull/tempora@vX.Y.Z/src/index.js` loads.

## The project site

The site is the repository itself, served by GitHub Pages from the root of `main`
(Settings, Pages, "Deploy from a branch", branch `main`, folder `/`). `.nojekyll` makes Pages
serve files as they are.

| File | Role |
|---|---|
| `index.html` | home page, with a live example in the hero |
| `examples/index.html` | releases-by-examples matrix |
| `examples/view.html` | runs one example on one release: `?v=0.6.0&s=gaps` (also `&step=`, `&mode=3d`, `&embed=1`, `&live=1`) |
| `examples/dev.html` | runs the examples from the source in the working tree, for development |
| `site/releases.json` | the list of releases: version, tag, commit, licence, which examples it has |
| `site/examples.json` | names and descriptions of the examples |

`examples/view.html` loads the library, the WASM engine and the scenario from jsDelivr at the
release's **commit**, so a published example can never change. To add a release, add one entry at
the top of `site/releases.json`.

### Tags and GitHub releases

Run the "Publish releases from the manifest" workflow from the Actions tab. It creates any tag and
GitHub release listed in `site/releases.json` that does not exist yet, pointing at the listed
commit. It only runs when started by hand.

## Hosting the examples elsewhere

Every page uses relative paths, so any static host can serve a checkout of the repository.

The page template in `skills/tempora-dfir-timeline/SKILL.md` is pinned to a release commit too; update it with the others.

Add the release to [`../RELEASES.md`](../RELEASES.md): its commit, its date, and each feature in a line or two. That file is the record of what shipped when.
