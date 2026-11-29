# SANDBOX

A free 3D design sandbox for kids. It is BOARDEMY's 3D designer on its own, plus a **Blocks** panel (Google Blockly) for building designs with code-like blocks.

## Build and run

```bash
npm run build:sandbox
```

This writes one self-contained HTML file (three.js, Manifold's WebAssembly, Blockly and the app all inlined):

- `dist/sandbox.artifact.html`: the page content, published as a claude.ai artifact
- `public/sandbox.html`: the same page with a full document wrapper; open it at <http://localhost:3100/sandbox.html> (`npm run dev`) or straight from disk

## What it does

- **Shapes**: the BOARDEMY 3D editor: shape library, holes, Group / Ungroup, inspector, undo, "Print it" (3D-printer file).
- **Blocks**: shape blocks (add a shape, group everything, clear), "Change it" blocks (turn, move, resize, paint, make a hole, copy), pattern blocks (ring, row, grid, stack), plus Blockly's loops, logic, maths, variables and "My blocks" functions. "Run blocks" turns them into shapes in one undo step.
- **Examples**: 9 ready-made block designs (ring of cubes, castle, snowman, spiral staircase, flower pot, pyramid steps, random city, checkerboard, forest).
- **Tutorials**: BOARDEMY's Rocket ship and Birdhouse, plus Snowman, Robot, Little table and Mug. Steps tick themselves, and "Show me this step" builds each step.
- **Light / dark**: follows the computer, or the ☾ / ☀ button.

## Files

```
src/sandbox/main.ts        page shell: top bar, Shapes | Blocks, tutorials picker, light/dark
src/sandbox/blocks.ts      Blockly blocks, toolbox, examples and the block runner (no eval)
src/sandbox/tutorials.ts   the sandbox-only tutorials (same format as src/shapes/tutorials.ts)
src/sandbox/template.html  sandbox CSS (white and blue, light and dark) and placeholders
scripts/build-sandbox.mjs  esbuild bundle; copies the shapes-screen markup and CSS from src/lab3d/template.html
```

## Libraries

three.js 0.170 (3D drawing), manifold-3d (solid maths for Group and printing), three-bvh-csg (fallback), Blockly 12.5.
