// The hero orb: a big morphing dot-matrix cube with the gallery's screenshots
// orbiting it as large curved cards. The card nearest the viewer swells and glows. Drag to spin it; click a card
// to open it in the gallery. The cards are whatever the gallery lists
// (.thumb-btn[data-src]), so adding a screenshot there adds it here.

import * as THREE from './vendor/three.module.js';

const host = document.getElementById('knot');
const canvas = document.getElementById('knot-canvas');
const thumbs = [...document.querySelectorAll('.thumb-btn[data-src]')];

function start() {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setClearColor(0x000000, 0);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 50);
  const CAM = 8.6;
  camera.position.set(0, 0, CAM);
  const rig = new THREE.Group();                     // everything that turns
  scene.add(rig);

  const HOLO = /* glsl */ `
    vec3 holo(float x) {                             // the site's colour-shift, pastel
      vec3 c = 0.5 + 0.5 * cos(6.28318 * (x + vec3(0.0, 0.33, 0.67)));
      return mix(vec3(0.8), c, 0.6) * vec3(0.95, 1.0, 1.07);
    }`;
  const time = { value: 0 }, pulse = { value: 0 };   // pulse: a kick when the front card changes or on drag

  // The core: a cube of dark metal that never quite holds its shape: its corners
  // sharpen and soften, it twists about its axis and waves run across its faces
  const CORE = 0.86;                                 // half its edge
  const core = new THREE.Mesh(
    new THREE.BoxGeometry(CORE * 2, CORE * 2, CORE * 2, 48, 48, 48),
    new THREE.ShaderMaterial({
      uniforms: { uTime: time, uPulse: pulse },
      vertexShader: /* glsl */ `
        uniform float uTime, uPulse;
        varying vec3 vN, vV; varying vec2 vUv;
        float bump(vec3 p) {                         // three slow travelling waves
          return sin(p.x * 3.1 + uTime * 0.9) * sin(p.y * 2.7 - uTime * 0.7) * 0.5
               + sin(p.z * 4.3 + p.x * 2.0 + uTime * 1.3) * 0.3
               + sin(p.y * 6.0 - p.z * 3.0 - uTime * 1.7) * 0.2;
        }
        vec3 morph(vec3 n) {
          float k = 7.0 + 3.5 * sin(uTime * 0.45);   // 3.5 (soft) to 10.5 (hard cube)
          vec3 a = abs(n) + 1e-4;
          float r = pow(pow(a.x, k) + pow(a.y, k) + pow(a.z, k), -1.0 / k);
          vec3 p = n * r * ${CORE.toFixed(2)} * (1.0 + (0.05 + 0.14 * uPulse) * bump(n * 1.6));
          float w = p.y * (0.85 * sin(uTime * 0.37) + 0.8 * uPulse);   // twist
          float c = cos(w), s = sin(w);
          return vec3(c * p.x - s * p.z, p.y, s * p.x + c * p.z);
        }
        void main() {
          vec3 n = normalize(position);
          vec3 p = morph(n);
          vec3 t = normalize(cross(n, abs(n.y) > 0.9 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0))), b = cross(n, t);
          vec3 nn = normalize(cross(morph(normalize(n + t * 0.02)) - p, morph(normalize(n + b * 0.02)) - p));
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          vN = normalize(normalMatrix * nn); vV = normalize(-mv.xyz); vUv = uv;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        uniform float uTime, uPulse;
        varying vec3 vN, vV; varying vec2 vUv;
        ${HOLO}
        void main() {
          vec3 N = normalize(vN), V = normalize(vV);
          vec3 L = normalize(vec3(-0.5, 0.7, 0.6));
          float diff = max(dot(N, L), 0.0) + 0.3 * max(dot(N, normalize(vec3(0.8, -0.3, 0.4))), 0.0);
          float spec = pow(max(dot(N, normalize(L + V)), 0.0), 30.0);
          float fres = 1.0 - max(dot(N, V), 0.0);
          vec2 g = vUv * 17.0;                         // a grid of dots on each face
          float lat = (vUv.x + vUv.y) * 0.8;
          float aa = fwidth(g.y) * 1.2;
          float rad = mix(0.2, 0.44, clamp(diff * 0.8 + spec + uPulse * 0.3, 0.0, 1.0));
          float dotMask = smoothstep(rad + aa, rad - aa, length(fract(g) - 0.5)) * (1.0 - smoothstep(0.5, 1.0, aa));
          vec3 hue = holo(dot(N, vec3(0.4, 0.3, 0.2)) + fres * 0.7 + lat * 0.3 + uTime * 0.08);
          vec3 col = mix(vec3(0.02, 0.022, 0.04) + hue * 0.06 + spec * 0.3, hue * (0.35 + 1.2 * diff + 0.8 * uPulse) + spec, dotMask);
          col += hue * pow(fres, 2.0) * (0.8 + uPulse);                                    // rim light
          gl_FragColor = vec4(col / (1.0 + col * 0.2), 1.0);
          #include <colorspace_fragment>
        }`,
    }),
  );
  rig.add(core);

  // Its glow
  const halo = new THREE.Mesh(
    new THREE.SphereGeometry(1.75, 48, 32),
    new THREE.ShaderMaterial({
      uniforms: { uTime: time, uPulse: pulse },
      transparent: true, depthWrite: false, side: THREE.BackSide, blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */ `
        varying vec3 vN, vV;
        void main() { vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: /* glsl */ `
        uniform float uTime, uPulse; varying vec3 vN, vV;
        ${HOLO}
        void main() {
          float f = pow(max(dot(normalize(vN), -normalize(vV)), 0.0), 2.4);
          float a = f * (0.55 + 0.12 * sin(uTime * 1.3) + 0.5 * uPulse);
          gl_FragColor = vec4(holo(uTime * 0.07 + f * 0.5) * a, a);
          #include <colorspace_fragment>
        }`,
    }),
  );
  scene.add(halo);

  // Everything else that glows is made of dots
  const dotMaterials = [];
  const dotMaterial = (size, opacity) => {
    const m = new THREE.ShaderMaterial({
      uniforms: { uTime: time, uPulse: pulse, uSize: { value: size }, uOpacity: { value: opacity }, uScale: { value: 1 }, uReach: { value: 1 } },
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */ `
        uniform float uSize, uScale, uTime, uReach, uPulse; attribute float aPhase; varying float vPhase, vFade;
        void main() {
          vPhase = aPhase; vFade = 1.0;
          vec3 p = position;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_PointSize = uSize * uScale / -mv.z;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        uniform float uTime, uOpacity; varying float vPhase, vFade;
        ${HOLO}
        void main() {
          float d = length(gl_PointCoord - 0.5);
          float a = smoothstep(0.5, 0.25, d) * uOpacity * vFade;
          gl_FragColor = vec4(holo(vPhase + uTime * 0.07) * a, a);
          #include <colorspace_fragment>
        }`,
    });
    dotMaterials.push(m); return m;
  };
  const points = (pos, phase, material) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
    g.setAttribute('aPhase', new THREE.BufferAttribute(new Float32Array(phase), 1));
    const p = new THREE.Points(g, material); p.frustumCulled = false; return p;
  };
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

  const R = 2.25;
  {
    const pos = [], phase = [];
    for (let i = 0; i < 260; i++) { const r = 1.5 + rnd() * 2.2, a = rnd() * Math.PI * 2; pos.push(Math.cos(a) * r, (rnd() - 0.5) * 2.4, Math.sin(a) * r); phase.push(rnd()); }
    var motes = points(pos, phase, dotMaterial(13, 0.55)); rig.add(motes);
  }

  // The screenshots: big cards bent round the orbit, each on its own slightly tilted plane
  const count = thumbs.length;
  const cardW = Math.min(2.9, ((Math.PI * 2 * R) / count) * 0.93), cardH = (cardW * 9) / 16;
  const bend = (w, h) => {
    const g = new THREE.PlaneGeometry(w, h, 40, 1), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const a = p.getX(i) / R; p.setXYZ(i, Math.sin(a) * R, p.getY(i), Math.cos(a) * R); }
    return g;
  };
  const bent = bend(cardW, cardH), glowGeo = bend(cardW * 1.3, cardH * 1.5);
  const loader = new THREE.TextureLoader();
  const maxAniso = renderer.capabilities.getMaxAnisotropy();
  const cards = thumbs.map((btn, i) => {
    const tex = loader.load(btn.dataset.src, () => kick());
    tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = maxAniso;
    const shared = { uTime: time, uFocus: { value: 0 }, uHover: { value: 0 }, uAspect: { value: cardW / cardH }, uPhase: { value: i / count }, uOpen: { value: 0 } };
    const mat = new THREE.ShaderMaterial({
      uniforms: { uMap: { value: tex }, ...shared },
      side: THREE.DoubleSide, alphaToCoverage: true,
      vertexShader: /* glsl */ `
        varying vec2 vUv; varying float vZ;
        void main() { vUv = uv; vZ = (modelMatrix * vec4(position, 1.0)).z; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D uMap; uniform float uTime, uFocus, uHover, uAspect, uPhase, uOpen;
        varying vec2 vUv; varying float vZ;
        ${HOLO}
        void main() {
          vec2 p = (vUv - 0.5) * vec2(uAspect, 1.0), q = abs(p) - vec2(uAspect, 1.0) * 0.5 + 0.045;
          float sd = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - 0.045;   // rounded rectangle
          float aa = max(fwidth(sd), 0.0005);
          float alpha = 1.0 - smoothstep(-aa, aa, sd);
          if (alpha < 0.01) discard;
          float far = 1.0 - smoothstep(-1.7, 0.4, vZ);                         // round the back of the core: dimmer
          vec3 edge = holo(vUv.x * 0.5 + vUv.y * 0.4 + uPhase + uTime * 0.1);
          vec3 col;
          if (gl_FrontFacing) {
            col = texture2D(uMap, vUv).rgb * mix(1.0, 0.42, far) * (0.92 + 0.12 * uFocus);
          } else {                                                             // the back of a card: perforated metal
            vec2 cell = fract(vUv * vec2(uAspect, 1.0) * 24.0) - 0.5;
            col = mix(vec3(0.018, 0.02, 0.034), edge * 0.6, smoothstep(0.32, 0.22, length(cell))) * mix(1.0, 0.5, far);
          }
          float border = smoothstep(-0.02 - aa, -0.02 + aa, sd);
          col = mix(col, edge * (0.7 + 0.6 * uFocus + 0.5 * uHover), border);
          gl_FragColor = vec4(col, alpha);
          #include <colorspace_fragment>
        }`,
    });
    const glow = new THREE.Mesh(glowGeo, new THREE.ShaderMaterial({   // light spilling round the card
      uniforms: shared, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      vertexShader: /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */ `
        uniform float uTime, uFocus, uHover, uAspect, uPhase; varying vec2 vUv;
        ${HOLO}
        void main() {
          vec2 p = (vUv - 0.5) * vec2(uAspect * 1.3, 1.5), q = abs(p) - vec2(uAspect, 1.0) * 0.5 + 0.045;
          float sd = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - 0.045;
          if (sd < 0.0) discard;                                             // only the spill outside the card
          float a = exp(-max(sd, 0.0) * 13.0) * (0.1 + 0.42 * uFocus + 0.3 * uHover);
          gl_FragColor = vec4(holo(vUv.x * 0.5 + vUv.y * 0.4 + uPhase + uTime * 0.1) * a, a);
          #include <colorspace_fragment>
        }`,
    }));
    glow.renderOrder = 1;
    const mesh = new THREE.Mesh(bent, mat);
    mesh.add(glow);
    const plane = new THREE.Group();                 // this card's orbit plane
    plane.rotation.set(Math.sin(i * 2.4) * 0.14, 0, Math.cos(i * 1.7) * 0.11);
    const arm = new THREE.Group();                   // where it is along the orbit
    arm.add(mesh);
    plane.add(arm); rig.add(plane);
    return { mesh, arm, plane, mat, shared, btn, title: btn.dataset.title || btn.textContent.trim(), bob: i * 1.9, hover: 0, focus: 0, i };
  });

  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const ray = new THREE.Raycaster(), pointer = new THREE.Vector2(9, 9), world = new THREE.Vector3();
  let spin = 0.5, spinV = still ? 0 : 2.2, tiltX = 0.24, tiltY = 0, hoverX = 0, hoverY = 0, intro = still ? 1 : 0;
  let dragging = false, moved = 0, lastX = 0, hovered = null, front = null, visible = true, last = 0, raf = 0, inside = false;

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2), w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      renderer.setPixelRatio(dpr); renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.position.z = CAM * Math.max(1, 1.18 / camera.aspect);   // keep the orbit in frame when narrow
      camera.updateProjectionMatrix();
      for (const m of dotMaterials) m.uniforms.uScale.value = (h * dpr) / 520;
    }
  }
  const pick = () => {
    ray.setFromCamera(pointer, camera);
    const hits = ray.intersectObjects([core, ...cards.map((c) => c.mesh)], false);
    return (hits.length && cards.find((c) => c.mesh === hits[0].object)) || null;
  };

  function frame(now) {
    raf = 0;
    const t = now / 1000, dt = Math.min(0.05, last ? t - last : 0.016);
    last = t; time.value = t;
    resize();
    intro = Math.min(1, intro + dt / 2.2);
    const open = 1 - Math.pow(1 - intro, 3);

    const hit = inside && !dragging ? pick() : null;
    if (hit !== hovered) { hovered = hit; host.classList.toggle('pointing', !!hit); }

    const cruise = still ? 0 : hovered ? 0.025 : 0.2;
    if (!dragging) spinV += (cruise - spinV) * Math.min(1, dt * (hovered ? 4 : 1.1));
    spin += spinV * dt;
    pulse.value = Math.max(pulse.value * Math.exp(-dt * 2.2), Math.min(1, Math.abs(spinV) * 0.22 - 0.06));
    tiltX += (0.24 + hoverY * 0.2 - tiltX) * Math.min(1, dt * 2.5);
    tiltY += (hoverX * 0.28 - tiltY) * Math.min(1, dt * 2.5);
    rig.rotation.set(tiltX, tiltY, -0.08);
    core.rotation.set(0.5 + Math.sin(t * 0.21) * 0.25, -spin * 0.6 + t * 0.1, 0.35 + Math.cos(t * 0.17) * 0.2);
    core.scale.setScalar((0.5 + 0.5 * open) * (1 + 0.03 * Math.sin(t * 1.3)));
    motes.rotation.y = spin * 0.15 + t * 0.02;

    // which card faces the viewer
    let best = null, bestZ = -9;
    for (const c of cards) {
      c.arm.rotation.y = spin + (c.i / count) * Math.PI * 2;
      c.mesh.getWorldPosition(world);
      c.z = Math.cos(c.arm.rotation.y);              // 1 at the front
      if (c.z > bestZ) { bestZ = c.z; best = c; }
    }
    if (best !== front) { front = best; if (intro >= 1 && !still) pulse.value = Math.max(pulse.value, 0.45); }
    for (const c of cards) {
      c.hover += ((c === hovered ? 1 : 0) - c.hover) * Math.min(1, dt * 8);
      c.focus += ((c === front ? 1 : 0) - c.focus) * Math.min(1, dt * 5);
      c.shared.uHover.value = c.hover; c.shared.uFocus.value = c.focus;
      c.shared.uOpen.value = Math.min(1, Math.max(0, open * 1.4 - 0.3 - c.i * 0.04));
      c.mesh.position.y = still ? 0 : Math.sin(t * 0.55 + c.bob) * 0.09;
      c.mesh.scale.setScalar((0.2 + 0.8 * open) * (0.9 + 0.14 * c.focus + 0.05 * c.hover));
    }
    renderer.render(scene, camera);
    if (visible && !(still && !dragging && !inside && intro >= 1 && Math.abs(spinV) < 0.002)) raf = requestAnimationFrame(frame);
  }
  const kick = () => { if (!raf) raf = requestAnimationFrame(frame); };

  const setPointer = (e) => {
    const r = canvas.getBoundingClientRect();
    pointer.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  };
  canvas.addEventListener('pointerenter', (e) => { inside = true; setPointer(e); kick(); });
  canvas.addEventListener('pointerleave', () => { inside = false; pointer.set(9, 9); });
  canvas.addEventListener('pointerdown', (e) => {
    dragging = true; moved = 0; lastX = e.clientX; setPointer(e);
    canvas.setPointerCapture(e.pointerId); host.classList.add('grabbing'); kick();
  });
  canvas.addEventListener('pointermove', (e) => {
    setPointer(e);
    if (!dragging) return;
    const dx = e.clientX - lastX; lastX = e.clientX; moved += Math.abs(dx);
    const s = 4.2 / canvas.clientWidth;
    spin += dx * s; spinV = spinV * 0.5 + dx * s * 30;
  });
  canvas.addEventListener('pointerup', (e) => {
    if (!dragging) return;
    dragging = false; host.classList.remove('grabbing');
    if (moved > 6) return;
    setPointer(e);
    const card = pick();
    if (card) { card.btn.click(); document.getElementById('gallery')?.scrollIntoView({ behavior: still ? 'auto' : 'smooth' }); }
  });
  canvas.addEventListener('pointercancel', () => { dragging = false; host.classList.remove('grabbing'); });
  canvas.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); spinV += e.key === 'ArrowLeft' ? -1.8 : 1.8; kick(); }
  });
  if (matchMedia('(hover: hover)').matches) {
    window.addEventListener('pointermove', (e) => {
      const r = host.getBoundingClientRect();
      hoverX = Math.max(-1, Math.min(1, ((e.clientX - (r.left + r.width / 2)) / innerWidth) * 2));
      hoverY = Math.max(-1, Math.min(1, ((e.clientY - (r.top + r.height / 2)) / innerHeight) * 2));
    }, { passive: true });
  }
  new IntersectionObserver((entries) => { visible = entries[0].isIntersecting; if (visible) kick(); }).observe(canvas);
  addEventListener('resize', kick);
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); host.classList.remove('gl'); });

  host.classList.add('gl');
  kick();
}

if (host && canvas && thumbs.length) {
  try { start(); } catch (err) { console.warn('orb: WebGL unavailable, keeping the still image', err); host.classList.remove('gl'); }
}
