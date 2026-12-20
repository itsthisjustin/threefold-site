# ThreeFold vs. ThreeRT

**ThreeFold gives you a playable game, the source code to make it your
own, and automated playtests you can run after every change.**

Start with one of [five games](starters.md) that already support touch,
keyboard and controllers. Build your own levels in Three.js, change the
rules in TypeScript and share a web build with friends.

**Ship native games for desktop, mobile, and consoles with no web runtime
or web dependencies.** ThreeFold converts your scenes into game resources
and compiles TypeScript to Lua. Defold, the native game engine, runs your
game without a browser, WebView or JavaScript engine. Three.js and Node.js
stay on your development machine.

You or your coding agent can also [automate a playtest](verification.md#2-scripted-gameplay-tours-tour).
For example, after changing the layout of a station, run the game and
check that the player can still reach a drawer, pick up the fuse inside
and finish the puzzle. The test reports which step failed.

[**ThreeRT**](https://github.com/meshy-dev/ThreeRT) also builds standalone
native apps. Its [desktop runtime](https://github.com/meshy-dev/ThreeRT/blob/main/docs/RENDERING-METHODS.md)
runs JavaScript, a good fit if you want to keep an existing Three.js game
loop. It also offers hardware ray tracing on supported GPUs.

## Build a level with repeated objects

Consider a railway with trees along the track, markers that come and go,
and parcels the player can unload.

<div class="guide-examples">
  <figure class="guide-game">
    <img src="../images/pines-shared.png" alt="The Defold forest scene with a cabin and shadows on a clearing" width="1280" height="720" />
    <figcaption><span>234 trees use two shared shapes.</span><a href="../scenes/pines.js">Forest source</a></figcaption>
  </figure>
  <figure class="guide-game">
    <img src="../images/freight-arrived.png" alt="A wagon carries two spawned parcels away from the original on the loading dock" width="1280" height="720" />
    <figcaption><span>Two copies ride the wagon.</span><a href="../scenes/scripts/wagon.ts">Wagon script</a></figcaption>
  </figure>
</div>

- **Trees.** In ThreeFold, build the forest with ordinary `THREE.Mesh`
  objects. The compiler detects [eligible repetitions](instancing.md#automatic-sharing)
  and shares geometry across the camera and shadow passes. The pine
  example uses **1,235 stored vertices instead of 65,724** with six
  batches either way. `threefold inspect` explains the compiler’s choice.
- **Markers.** Use a [pool](instancing.md#reuse-pool-slots) for a bounded
  number of visuals. Acquire a slot, change its transform or tint and
  release it. A stale handle cannot move the next marker in that slot.
- **Parcels.** Make one [spawnable template](spawning.md). Scripts can
  clone it, attach the copy to the wagon, unload it and destroy it.
  ThreeFold generates the Defold factory and connects each copy to
  collision, picking and a fresh instance of the gameplay script.

In ThreeRT you can create and reparent Three.js objects directly, generate
new geometry at runtime and keep using [`setMatrixAt` and `setColorAt`](https://github.com/meshy-dev/ThreeRT/blob/main/webgpu/HYBRID.md#instance-change-tracking).
Its [Android renderer](https://github.com/meshy-dev/ThreeRT/blob/main/docs/RENDERING-METHODS.md#android-native-rasterization)
can also merge adjacent instances. ThreeFold gives up some of that runtime
flexibility. Its factories use rigid templates with a fixed capacity.

## Check the cost of a scene

These are two builds of the **same ThreeFold scene** with 10,000 ordinary
box meshes on an Apple M4 Pro. The [benchmark](instancing.md#automatic-sharing-of-ordinary-meshes)
records three launches per variant and compares the rendered images.

| Measure | Merged geometry | Automatic sharing |
| --- | ---: | ---: |
| Uncompressed native resources | 22.05 MB | 1.62 MB |
| Resident memory | 184.8 MiB | 127.1 MiB |
| Median frame interval | 2.20 ms | 2.05 ms |
| 95th percentile frame interval | 13.30 ms | 14.88 ms |

Sharing saved storage and memory, while the 95th percentile interval grew.
Both versions averaged about 16.67 ms in WebGL 2 on Metal. We have no
equivalent ThreeRT timing for this scene.

## Choose a renderer

Both support glTF, physically based materials, shadows, skeletal animation,
morph targets and instancing.

ThreeFold turns supported [GLSL shaders and render passes](authoring.md#custom-shaders-and-render-passes)
into Defold resources. Built-in materials use Three.js ACES filmic tone
mapping and sRGB output. Across three poses in the [probe room](roadmap.md#light-probe-interpolation),
the mean RGB difference between Defold and the Three.js reference fell
from **3.82% to 0.11%** when we changed the color transform. Use
`threefold compare` on your own lighting and materials.

ThreeRT offers [WebGPU, a path tracer and an experimental hybrid renderer](https://github.com/meshy-dev/ThreeRT/blob/main/docs/RENDERING-METHODS.md).
Its [path tracer](https://github.com/meshy-dev/ThreeRT/blob/main/packages/three/README.md#supported-threejs-surface)
supports clearcoat, transmission and sheen. ThreeFold warns when you use
those `MeshPhysicalMaterial` features. Check your target hardware and
renderer before choosing a material pipeline.

## Test and ship

ThreeFold’s [tours](verification.md#2-scripted-gameplay-tours-tour)
can drive the compiled game, check which parcel a ray hits, capture
screenshots and report the step where a check failed. ThreeRT’s
[gameplay package](https://github.com/meshy-dev/ThreeRT/blob/main/packages/gameplay/README.md)
lets you replay event logs and verify state changes in JavaScript.

Try the examples in a ThreeFold game after `npm install` with SDK 0.1.2
or later. The first two commands show what automatic sharing changes.
The tours exercise slot reuse and the parcel lifecycle.

```sh
npx threefold inspect node_modules/threefold/scenes/pines.js --json
npx threefold inspect node_modules/threefold/scenes/pines.js --set merged=true --json
npx threefold tour node_modules/threefold/scenes/instance_pool.js --tour reuse
npx threefold tour node_modules/threefold/scenes/freight.js --tour delivery
```

Both projects target desktop and mobile. ThreeFold can also [export a
Defold project](cli.md#debug-a-standalone-game) for approved developers
using Defold’s [Xbox, PlayStation and Switch integrations](https://defold.com/2026/10/12/Defold-adds-support-for-Microsoft-Xbox/).
ThreeRT documents [experimental ports](https://github.com/meshy-dev/ThreeRT/blob/main/console/README.md)
for PS3, PS Vita and Nintendo 3DS.
