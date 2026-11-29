# Session log: building SANDBOX

**Tool:** Claude Code (desktop app), working in this repository
**Dates:** 28–29 November 2026
**Result:** SANDBOX, a free 3D design sandbox for kids with Google Blockly blocks, added as a second project in this repo (`src/sandbox/`)

This is a cleaned-up, readable record of the session: what I asked for, what was built and checked, and the decisions made along the way. Personal details, file paths on my computer and raw tool output are left out.

---

## 1. Starting point

BOARDEMY already had a 3D designer (three.js for drawing, Manifold for the solid maths behind Group and 3D printing) and a guided course. Another session had just added a **Tutorials** tab with two 3D tutorials, Rocket ship and Birdhouse.

**My request:** make a separate **SANDBOX** app. It should be the same 3D editor as a free sandbox, add **Google Blockly** so designs can also be built from blocks, and include the two tutorials. Reuse the existing code rather than rewriting it, and keep token use low.

**Constraints I set:** don't edit any existing file under `src/`, only add new files; React only if it really helps; publish SANDBOX as its own artifact, separate from BOARDEMY.

## 2. First version

**What was built**
- `src/sandbox/main.ts`: the page shell. It reuses the existing editor (`createEditor`), side panels (`mountPanels`), tutorial runner (`LessonRunner`) and the Manifold engine unchanged. It adds a **Shapes | Blocks** switch, a **New** button and a **Tutorials** picker.
- `src/sandbox/blocks.ts`: the Blockly panel with custom blocks: *add a shape* (kind, colour, hole, size, position), *turn it*, *group everything*, plus Blockly's loops, maths and variables. **Run blocks** reads the blocks directly instead of generating and running code, and puts the shapes into the editor as one undo step. Loops have safety limits.
- `scripts/build-sandbox.mjs`: bundles everything (three.js, Manifold's WebAssembly, Blockly) into one self-contained HTML file. It copies the 3D screen's markup and CSS from BOARDEMY's template at build time, so the two apps don't drift apart.

**Decisions**
- No React: the sandbox controls are only a few buttons, so plain TypeScript was simpler.
- Blockly was installed from npm and bundled into the page (version 12.5.1).

**Checked in the browser:** adding shapes and grouping them; a ring of 8 cubes built with a loop of blocks; the Rocket tutorial's "Show me this step"; light and dark mode; no console errors. The type-check was clean and BOARDEMY still built.

## 3. More designs, more blocks, white-and-blue UI

**My request:** add more designs, expand the Blockly library, and make the UI white and blue and easy to read.

**What was built**
- **White and blue look** with bigger text, bigger buttons, thicker outlines and clearly faded disabled buttons. Blockly switched to its larger, rounder block style.
- **Block library grew to 8 categories:**
  - Shapes, and *Change it*: move, resize, paint, make a hole, copy.
  - *Patterns*: ring, row, grid and stack of shapes.
  - Loops: repeat while / until, break / continue.
  - Logic: if / else, compare, and / or / not, is even / odd / prime.
  - More maths, Variables, and *My blocks*: functions with inputs.
- **9 example designs**, each loaded and run from an Examples menu: ring of cubes, castle (door cut out with a hole), snowman, spiral staircase, flower pot, pyramid steps, random city, checkerboard (uses if / else), and a forest made with a home-made `tree` block.

**Checked:** all 9 examples ran in the browser without errors. Two layout problems were found and fixed: blocks were too wide for the panel, and blocks overlapped in the Forest example.

## 4. More tutorials, light and dark mode

**My request:** add more tutorials and support light and dark mode.

**What was built**
- **4 new tutorials** in `src/sandbox/tutorials.ts`: Snowman, Robot, Little table and Mug. They use the same format as BOARDEMY's tutorials, so the existing lesson card shows them unchanged. Each has 5 steps that tick themselves off, hints, a picture of the finished design and "Show me this step".
- **Light / dark mode:** the page follows the computer's setting, with a ☾ / ☀ button to override it, and the choice is remembered. The 3D view, shape tiles, tutorial pictures and Blockly all switch together.

**Checked**
- A small script confirmed that each tutorial's built-in example for step *n* ticks exactly steps 1 to *n*.
- In the browser, every new tutorial was completed using "Show me this step".
- Both themes were checked, with no console errors.

## 5. Questions answered

- **Libraries used:** three.js 0.170 (3D drawing), Manifold / manifold-3d 3.5.3 (solid maths for Group and the 3D-printer file), three-bvh-csg (backup if Manifold can't load), Google Blockly 12.5.1. Build tools: esbuild and TypeScript.
- **How Manifold and three.js work together:** three.js draws the scene, shapes and handles. When you group, Manifold joins the solids and cuts the holes, and three.js draws the result. "Print it" uses Manifold to make watertight solids. The blocks never call either library directly; they hand plain shape data to the editor.
- **Sharing without Claude Code:** the app is a single HTML file (`public/sandbox.html`) that opens in any browser, and the published artifact can be shared by link.

## 6. GitHub

**My request:** push the work to GitHub, keeping SANDBOX as its own section of the repo.

**Decisions (my choices)**
- One repo with sections, not a separate branch or repo.
- Push only when I ask, not automatically.
- Include the BOARDEMY Tutorials work, which SANDBOX needs in order to build.

**What was done**
- Two commits, one per project. SANDBOX got its own `src/sandbox/README.md`, a section in the main README, and an `npm run build:sandbox` command.
- At my request, commit messages carry no AI co-author line.
- This log was added to the repo as `docs/sessions/`.

## Files added for SANDBOX

```
src/sandbox/main.ts        page shell: top bar, Shapes | Blocks, tutorials picker, light/dark
src/sandbox/blocks.ts      Blockly blocks, toolbox, examples and the block runner
src/sandbox/tutorials.ts   Snowman, Robot, Little table, Mug
src/sandbox/template.html  sandbox styles (white and blue, light and dark)
src/sandbox/README.md      how to build and use SANDBOX
scripts/build-sandbox.mjs  builds dist/sandbox.artifact.html and public/sandbox.html
```
