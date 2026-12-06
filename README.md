<div align="center">

# BOARDEMY

**A maker studio for kids: design in 3D, wire up an Arduino, turn it into a PCB, and print a case for it.**

Tinkercad-style 3D modelling · a real-time Arduino and circuit simulator · a 13-lesson electronics course · Blockly coding

![TypeScript](https://img.shields.io/badge/TypeScript-6-3178c6?logo=typescript&logoColor=white)
![three.js](https://img.shields.io/badge/three.js-0.170-000000?logo=threedotjs&logoColor=white)
![Manifold](https://img.shields.io/badge/geometry-Manifold%20(WASM)-6a4fbf)
![Blockly](https://img.shields.io/badge/Blockly-12-4285f4?logo=google&logoColor=white)
![esbuild](https://img.shields.io/badge/bundled%20with-esbuild-ffcf00?logo=esbuild&logoColor=black)
![Runs offline](https://img.shields.io/badge/backend-none%20(runs%20in%20the%20browser)-2ea44f)

<img src="docs/images/home.jpg" alt="BOARDEMY home screen with 3D design, circuits, lessons and tutorials" width="820">

</div>

---

## What's inside

| | |
|---|---|
| <img src="docs/images/tutorial-rocket.jpg" alt="Building a rocket ship in the 3D workspace with the tutorial card" width="420"> | **3D design workspace**<br>Drop boxes, cylinders, cones, wedges, rings, text and more; resize, turn, mirror and line them up; cut holes and **Group** them into one solid. Export **STL** or colour **3MF** files ready for a slicer. |
| <img src="docs/images/circuit-lesson.jpg" alt="A motor driven through a transistor, simulated in the circuit lab" width="420"> | **Circuit and Arduino lab**<br>Wire 24 parts onto an Arduino Uno in 3D, write the sketch, and press **Start simulation**: LEDs glow, servos turn, motors spin, the LCD prints and the serial monitor talks back. A **PCB view** turns the same design into a two-layer board. |
| <img src="docs/images/sandbox-blocks.jpg" alt="SANDBOX: a castle built with Blockly blocks" width="420"> | **SANDBOX**<br>A free-build version of the 3D workspace with **Google Blockly**: snap blocks together (loops, variables, patterns) and press **Run** to build designs with code. |

## Highlights

- **Watertight solid geometry.** Groups and print files are computed with [Manifold](https://github.com/elalish/manifold) compiled to WebAssembly, so every exported mesh is closed and every edge is shared by exactly two triangles. The engine loads in the background; [three-bvh-csg](https://github.com/gkjohnson/three-bvh-csg) is a fallback if WASM is unavailable. Grouping a text keychain went from about 2.4 s to around 10 ms.
- **A circuit simulator written from scratch.** Netlists come from a union-find over wires; a nodal-analysis DC solver iterates diode, LED and transistor states until they settle; PWM is modelled as duty cycle. The Arduino sketch (a C++ subset) is translated to async JavaScript, so `delay()` works in real time, with `Servo`, `LiquidCrystal_I2C`, `Adafruit_NeoPixel` and `pulseIn` built in.
- **Design checks like a real ERC/DRC.** It flags short circuits, LEDs without a resistor (with the current they would draw), floating inputs, a motor driven straight from a pin, a missing flyback diode, swapped power wires, and crossing traces on the same PCB layer.
- **Lessons that check themselves.** Every step of every lesson ticks off automatically: from the design, from the code, or from what actually happened while the simulation ran (an observer records it). Each lesson has a "Why it works" panel, hints, and a worked answer.
- **Guided 3D tutorials** (Rocket ship, Birdhouse) with a picture of the finished design and a **Show me this step** button.
- **Single-file builds.** Each app bundles three.js, Manifold's WASM and all its code into one self-contained HTML file that opens straight from disk.
- **Light and dark themes**, keyboard shortcuts, undo/redo and autosave. Everything is saved in the browser: no accounts, no server, no tracking.

## The course

| Level | Lessons |
|---|---|
| **Beginner** | Blink an LED · Button controls an LED · Knob dims an LED · Night light (LDR) · Buzzer tunes |
| **Builder** | Servo sweep · Thermometer (TMP36) · Distance alarm (HC-SR04) · Traffic light · RGB mood lamp |
| **Inventor** | Motor with a transistor · Make it a PCB (layers and vias) · Print a case for your circuit (3D) |

Plus five 3D lessons (first shape, house, hole, snowman, name keychain), two in-between tutorials, and ten ready-made example circuits (7-segment counter, LCD thermometer, NeoPixel rainbow, motion alarm, battery torch and more).

Every lesson is tested automatically: its worked answer must pass every step, and the starter and a typical mistake (no resistor, a floating input, a wrong pin...) must not.

## Quick start

```bash
npm install
npm run dev            # http://localhost:3100
```

Open **<http://localhost:3100/boardemy-3d.html>** for BOARDEMY, or **<http://localhost:3100/sandbox.html>** for SANDBOX.

Build the single-file apps:

```bash
npm run build:3d       # dist/boardemy-3d.artifact.html, public/boardemy-3d.html
npm run build:sandbox  # dist/sandbox.artifact.html, public/sandbox.html
npm run typecheck
```

The built `public/*.html` files also work offline: just open them in a browser.

## How it's built

```
src/shapes/      3D workspace: editor, handles, geometry, Manifold engine, exporter (STL/3MF),
                 lessons, tutorials, home screen
src/lab/         circuits: parts, netlist + DC solver + checks, sketch runtime, curriculum, examples
src/lab3d/       app shell and the 3D circuit workspace (models, PCB view, lesson card)
src/sandbox/     SANDBOX: Blockly blocks and the sandbox shell
src/compare/     a test page comparing three-bvh-csg and Manifold side by side
scripts/         esbuild scripts that produce the single-file HTML apps
```

| Area | Tech |
|---|---|
| Rendering, camera, picking | three.js |
| Solid geometry (CSG, print solids) | Manifold (WebAssembly), three-bvh-csg as fallback |
| Block coding | Google Blockly |
| Language and bundling | TypeScript, esbuild (WASM inlined) |
| Original 2D editor | Next.js + React (`src/app`, `src/lab/Editor.tsx`) |

## How this was built

BOARDEMY and SANDBOX were designed and directed by me and built with AI pair-programming. The prompts I used and a readable session log are in [`docs/sessions/`](docs/sessions/).

The simulator is a teaching model, not SPICE: it solves DC voltages and treats PWM as brightness scaled by the duty cycle, which is right for learning but not for analogue circuit design.
