# My prompts to Claude Code

These are the prompts I typed to Claude Code while building **BOARDEMY** and **SANDBOX**, in order. They are copied as I typed them, typos included; a few are trimmed to just their building part. Only prompts about building the apps are listed. I left out small talk, "open it" style navigation, questions about token use, and the prompts about sharing these chats.

Claude Code did the coding from these prompts: reading the existing code, writing new code, building, and checking the result in a browser.

---

## 1. BOARDEMY: the first prototype (9–10 Nov 2026)

Started from my earlier project, CADEMY (an Onshape CAD learning app), reusing its code for a PCB / Arduino design app.

> hello claude code,
>
> take the code from onshape cad academy and use it to create something else, on my own local hosted browser. I dont want you to spend all effort creating another application, what I want u to do is take the code and effort we have already used and use it to make something new
>
> what I want is an application very similar to onshape cad academy but it is for designing PCBs and arduino, this is just the prototype so it doesnt need to be anything too powerful just for reference show me waht you can do.

> make sure its not an app hosted on any device, make sure its not linked physically to cademy in any way just another local hosted app, no neon or vercel or environemntal variables included just the raw data and application itnerface but i want to be able to create in it similar to tinkercad or onshape type only do waht is necessaay

> can u make the designing 3d

> and make it an artifact

> tell me only tell me is it possible to mak eit so i can create shapes and extrude and those kinda features

> make like similar interface to tinkercad yk  where a child can learn to how to make, similar features
>
> if u need anything go through github and find open source libraries that can contribute if uy really need it

## 2. 3D printing export (12 Nov 2026)

> can you add features to be exportable so i can export designs i make and be able to 3d print them
>
> after that make a doc and put for the first, the code for the 3d shapes and 2nd the code that will export the object and actually 3d print it

> just finish the website and then add the code I requested into a doc

## 3. Research: libraries and real-world parts (13–16 Nov 2026)

These questions decided which geometry library the app uses.

> Can you give me details of what libraries it used to add the capabilities of printing and all

> only answer my question waht components are on a pcb and arduion

> nolike in real life

> explain manifold.js library only explain

> three.js vs manifold.js

> My research says that we also need to use library called manifold.js library. Can you do whatever your did so far in manifold and try to understand what is the difference
>
> show both

> what are key differences

> so which should i use for the app

> wait so why is age size bigger if it creates smaller files

> what are drawbacks with manifold

> why do we convert to three and back wehy not just manifold

> so use three manifold or both

**Outcome:** both. three.js draws the 3D scene, and Manifold does the solid maths for grouping, holes and watertight 3D-print files. three-bvh-csg is kept as a fallback.

## 4. Own project, GitHub and a bigger course (16 Nov 2026)

> can u add this to a new environment so i can isolate this project and add graphiphy to this proejct to save consumption. Now that we have these projects in github use manifold where it would be more efficient and three when efficient. Once they run tell me and im going to commit it to github

> ok surely we make this more advanced and add more parts for pcb and arduino too right, make sure curriculum wroks to match and teach

> ok make a repo now and push it do you bhave access to my main account on github?

## 5. BOARDEMY Tutorials tab (29 Nov 2026)

> Make a few complex designs not took complex but in between something easy and advanced and then make a tutorial for that design in boardemy make a tab on the home page where it says tutorials and have it for 2 different designs. The user should be able to create that design in their 3d space like the one similar to tinkercad before you start this cross check the designs with me before making them

## 6. SANDBOX (29 Nov 2026)

SANDBOX was asked for in the BOARDEMY chat. Claude Code passed it to a new session with this brief, based on my request: the same 3D editor as a free sandbox, plus Google Blockly blocks for building designs, with the two tutorials included, reusing the existing code to keep token use low. My prompts in that session:

> good make a nother few desigsn and also expand the blockly librqary also make the ui white and blue make it easy to percieve

> add more tutorials and make light and dark mode

> what libraries used in this

> wb manifold and three

> ok can u make it so that it updates and puoshes to github but since this is another project can u make different sections fo the github repostisotry

---

A readable summary of what was built in the SANDBOX session is in [2026-11-sandbox.md](2026-11-sandbox.md).
