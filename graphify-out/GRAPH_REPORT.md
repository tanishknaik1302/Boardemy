# Graph Report - pcb-arduino-academy  (2026-11-28)

## Corpus Check
- 54 files · ~83,141 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 8 file(s) not represented in the graph (top: .css 6, (none) 1, .ico 1)

## Summary
- 1069 nodes · 2517 edges · 46 communities (40 shown, 6 thin omitted)
- Extraction: 98% EXTRACTED · 2% INFERRED · 0% AMBIGUOUS · INFERRED: 59 edges (avg confidence: 0.85)
- Token cost: 73,631 input · 0 output

## Graph Freshness
- Built from commit: `ceaccdb0`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- app.ts
- exporter.ts
- compare/main.ts
- Circuit Lab 3D Scene
- Icon Components
- sandbox/main.ts
- Shell UI Components
- Shape Geometry and CSG
- handles.ts
- createEditor
- README Product Concepts
- Dev Dependencies
- models.ts
- store.ts
- circuit.ts
- TypeScript Config
- Arduino Simulator
- dependencies
- Circuit Scene Builders
- blocks.ts
- renderPanels
- panels.ts
- curriculum.ts
- mountPanels
- build-sandbox.mjs
- Build Scripts
- editor.ts
- Home.tsx
- Home Navigation API
- Graphics.tsx
- npm Scripts
- commit
- Wasm Asset Types
- parts.ts
- shapes/tutorials.ts
- boardPins
- openDesign
- next
- Editor.tsx
- has
- make
- home.ts
- PanelUi
- BOARDEMY – notes for Claude sessions
- inputOf
- Design

## God Nodes (most connected - your core abstractions)
1. `createEditor()` - 58 edges
2. `mountPanels()` - 37 edges
3. `Workbench()` - 36 edges
4. `Icon()` - 32 edges
5. `h()` - 27 edges
6. `buildModel()` - 26 edges
7. `Shape` - 25 edges
8. `mat()` - 23 edges
9. `groundAnchors()` - 22 edges
10. `$` - 22 edges

## Surprising Connections (you probably didn't know these)
- `Project facts` --references--> `bakeGroupBvh()`  [INFERRED]
  CLAUDE.md → src/shapes/geometry.ts
- `pcbWires()` --indirect_call--> `BLACK()`  [INFERRED]
  src/lab/curriculum.ts → src/lab3d/models.ts
- `Example` --references--> `Design`  [EXTRACTED]
  src/lab/examples.ts → src/lab/types.ts
- `startShapeEngine()` --indirect_call--> `bakeGroupManifold()`  [INFERRED]
  src/shapes/engine.ts → src/shapes/csg-manifold.ts
- `staticCtx()` --calls--> `checkDesign()`  [EXTRACTED]
  src/lab/curriculum.ts → src/lab/circuit.ts

## Import Cycles
- None detected.

## Hyperedges (group relationships)
- **Design editing and analysis flow** — readme_editor_tsx, readme_types_ts, readme_circuit_ts [INFERRED 0.75]

## Communities (46 total, 6 thin omitted)

### Community 0 - "app.ts"
Cohesion: 0.15
Nodes (17): editor, go(), GoArg, home, lessons, panels, Screen, screens (+9 more)

### Community 1 - "exporter.ts"
Cohesion: 0.10
Nodes (32): printSolidManifold(), manifoldInUse(), Bed, ClaudeHost, conform(), crc32(), CRC_TABLE, DownloadHandle (+24 more)

### Community 2 - "compare/main.ts"
Cohesion: 0.06
Nodes (51): DESIGNS, TestDesign, applyTheme(), buildModel(), camera, controls, css(), dispose() (+43 more)

### Community 3 - "Circuit Lab 3D Scene"
Cohesion: 0.04
Nodes (48): ambient, bendGeo, camera, clock, code, controls, dlg, Drag (+40 more)

### Community 4 - "Icon Components"
Cohesion: 0.07
Nodes (44): metadata, viewport, Icon(), IconAdmin(), IconArrowRight(), IconBookmark(), IconCheck(), IconChevron() (+36 more)

### Community 5 - "sandbox/main.ts"
Cohesion: 0.12
Nodes (18): mountBlocks(), run(), pageIsDark(), ALL_TUTORIALS, blocksHost, editor, isDark(), lessons (+10 more)

### Community 6 - "Shell UI Components"
Cohesion: 0.09
Nodes (15): asPoints(), PointList(), SketchSpinner(), Lede(), PageHeader(), plain(), buttonClass(), ButtonLink() (+7 more)

### Community 7 - "Shape Geometry and CSG"
Cohesion: 0.12
Nodes (27): _a, applyFlip(), _b, bakeCache, bakeCached(), bakeGroup(), bakeGroupBvh(), baseCache (+19 more)

### Community 8 - "handles.ts"
Cohesion: 0.05
Nodes (24): Run, Editor, arcGeo, AXIS_COLOR, cone, cube, cubeEdges, DragMods (+16 more)

### Community 9 - "createEditor"
Cohesion: 0.11
Nodes (34): createEditor(), add(), afterHistory(), applyLive(), applyTheme(), buildEntry(), buildPlane(), captureThumb() (+26 more)

### Community 10 - "README Product Concepts"
Cohesion: 0.10
Nodes (25): Arduino Uno, BOARDEMY (prototype), Bill of materials (BOM), Browser localStorage, CADEMY, Design checks, src/lab/circuit.ts (netlist, solver, checks, BOM), Circuit view (+17 more)

### Community 11 - "Dev Dependencies"
Cohesion: 0.12
Nodes (23): description, devDependencies, manifold-3d@^3.5.3, three@^0.170.0, three-bvh-csg@^0.0.17, three-mesh-bvh@^0.8.3, @types/node@^26.6.3, @types/react@^19.3.0 (+15 more)

### Community 12 - "models.ts"
Cohesion: 0.23
Nodes (39): arduino(), battery(), BLACK(), box(), buildModel(), button(), buzzer(), capacitor() (+31 more)

### Community 13 - "store.ts"
Cohesion: 0.20
Nodes (20): leave(), show(), openDesign(), panels, LessonRunner, deleteDoc(), docKey(), fin() (+12 more)

### Community 14 - "circuit.ts"
Cohesion: 0.21
Nodes (17): buildNets(), checkDesign(), DSU, echoMicros(), evaluate(), Evaluation, gauss(), Junction (+9 more)

### Community 15 - "TypeScript Config"
Cohesion: 0.10
Nodes (19): compilerOptions, allowJs, esModuleInterop, incremental, isolatedModules, jsx, lib, module (+11 more)

### Community 16 - "Arduino Simulator"
Cohesion: 0.19
Nodes (10): startSim(), PinMode, PinState, insertLoopYields(), pinName(), PWM_PINS, SimHost, Sketch (+2 more)

### Community 17 - "dependencies"
Cohesion: 0.18
Nodes (11): dependencies, blockly@^12.5.1, @fontsource/jetbrains-mono@^5.3.0, @fontsource-variable/inter@^5.3.0, next@^16.3.6, react@^19.3.0, react-dom@^19.3.0, blockly (+3 more)

### Community 18 - "Circuit Scene Builders"
Cohesion: 0.24
Nodes (16): anchorWorld(), applyTheme(), buildGrid(), buildOverlay(), buildPcb(), buildPins(), buildWires(), cssVar() (+8 more)

### Community 19 - "blocks.ts"
Cohesion: 0.07
Nodes (37): add(), BlockError, C, call(), chain(), clamp(), COLOR_NAMES, ColorName (+29 more)

### Community 20 - "renderPanels"
Cohesion: 0.20
Nodes (10): fit(), flyTo(), onHide(), onShow(), renderPanels(), renderTop(), resize(), setStatus() (+2 more)

### Community 21 - "panels.ts"
Cohesion: 0.13
Nodes (23): outline(), Axis, BEDS, PrintFormat, PrintReport, defaultSize(), ungroup(), worldMatrix() (+15 more)

### Community 22 - "curriculum.ts"
Cohesion: 0.05
Nodes (27): BLINK_PARTS, BLINK_WIRES, blinkCode, buttonCode, CIRCUIT_LESSONS, CircuitLessonState, CircuitStep, CourseItem (+19 more)

### Community 23 - "mountPanels"
Cohesion: 0.15
Nodes (30): $, closeDialog(), CONFETTI, confetti(), confirmDialog(), copyText(), DialogAction, DialogOptions (+22 more)

### Community 24 - "build-sandbox.mjs"
Cohesion: 0.25
Nodes (6): dialog, head, js, lab, screen, template

### Community 25 - "Build Scripts"
Cohesion: 0.22
Nodes (7): esbuild@^0.25.11, esbuild, js, page, template, js, page

### Community 26 - "editor.ts"
Cohesion: 0.07
Nodes (7): EditorEvent, Entry, Gesture, HOME_POS, Listener, clipboard, KEY_SNAP

### Community 27 - "Home.tsx"
Cohesion: 0.20
Nodes (19): Page(), IconTrash(), ThemeToggle(), Button(), Tag(), boardOutline(), BrandMark(), Home() (+11 more)

### Community 29 - "Graphics.tsx"
Cohesion: 0.20
Nodes (15): react, PartThumb(), ArduinoCircuit(), ArduinoPcb(), BODY, G, GenericPart(), headerStrip() (+7 more)

### Community 30 - "npm Scripts"
Cohesion: 0.33
Nodes (6): scripts, build, build:3d, dev, start, typecheck

### Community 31 - "commit"
Cohesion: 0.18
Nodes (13): addPart(), commit(), deleteSel(), duplicateSel(), finishWire(), groundPoint(), newId(), redo() (+5 more)

### Community 33 - "parts.ts"
Cohesion: 0.10
Nodes (23): CircuitLesson, BLANK_CODE, Example, GND_ROUTE, P, W, arduinoPins, BAND (+15 more)

### Community 34 - "shapes/tutorials.ts"
Cohesion: 0.06
Nodes (67): all(), bot(), box(), Box, clone(), corners(), grouped(), legs() (+59 more)

### Community 35 - "boardPins"
Cohesion: 0.38
Nodes (7): boardPins(), isGnd(), ledWired(), netId(), pinsFrom(), throughResistor(), typeOf()

### Community 36 - "openDesign"
Cohesion: 0.19
Nodes (13): design, fresh(), keyOf(), newCircuit(), openCircuitById(), openDesign(), openStarter(), refreshLesson() (+5 more)

### Community 38 - "Editor.tsx"
Cohesion: 0.13
Nodes (26): metadata, Page(), describePin(), renderRight(), bom(), netlistText(), CodeEditor(), distToSeg() (+18 more)

### Community 41 - "home.ts"
Cohesion: 0.17
Nodes (19): COURSE, LEVELS, ago(), CircuitInfo, greeting(), html(), mountHome(), createCard() (+11 more)

### Community 43 - "BOARDEMY – notes for Claude sessions"
Cohesion: 0.50
Nodes (3): BOARDEMY – notes for Claude sessions, Project facts, Query the knowledge graph first

### Community 44 - "inputOf"
Cohesion: 0.20
Nodes (11): esc(), frame(), listCircuits(), listDesigns(), liveFor(), renderDesigns(), renderLive(), renderPalette() (+3 more)

### Community 45 - "Design"
Cohesion: 0.33
Nodes (6): IoState, Issue, Netlist, CircuitCtx, Observer, Design

## Ambiguous Edges - Review These
- `src/lab/Editor.tsx (the editor)` → `PCB view`  [AMBIGUOUS]
  README.md · relation: implements
- `src/lab/sim.ts (sketch translator and Arduino runtime)` → `DC solver`  [AMBIGUOUS]
  README.md · relation: references

## Knowledge Gaps
- **8 isolated node(s):** `src/lab/Home.tsx (design list and starter projects)`, `src/lab/parts.ts (part definitions)`, `src/lab/types.ts (design data model)`, `UI kit and theme (src/components, src/lib, globals.css)`, `Arduino Uno` (+3 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 350 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **6 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `three` connect `Dev Dependencies` to `exporter.ts`, `compare/main.ts`, `Circuit Lab 3D Scene`, `Shape Geometry and CSG`, `handles.ts`, `models.ts`, `panels.ts`, `editor.ts`?**
  _High betweenness centrality (0.137) - this node is a cross-community bridge._
- **Are the 10 inferred relationships involving `createEditor()` (e.g. with `add()` and `applyTheme()`) actually correct?**
  _`createEditor()` has 10 INFERRED edges - model-reasoned connections that need verification._
- **What connects `src/lab/Home.tsx (design list and starter projects)`, `src/lab/parts.ts (part definitions)`, `src/lab/types.ts (design data model)` to the rest of the system?**
  _8 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `exporter.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.09982174688057041 - nodes in this community are weakly interconnected._
- **Why does `createEditor()` connect `createEditor` to `app.ts`, `shapes/tutorials.ts`, `sandbox/main.ts`, `Shape Geometry and CSG`, `handles.ts`, `store.ts`, `blocks.ts`, `panels.ts`, `editor.ts`?**
  _High betweenness centrality (0.079) - this node is a cross-community bridge._

### Low-confidence Hints
_AMBIGUOUS edges — the extractor was unsure. Verify before acting on these._

- **What is the exact relationship between `src/lab/Editor.tsx (the editor)` and `PCB view`?**
  _Edge tagged AMBIGUOUS (relation: implements) - confidence is low._
- **What is the exact relationship between `src/lab/sim.ts (sketch translator and Arduino runtime)` and `DC solver`?**
  _Edge tagged AMBIGUOUS (relation: references) - confidence is low._