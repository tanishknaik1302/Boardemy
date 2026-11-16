# BOARDEMY – notes for Claude sessions

## Query the knowledge graph first
A graphify knowledge graph of this repo lives in `graphify-out/` (`graph.json`, `GRAPH_REPORT.md`, `graph.html`).
Before reading lots of files to answer "where is X / what calls Y / how does Z work", query it:

```bash
graphify query "how is a group baked into one solid?"
graphify explain "bakeGroupManifold()"
graphify path "group()" "printParts()"
```

Read `graphify-out/GRAPH_REPORT.md` for the god nodes and communities. After big code changes, refresh it with
`/graphify . --update` (the excludes in `graphify-out/.graphify_build.json` skip node_modules, dist, .next, public and built HTML).

## Project facts
- Local-only: no Neon, Vercel or env vars. Never commit `.env*`. The user commits and pushes themselves.
- 3D app: vanilla TypeScript + three.js, bundled by `node scripts/build-3d.mjs` into one HTML file
  (`dist/boardemy-3d.artifact.html`, `public/boardemy-3d.html`). Use `node node_modules/esbuild/bin/esbuild`, not `npx esbuild`.
- Solid geometry: Manifold (manifold-3d, WASM, `src/shapes/csg-manifold.ts`) bakes groups and print solids.
  three-bvh-csg (`bakeGroupBvh` in `src/shapes/geometry.ts`) is only the fallback when Manifold fails to load.
- Dev server: `npm run dev` (port 3100).
