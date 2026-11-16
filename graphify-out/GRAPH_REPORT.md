# Graph Report - pcb-arduino-academy  (2026-11-16)

## Corpus Check
- 49 files · ~71,396 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 8 file(s) not represented in the graph (top: .css 6, (none) 1, .ico 1)

## Summary
- 930 nodes · 2171 edges · 45 communities (40 shown, 5 thin omitted)
- Extraction: 97% EXTRACTED · 2% INFERRED · 0% AMBIGUOUS · INFERRED: 53 edges (avg confidence: 0.85)
- Token cost: 73,631 input · 0 output

## Community Hubs (Navigation)
- Next.js App Pages
- exporter.ts
- Engine Comparison Page
- Circuit Lab 3D Scene
- Icon Components
- Transform Handles
- Shell UI Components
- Shape Geometry and CSG
- Shape Editor Actions
- Shape Editor Core
- README Product Concepts
- Dev Dependencies
- models.ts
- app.ts
- Editor
- TypeScript Config
- Arduino Simulator
- Runtime Dependencies
- Circuit Scene Builders
- Design Storage
- Circuit Editing Actions
- Thumbnails and Bounds
- curriculum.ts
- Home Screen
- mountPanels
- Build Scripts
- show
- Home.tsx
- Home Navigation API
- Circuit Panels
- npm Scripts
- panels.ts
- Wasm Asset Types
- examples.ts
- lessons.ts
- boardPins
- BOARDEMY – notes for Claude sessions
- next
- react
- has
- make
- ThemeToggle.tsx
- PanelUi
- onShow
- bounds

## God Nodes (most connected - your core abstractions)
1. `createEditor()` - 57 edges
2. `Workbench()` - 36 edges
3. `mountPanels()` - 34 edges
4. `Icon()` - 32 edges
5. `buildModel()` - 26 edges
6. `mat()` - 23 edges
7. `groundAnchors()` - 22 edges
8. `h()` - 22 edges
9. `Shape` - 20 edges
10. `$` - 20 edges

## Surprising Connections (you probably didn't know these)
- `Project facts` --references--> `bakeGroupBvh()`  [INFERRED]
  CLAUDE.md → src/shapes/geometry.ts
- `pcbWires()` --indirect_call--> `BLACK()`  [INFERRED]
  src/lab/curriculum.ts → src/lab3d/models.ts
- `onMove()` --indirect_call--> `snap()`  [INFERRED]
  src/shapes/editor.ts → src/lab3d/main.ts
- `describePin()` --calls--> `pinLabel()`  [EXTRACTED]
  src/lab3d/main.ts → src/lab/parts.ts
- `staticCtx()` --calls--> `checkDesign()`  [EXTRACTED]
  src/lab/curriculum.ts → src/lab/circuit.ts

## Import Cycles
- None detected.

## Hyperedges (group relationships)
- **Design editing and analysis flow** — readme_editor_tsx, readme_types_ts, readme_circuit_ts [INFERRED 0.75]

## Communities (45 total, 5 thin omitted)

### Community 0 - "Next.js App Pages"
Cohesion: 0.05
Nodes (84): metadata, Page(), buildPins(), renderLive(), renderProps(), startSim(), boardOutline(), bom() (+76 more)

### Community 1 - "exporter.ts"
Cohesion: 0.10
Nodes (31): manifoldInUse(), Bed, ClaudeHost, conform(), crc32(), CRC_TABLE, DownloadHandle, exportForPrint() (+23 more)

### Community 2 - "Engine Comparison Page"
Cohesion: 0.06
Nodes (54): DESIGNS, TestDesign, applyTheme(), buildModel(), camera, controls, css(), dispose() (+46 more)

### Community 3 - "Circuit Lab 3D Scene"
Cohesion: 0.03
Nodes (52): ambient, bendGeo, camera, clock, code, controls, describePin(), dlg (+44 more)

### Community 4 - "Icon Components"
Cohesion: 0.13
Nodes (28): Icon(), IconAdmin(), IconArrowRight(), IconBookmark(), IconCheck(), IconChevron(), IconClose(), IconCompass() (+20 more)

### Community 5 - "Transform Handles"
Cohesion: 0.10
Nodes (20): arcGeo, AXIS_COLOR, cone, cube, cubeEdges, DragMods, DragResult, frameMatrix() (+12 more)

### Community 6 - "Shell UI Components"
Cohesion: 0.13
Nodes (8): SketchSpinner(), buttonClass(), ButtonLink(), ButtonVariant, Panel(), Spinner(), STATE_LABEL, Tag()

### Community 7 - "Shape Geometry and CSG"
Cohesion: 0.11
Nodes (28): buildEntry(), _a, applyFlip(), _b, bakeCache, bakeCached(), bakeGroup(), bakeGroupBvh() (+20 more)

### Community 8 - "Shape Editor Actions"
Cohesion: 0.07
Nodes (8): Axis, EditorEvent, Entry, Gesture, HOME_POS, Listener, makeGroup(), newId()

### Community 9 - "Shape Editor Core"
Cohesion: 0.12
Nodes (32): createEditor(), add(), afterHistory(), applyLive(), applyTheme(), buildPlane(), captureThumb(), clearTimers() (+24 more)

### Community 10 - "README Product Concepts"
Cohesion: 0.10
Nodes (25): Arduino Uno, BOARDEMY (prototype), Bill of materials (BOM), Browser localStorage, CADEMY, Design checks, src/lab/circuit.ts (netlist, solver, checks, BOM), Circuit view (+17 more)

### Community 11 - "Dev Dependencies"
Cohesion: 0.12
Nodes (23): description, devDependencies, manifold-3d@^3.5.3, three@^0.170.0, three-bvh-csg@^0.0.17, three-mesh-bvh@^0.8.3, @types/node@^26.6.3, @types/react@^19.3.0 (+15 more)

### Community 12 - "models.ts"
Cohesion: 0.23
Nodes (39): arduino(), battery(), BLACK(), box(), buildModel(), button(), buzzer(), capacitor() (+31 more)

### Community 13 - "app.ts"
Cohesion: 0.19
Nodes (15): editor, go(), GoArg, home, lessons, panels, Screen, screens (+7 more)

### Community 14 - "Editor"
Cohesion: 0.13
Nodes (3): Editor, History, ShapeDoc

### Community 15 - "TypeScript Config"
Cohesion: 0.10
Nodes (19): compilerOptions, allowJs, esModuleInterop, incremental, isolatedModules, jsx, lib, module (+11 more)

### Community 16 - "Arduino Simulator"
Cohesion: 0.20
Nodes (9): PinMode, PinState, insertLoopYields(), pinName(), PWM_PINS, SimHost, Sketch, Stop (+1 more)

### Community 17 - "Runtime Dependencies"
Cohesion: 0.15
Nodes (11): dependencies, @fontsource/jetbrains-mono@^5.3.0, @fontsource-variable/inter@^5.3.0, react@^19.3.0, react-dom@^19.3.0, @fontsource/jetbrains-mono, @fontsource-variable/inter, react-dom (+3 more)

### Community 18 - "Circuit Scene Builders"
Cohesion: 0.26
Nodes (15): anchorWorld(), applyTheme(), buildGrid(), buildOverlay(), buildPcb(), buildWires(), cssVar(), dispose() (+7 more)

### Community 19 - "Design Storage"
Cohesion: 0.24
Nodes (17): clipboard, deleteDoc(), docKey(), fin(), KEY_CLIP, KEY_SNAP, KINDS, lastDocId() (+9 more)

### Community 20 - "Circuit Editing Actions"
Cohesion: 0.15
Nodes (16): addPart(), commit(), deleteSel(), duplicateSel(), finishWire(), groundPoint(), newId(), redo() (+8 more)

### Community 21 - "Thumbnails and Bounds"
Cohesion: 0.15
Nodes (16): outline(), defaultSize(), ungroup(), worldMatrix(), paintTiles(), css(), renderTileThumbs(), TileSpec (+8 more)

### Community 22 - "curriculum.ts"
Cohesion: 0.05
Nodes (28): BLINK_PARTS, BLINK_WIRES, blinkCode, buttonCode, CIRCUIT_LESSONS, CircuitLesson, CircuitLessonState, CircuitStep (+20 more)

### Community 23 - "Home Screen"
Cohesion: 0.20
Nodes (15): COURSE, LEVELS, ago(), CircuitInfo, greeting(), html(), mountHome(), createCard() (+7 more)

### Community 24 - "mountPanels"
Cohesion: 0.20
Nodes (25): $, closeDialog(), CONFETTI, confetti(), copyText(), DialogAction, DialogOptions, h() (+17 more)

### Community 25 - "Build Scripts"
Cohesion: 0.22
Nodes (7): esbuild@^0.25.11, esbuild, js, page, template, js, page

### Community 26 - "show"
Cohesion: 0.21
Nodes (14): leave(), show(), design, fresh(), keyOf(), newCircuit(), onHide(), openCircuitById() (+6 more)

### Community 27 - "Home.tsx"
Cohesion: 0.22
Nodes (17): Page(), IconPlus(), IconTrash(), IconUpload(), Button(), BrandMark(), Home(), Preview() (+9 more)

### Community 29 - "Circuit Panels"
Cohesion: 0.25
Nodes (9): esc(), listCircuits(), listDesigns(), refreshLesson(), renderDesigns(), renderPalette(), renderRight(), saveDesign() (+1 more)

### Community 30 - "npm Scripts"
Cohesion: 0.33
Nodes (6): scripts, build, build:3d, dev, start, typecheck

### Community 31 - "panels.ts"
Cohesion: 0.20
Nodes (8): BEDS, PrintFormat, PrintReport, BASIC, HOLES, num(), PanelsApi, tileKey()

### Community 33 - "examples.ts"
Cohesion: 0.25
Nodes (8): BLANK_CODE, blankDesign(), Example, EXAMPLES, GND_ROUTE, make(), P, W

### Community 34 - "lessons.ts"
Cohesion: 0.13
Nodes (16): flatten(), all(), board(), fitsAround(), hollows(), inside(), LessonRunner, LESSONS (+8 more)

### Community 35 - "boardPins"
Cohesion: 0.38
Nodes (7): boardPins(), isGnd(), ledWired(), netId(), pinsFrom(), throughResistor(), typeOf()

### Community 36 - "BOARDEMY – notes for Claude sessions"
Cohesion: 0.50
Nodes (3): BOARDEMY – notes for Claude sessions, Project facts, Query the knowledge graph first

### Community 37 - "next"
Cohesion: 0.50
Nodes (3): nextConfig, next@^16.3.6, next

### Community 38 - "react"
Cohesion: 0.24
Nodes (9): react, asPoints(), PointList(), Lede(), PageHeader(), plain(), EmptyState(), Why() (+1 more)

### Community 41 - "ThemeToggle.tsx"
Cohesion: 0.26
Nodes (12): IconMoon(), IconSun(), subscribe(), ThemeSetting(), ThemeToggle(), Segmented(), applyThemeChoice(), currentTheme() (+4 more)

### Community 43 - "onShow"
Cohesion: 0.50
Nodes (4): fit(), flyTo(), onShow(), resize()

### Community 44 - "bounds"
Cohesion: 0.50
Nodes (4): overlapsRect(), bounds(), overlapXZ(), throughWall()

## Ambiguous Edges - Review These
- `src/lab/Editor.tsx (the editor)` → `PCB view`  [AMBIGUOUS]
  README.md · relation: implements
- `src/lab/sim.ts (sketch translator and Arduino runtime)` → `DC solver`  [AMBIGUOUS]
  README.md · relation: references

## Knowledge Gaps
- **8 isolated node(s):** `src/lab/Home.tsx (design list and starter projects)`, `src/lab/parts.ts (part definitions)`, `src/lab/types.ts (design data model)`, `UI kit and theme (src/components, src/lib, globals.css)`, `Arduino Uno` (+3 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 297 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **5 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `three` connect `Dev Dependencies` to `exporter.ts`, `Engine Comparison Page`, `Circuit Lab 3D Scene`, `Transform Handles`, `Shape Geometry and CSG`, `Shape Editor Actions`, `models.ts`, `Thumbnails and Bounds`?**
  _High betweenness centrality (0.175) - this node is a cross-community bridge._
- **Are the 10 inferred relationships involving `createEditor()` (e.g. with `add()` and `applyTheme()`) actually correct?**
  _`createEditor()` has 10 INFERRED edges - model-reasoned connections that need verification._
- **What connects `src/lab/Home.tsx (design list and starter projects)`, `src/lab/parts.ts (part definitions)`, `src/lab/types.ts (design data model)` to the rest of the system?**
  _8 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `Next.js App Pages` be split into smaller, more focused modules?**
  _Cohesion score 0.053479381443298966 - nodes in this community are weakly interconnected._
- **Why does `createEditor()` connect `Shape Editor Core` to `Transform Handles`, `Shape Geometry and CSG`, `Shape Editor Actions`, `bounds`, `app.ts`, `Editor`, `Design Storage`, `Thumbnails and Bounds`?**
  _High betweenness centrality (0.070) - this node is a cross-community bridge._

### Low-confidence Hints
_AMBIGUOUS edges — the extractor was unsure. Verify before acting on these._

- **What is the exact relationship between `src/lab/Editor.tsx (the editor)` and `PCB view`?**
  _Edge tagged AMBIGUOUS (relation: implements) - confidence is low._
- **What is the exact relationship between `src/lab/sim.ts (sketch translator and Arduino runtime)` and `DC solver`?**
  _Edge tagged AMBIGUOUS (relation: references) - confidence is low._