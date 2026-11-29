# BOARDEMY (prototype)

A local circuit, PCB and Arduino design playground. It runs only on this computer: no accounts, no database, no environment variables, nothing hosted. Designs are saved in the browser's localStorage.

## Run

```bash
npm install
npm run dev
```

Open <http://localhost:3100>.

## What it does

- **Circuit view**: drag an Arduino Uno, LEDs, resistors, push buttons, potentiometers and piezo buzzers onto the board. Click a pin, then another pin, to wire them; click empty space on the way to add bends.
- **PCB view**: the same design as an Arduino shield, with footprints, pads, copper traces on top or bottom layers and the board outline in mm.
- **Code + simulation**: write the sketch (C++ subset: variables, arrays, functions, if/for/while, `#define`) and press Start simulation. LEDs light, buttons can be held, knobs turned, buzzers play, and `Serial.print` goes to the serial monitor.
- **Checks**: unconnected pins, LEDs without a resistor (with the current they would draw), short circuits, floating button inputs, crossing traces on one layer and overlapping parts.
- **Parts list**: bill of materials and netlist, downloadable. Export/Import a design as JSON.

## Layout

```
src/lab/types.ts      design data model
src/lab/parts.ts      part definitions, pins, reference designators
src/lab/circuit.ts    netlist, DC solver, design checks, BOM
src/lab/sim.ts        sketch translator and Arduino runtime
src/lab/Graphics.tsx  part drawings (circuit and PCB looks)
src/lab/Editor.tsx    the editor
src/lab/Home.tsx      design list and starter projects
src/components, src/lib, src/app/globals.css   UI kit and theme reused from CADEMY
```

The simulator is a teaching model, not SPICE: it solves DC voltages with LEDs as a forward voltage plus a small resistance, and treats PWM as brightness scaled by duty cycle.

---

# SANDBOX (second project in this repo)

A free 3D design sandbox for kids, built on BOARDEMY's 3D designer: drag shapes, or build designs with Google Blockly blocks, follow six step-by-step tutorials, and print the result. Light and dark mode.

```bash
npm run build:sandbox   # writes dist/sandbox.artifact.html and public/sandbox.html
```

Open <http://localhost:3100/sandbox.html> with the dev server running, or open `public/sandbox.html` straight in a browser.

Its code lives in [`src/sandbox/`](src/sandbox/) and its own notes are in [`src/sandbox/README.md`](src/sandbox/README.md). It reuses the 3D editor in `src/shapes/` without changing it.

---

## How this was built

Readable records of the Claude Code sessions used to build this repo are in [`docs/sessions/`](docs/sessions/).
