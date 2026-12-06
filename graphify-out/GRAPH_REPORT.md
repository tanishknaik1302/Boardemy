# Graph Report - pcb-arduino-academy  (2026-12-06)

## Corpus Check
- 60 files · ~97,017 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 8 file(s) not represented in the graph (top: .css 6, (none) 1, .ico 1)

## Summary
- 1173 nodes · 2738 edges · 51 communities (46 shown, 5 thin omitted)
- Extraction: 97% EXTRACTED · 3% INFERRED · 0% AMBIGUOUS · INFERRED: 75 edges (avg confidence: 0.85)
- Token cost: 73,631 input · 0 output

## Graph Freshness
- Built from commit: `bdde326c`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- sandbox/main.ts
- lessons.ts
- compare/main.ts
- Circuit Lab 3D Scene
- Icon Components
- openSimulation
- Shell UI Components
- Shape Geometry and CSG
- Editor
- createEditor
- README Product Concepts
- Dev Dependencies
- models.ts
- store.ts
- circuit.ts
- TypeScript Config
- Arduino Simulator
- Design
- Circuit Scene Builders
- blocks.ts
- sandbox/tutorials.ts
- shapes/types.ts
- curriculum.ts
- panels.ts
- renderPanels
- Build Scripts
- editor.ts
- Home.tsx
- Home Navigation API
- Graphics.tsx
- npm Scripts
- commit
- Wasm Asset Types
- lab/examples.ts
- shapes/tutorials.ts
- boardPins
- openDesign
- Session log: building SANDBOX
- Editor.tsx
- has
- make
- app.ts
- simulate.ts
- BOARDEMY – notes for Claude sessions
- listDesigns
- Shape
- renderProps
- layout.tsx
- SANDBOX
- outline
- LessonRunner

## God Nodes (most connected - your core abstractions)
1. `createEditor()` - 59 edges
2. `mountPanels()` - 38 edges
3. `Workbench()` - 36 edges
4. `openSimulation()` - 36 edges
5. `Icon()` - 32 edges
6. `h()` - 29 edges
7. `Shape` - 28 edges
8. `buildModel()` - 26 edges
9. `mat()` - 23 edges
10. `$` - 23 edges

## Surprising Connections (you probably didn't know these)
- `Project facts` --references--> `bakeGroupBvh()`  [INFERRED]
  CLAUDE.md → src/shapes/geometry.ts
- `2. First version` --references--> `mountPanels()`  [INFERRED]
  docs/sessions/2026-11-sandbox.md → src/shapes/panels.ts
- `2. First version` --references--> `createEditor()`  [INFERRED]
  docs/sessions/2026-11-sandbox.md → src/shapes/editor.ts
- `2. First version` --references--> `LessonRunner`  [INFERRED]
  docs/sessions/2026-11-sandbox.md → src/shapes/lessons.ts
- `pcbWires()` --indirect_call--> `BLACK()`  [INFERRED]
  src/lab/curriculum.ts → src/lab3d/models.ts

## Import Cycles
- None detected.

## Hyperedges (group relationships)
- **Design editing and analysis flow** — readme_editor_tsx, readme_types_ts, readme_circuit_ts [INFERRED 0.75]

## Communities (51 total, 5 thin omitted)

### Community 0 - "sandbox/main.ts"
Cohesion: 0.09
Nodes (23): mountBlocks(), run(), pageIsDark(), ALL_TUTORIALS, assembleBtn, blocksHost, editor, exBtn (+15 more)

### Community 1 - "lessons.ts"
Cohesion: 0.19
Nodes (13): bounds(), board(), fitsAround(), hollows(), LESSONS, LessonState, overlapXZ(), overlapY() (+5 more)

### Community 2 - "compare/main.ts"
Cohesion: 0.06
Nodes (53): DESIGNS, applyTheme(), buildModel(), camera, controls, css(), dispose(), Engine (+45 more)

### Community 3 - "Circuit Lab 3D Scene"
Cohesion: 0.03
Nodes (53): ambient, bendGeo, camera, clock, code, controls, describePin(), dlg (+45 more)

### Community 4 - "Icon Components"
Cohesion: 0.09
Nodes (43): Icon(), IconAdmin(), IconArrowRight(), IconBookmark(), IconCheck(), IconChevron(), IconClose(), IconCompass() (+35 more)

### Community 5 - "openSimulation"
Cohesion: 0.13
Nodes (22): makeTrack(), openSimulation(), addObstacle(), aheadOfDesign(), buildMarks(), centreOfMass(), clearObstacles(), designCentre() (+14 more)

### Community 6 - "Shell UI Components"
Cohesion: 0.09
Nodes (18): react@^19.3.0, react, asPoints(), PointList(), SketchSpinner(), Lede(), PageHeader(), plain() (+10 more)

### Community 7 - "Shape Geometry and CSG"
Cohesion: 0.11
Nodes (30): _a, applyFlip(), _b, bakeCache, bakeCached(), bakeGroup(), bakeGroupBvh(), baseCache (+22 more)

### Community 8 - "Editor"
Cohesion: 0.12
Nodes (3): Editor, History, ShapeDoc

### Community 9 - "createEditor"
Cohesion: 0.10
Nodes (36): createEditor(), add(), afterHistory(), applyLive(), applyTheme(), buildPlane(), captureThumb(), clearTimers() (+28 more)

### Community 10 - "README Product Concepts"
Cohesion: 0.10
Nodes (25): Arduino Uno, BOARDEMY (prototype), Bill of materials (BOM), Browser localStorage, CADEMY, Design checks, src/lab/circuit.ts (netlist, solver, checks, BOM), Circuit view (+17 more)

### Community 11 - "Dev Dependencies"
Cohesion: 0.11
Nodes (25): description, devDependencies, @dimforge/rapier3d-compat@0.21.0, manifold-3d@^3.5.3, three@^0.170.0, three-bvh-csg@^0.0.17, three-mesh-bvh@^0.8.3, @types/node@^26.6.3 (+17 more)

### Community 12 - "models.ts"
Cohesion: 0.24
Nodes (38): arduino(), battery(), BLACK(), box(), buildModel(), button(), buzzer(), capacitor() (+30 more)

### Community 13 - "store.ts"
Cohesion: 0.20
Nodes (20): openDesign(), panels, clipboard, deleteDoc(), docKey(), fin(), KEY_CLIP, KEY_DONE (+12 more)

### Community 14 - "circuit.ts"
Cohesion: 0.19
Nodes (20): startSim(), buildNets(), checkDesign(), DSU, echoMicros(), evaluate(), Evaluation, gauss() (+12 more)

### Community 15 - "TypeScript Config"
Cohesion: 0.10
Nodes (19): compilerOptions, allowJs, esModuleInterop, incremental, isolatedModules, jsx, lib, module (+11 more)

### Community 16 - "Arduino Simulator"
Cohesion: 0.20
Nodes (9): PinMode, PinState, insertLoopYields(), pinName(), PWM_PINS, SimHost, Sketch, Stop (+1 more)

### Community 17 - "Design"
Cohesion: 0.33
Nodes (6): IoState, Issue, Netlist, CircuitCtx, Observer, Design

### Community 18 - "Circuit Scene Builders"
Cohesion: 0.24
Nodes (16): anchorWorld(), applyTheme(), buildGrid(), buildOverlay(), buildPcb(), buildPins(), buildWires(), cssVar() (+8 more)

### Community 19 - "blocks.ts"
Cohesion: 0.07
Nodes (37): add(), BlockError, C, call(), chain(), clamp(), COLOR_NAMES, ColorName (+29 more)

### Community 20 - "sandbox/tutorials.ts"
Cohesion: 0.09
Nodes (44): assemble(), assembled(), assemblyWith(), ballOnRamp(), BALLRUN, bladeOn(), bot(), box() (+36 more)

### Community 21 - "shapes/types.ts"
Cohesion: 0.13
Nodes (17): TestDesign, cube(), Example, EXAMPLES, shape(), wheel(), designThumbs, TileSpec (+9 more)

### Community 22 - "curriculum.ts"
Cohesion: 0.05
Nodes (29): BLINK_PARTS, BLINK_WIRES, blinkCode, buttonCode, CIRCUIT_LESSONS, CircuitLesson, CircuitLessonState, CircuitStep (+21 more)

### Community 23 - "panels.ts"
Cohesion: 0.05
Nodes (76): $, closeDialog(), CONFETTI, confetti(), confirmDialog(), copyText(), DialogAction, DialogOptions (+68 more)

### Community 24 - "renderPanels"
Cohesion: 0.22
Nodes (9): fit(), flyTo(), onShow(), renderPanels(), renderTop(), resize(), setStatus(), setTone() (+1 more)

### Community 25 - "Build Scripts"
Cohesion: 0.12
Nodes (13): esbuild@^0.25.11, esbuild, js, page, template, js, page, dialog (+5 more)

### Community 26 - "editor.ts"
Cohesion: 0.08
Nodes (6): Axis, EditorEvent, Entry, Gesture, HOME_POS, Listener

### Community 27 - "Home.tsx"
Cohesion: 0.24
Nodes (16): Page(), Button(), boardOutline(), BrandMark(), Home(), Preview(), pinWorld(), createDesign() (+8 more)

### Community 29 - "Graphics.tsx"
Cohesion: 0.12
Nodes (26): PartThumb(), ArduinoCircuit(), ArduinoPcb(), BODY, G, GenericPart(), headerStrip(), Leg() (+18 more)

### Community 30 - "npm Scripts"
Cohesion: 0.29
Nodes (7): scripts, build, build:3d, build:sandbox, dev, start, typecheck

### Community 31 - "commit"
Cohesion: 0.18
Nodes (13): addPart(), commit(), deleteSel(), duplicateSel(), finishWire(), groundPoint(), newId(), redo() (+5 more)

### Community 33 - "lab/examples.ts"
Cohesion: 0.15
Nodes (15): BLANK_CODE, blankDesign(), Example, EXAMPLES, GND_ROUTE, make(), P, W (+7 more)

### Community 34 - "shapes/tutorials.ts"
Cohesion: 0.13
Nodes (32): all(), flatten(), all(), inside(), all(), BIRDHOUSE, birdhouseStages(), body() (+24 more)

### Community 35 - "boardPins"
Cohesion: 0.38
Nodes (7): boardPins(), isGnd(), ledWired(), netId(), pinsFrom(), throughResistor(), typeOf()

### Community 36 - "openDesign"
Cohesion: 0.24
Nodes (12): leave(), show(), design, fresh(), keyOf(), newCircuit(), onHide(), openCircuitById() (+4 more)

### Community 37 - "Session log: building SANDBOX"
Cohesion: 0.12
Nodes (15): 1. Starting point, 3. More designs, more blocks, white-and-blue UI, 4. More tutorials, light and dark mode, 5. Questions answered, 6. GitHub, Files added for SANDBOX, Session log: building SANDBOX, 1. BOARDEMY: the first prototype (9–10 Nov 2026) (+7 more)

### Community 38 - "Editor.tsx"
Cohesion: 0.15
Nodes (21): metadata, Page(), bom(), netlistText(), CodeEditor(), distToSeg(), Drag, Editor() (+13 more)

### Community 41 - "app.ts"
Cohesion: 0.12
Nodes (18): editor, go(), GoArg, lessons, panels, Screen, screens, COURSE (+10 more)

### Community 42 - "simulate.ts"
Cohesion: 0.15
Nodes (18): Body, centreOf(), hasHole(), isWheel(), loadRapier(), materialFor(), near(), addMesh() (+10 more)

### Community 43 - "BOARDEMY – notes for Claude sessions"
Cohesion: 0.50
Nodes (3): BOARDEMY – notes for Claude sessions, Project facts, Query the knowledge graph first

### Community 44 - "listDesigns"
Cohesion: 0.40
Nodes (5): home, listCircuits(), listDesigns(), renderDesigns(), saveDesign()

### Community 45 - "Shape"
Cohesion: 0.10
Nodes (19): arcGeo, AXIS_COLOR, cone, cube, cubeEdges, DragMods, DragResult, frameMatrix() (+11 more)

### Community 46 - "renderProps"
Cohesion: 0.50
Nodes (5): esc(), refreshLesson(), renderLive(), renderProps(), renderRight()

### Community 50 - "layout.tsx"
Cohesion: 0.12
Nodes (15): nextConfig, dependencies, blockly@^12.5.1, @fontsource/jetbrains-mono@^5.3.0, @fontsource-variable/inter@^5.3.0, next@^16.3.6, react-dom@^19.3.0, blockly (+7 more)

### Community 52 - "SANDBOX"
Cohesion: 0.33
Nodes (5): Build and run, Files, Libraries, SANDBOX, What it does

### Community 56 - "outline"
Cohesion: 0.40
Nodes (6): outline(), buildEntry(), paintTiles(), css(), renderDesignThumb(), renderTileThumbs()

## Ambiguous Edges - Review These
- `src/lab/Editor.tsx (the editor)` → `PCB view`  [AMBIGUOUS]
  README.md · relation: implements
- `src/lab/sim.ts (sketch translator and Arduino runtime)` → `DC solver`  [AMBIGUOUS]
  README.md · relation: references

## Knowledge Gaps
- **8 isolated node(s):** `src/lab/Home.tsx (design list and starter projects)`, `src/lab/parts.ts (part definitions)`, `src/lab/types.ts (design data model)`, `UI kit and theme (src/components, src/lib, globals.css)`, `Arduino Uno` (+3 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 384 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **5 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `three` connect `Dev Dependencies` to `compare/main.ts`, `Circuit Lab 3D Scene`, `Shape Geometry and CSG`, `simulate.ts`, `models.ts`, `Shape`, `shapes/types.ts`, `panels.ts`, `editor.ts`?**
  _High betweenness centrality (0.122) - this node is a cross-community bridge._
- **Are the 11 inferred relationships involving `createEditor()` (e.g. with `2. First version` and `add()`) actually correct?**
  _`createEditor()` has 11 INFERRED edges - model-reasoned connections that need verification._
- **What connects `src/lab/Home.tsx (design list and starter projects)`, `src/lab/parts.ts (part definitions)`, `src/lab/types.ts (design data model)` to the rest of the system?**
  _8 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `sandbox/main.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.09230769230769231 - nodes in this community are weakly interconnected._
- **Why does `createEditor()` connect `createEditor` to `sandbox/main.ts`, `lessons.ts`, `editor.ts`, `Shape Geometry and CSG`, `Editor`, `app.ts`, `simulate.ts`, `Shape`, `store.ts`, `panels.ts`, `outline`, `LessonRunner`?**
  _High betweenness centrality (0.092) - this node is a cross-community bridge._

### Low-confidence Hints
_AMBIGUOUS edges — the extractor was unsure. Verify before acting on these._

- **What is the exact relationship between `src/lab/Editor.tsx (the editor)` and `PCB view`?**
  _Edge tagged AMBIGUOUS (relation: implements) - confidence is low._
- **What is the exact relationship between `src/lab/sim.ts (sketch translator and Arduino runtime)` and `DC solver`?**
  _Edge tagged AMBIGUOUS (relation: references) - confidence is low._