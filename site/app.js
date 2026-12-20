// ThreeFold: CLI switcher, code+proof workbench, gallery and the unfolding pipeline.

const TERM_COMMANDS = {
  quickstart: 'threefold init my-game && cd my-game && npm install',
  studio: 'npm run studio',
  tour: 'npm run tour && npm run play',
};

const CODE_EXAMPLES = {
  world: {
    proofTitle: "threefold validate scenes/main.js",
    proof: `valid: main (0 errors, 0 warnings; 1052 triangles, 7 batches)

$ threefold inspect scenes/main.js
main: 1052 triangles, 14 meshes -> 7 batches = 7 draw calls, 3 motion groups, 8 collision shapes in 3 bodies, 5 materials, 3 lights, 0 zones
zones: (none)
motion groups:
  root
  desk_lamp (in root)
  crate_lid (in root)`,
    note: "The scene includes the tour shown in the last tab. Save the lamp script in scripts/lamp.ts before validating.",
    lines: `import * as THREE from 'three';
import { builder } from 'threefold/authoring';

export const id = 'main';
export const player = {
  spawn: { position: [0, 0.01, 2.2], yaw: 0 },
  fov: 70,
};

export const views = {
  overview: { eye: [2.4, 2.1, 3.0], target: [0, 0.7, -0.3], fov: 45 },
  desk: { eye: [0.9, 1.35, 1.4], target: [0, 0.85, -0.4], fov: 45 },
};

export default function main() {
  const b = builder();
  const floorMat = new THREE.MeshStandardMaterial({ color: 0x7c746b, roughness: 0.88 });
  const wallMat = new THREE.MeshStandardMaterial({ color: 0xd8d2c5, roughness: 0.9 });
  const woodMat = new THREE.MeshStandardMaterial({ color: 0xa67c52, roughness: 0.72 });
  const metalMat = new THREE.MeshStandardMaterial({ color: 0x3a3f47, roughness: 0.35, metalness: 0.8 });
  const shadeMat = new THREE.MeshStandardMaterial({ color: 0xf4e8c1, roughness: 0.5, emissive: 0xffe4a0, emissiveIntensity: 0.4 });

  // Room floor and back wall
  b.floor(floorMat, [-3, -2.5, 3, 3], 0, 0.1);
  b.wall(wallMat, [-3, -2.5], [3, -2.5], 2.8, 0.16);
  b.wall(wallMat, [-3, -2.5], [-3, 3], 2.8, 0.16);
  b.wall(wallMat, [3, -2.5], [3, 3], 2.8, 0.16);

  // Desk
  b.group('desk', { id: 'desk', collision: { type: 'bounds' } }, () => {
    b.box(woodMat, [0, 0.76, -0.6], 1.4, 0.05, 0.7, { bevel: 0.006 });
    for (const [lx, lz] of [[-0.62, -0.88], [0.62, -0.88], [-0.62, -0.32], [0.62, -0.32]]) {
      b.box(metalMat, [lx, 0.37, lz], 0.05, 0.74, 0.05, { bevel: 0.004 });
    }
  });

  // Interactive lamp driven by scripts/lamp.ts
  b.light([0, 1.28, -0.6], 0xffdfa8, 12, 6, { id: 'desk_light', dynamic: true });
  b.moving('desk_lamp', [0, 0.785, -0.6], {
    script: '../scripts/lamp.ts',
    props: { light: 'desk_light', intensity: 12 },
  }, () => {
    b.box(metalMat, [0, 0.02, 0], 0.18, 0.04, 0.18, { bevel: 0.005 });
    b.rod(metalMat, [0, 0.04, 0], [0, 0.42, 0], 0.014);
    b.box(shadeMat, [0, 0.48, 0], 0.22, 0.18, 0.22, { bevel: 0.008 });
  });

  // Interactive hinged crate on the floor
  b.group('crate', { id: 'crate', collision: { type: 'bounds' } }, () => {
    b.box(woodMat, [-1.3, 0.22, -0.6], 0.6, 0.44, 0.44, { bevel: 0.008 });
  });
  b.moving('crate_lid', [-1.3, 0.44, -0.82], {
    interaction: { type: 'hinge', axis: [1, 0, 0], angle: -95, pivot: [0, 0, 0] },
  }, () => {
    b.box(woodMat, [0, 0.02, 0.22], 0.62, 0.04, 0.46, { bevel: 0.006 });
  });

  // Sun + hemisphere fill
  const sun = new THREE.DirectionalLight(0xfff5e4, 2.2);
  sun.position.set(3.5, 6, 4.5);
  b.add(sun);
  b.add(new THREE.HemisphereLight(0xd8e6ff, 0x4b4238, 0.55));
  return b.root;
}

export const tours = {
  default: [
    { walk: [0, 0.4] },
    { look: { object: 'desk_lamp' } },
    { use: true, expect: { object: 'desk_lamp', result: 'on' } },
    { assert: { objects: { desk_lamp: { on: true } }, lights: { desk_light: { intensity: 12 } } } },
    { screenshot: 'lamp_on' },
    { walk: [-1.1, 0.35] },
    { look: { object: 'crate_lid' } },
    { use: true, expect: { object: 'crate_lid', result: 'opening' } },
    { settle: true },
    { assert: { objects: { crate_lid: { open: true } } } },
    { screenshot: 'crate_open' },
  ],
};`.split('\n'),
  },
  script: {
    proofTitle: "threefold compile scenes/main.js",
    proof: `compiled: main → generated/main and preview/
7 batches, 1052 triangles, 3 motion groups, 8 collision shapes

$ threefold build scenes/main.js
$ threefold verify-resources scenes/main.js
ok     generated/main/manifest.json (49 resources, compile of main)
ok     preview/dist/manifest.json (10 resources, build of main)`,
    note: "Compilation checks the script types and translates TypeScript to Lua. Build the HTML5 bundle before verifying both manifests. Paths are relative to the SDK checkout.",
    lines: `import { defineScript, emit, setLight } from 'threefold/runtime';

export default defineScript<{ light: string; intensity: number }, { on: boolean }>({
  init(self) {
    self.state.on = false;
    setLight(self.props.light, 0);
  },
  onUse(self) {
    self.state.on = !self.state.on;
    setLight(self.props.light, self.state.on ? self.props.intensity : 0);
    emit(self, self.state.on ? 'lamp_on' : 'lamp_off');
    return self.state.on ? 'on' : 'off';
  },
});`.split('\n'),
  },
  tour: {
    proofTitle: "threefold tour scenes/main.js --tour default",
    proof: `  2 use: {"ok":true,"distance":1.1572271585464,"object":"desk_lamp","result":"on"}
  3 assert: {"checked":true}
  7 use: {"ok":true,"distance":1.5099107027054,"object":"crate_lid","result":"opening"}
  9 assert: {"checked":true}
PASSED: tour default on defold (final visuals), 11 steps, 0 failures -> artifacts/main/tour-default-defold`,
    note: "This export is already in scenes/main.js. The tour switches on the lamp and opens the crate, checking both object states and the light intensity.",
    lines: `export const tours = {
  default: [
    { walk: [0, 0.4] },
    { look: { object: 'desk_lamp' } },
    { use: true, expect: { object: 'desk_lamp', result: 'on' } },
    { assert: { objects: { desk_lamp: { on: true } }, lights: { desk_light: { intensity: 12 } } } },
    { screenshot: 'lamp_on' },
    { walk: [-1.1, 0.35] },
    { look: { object: 'crate_lid' } },
    { use: true, expect: { object: 'crate_lid', result: 'opening' } },
    { settle: true },
    { assert: { objects: { crate_lid: { open: true } } } },
    { screenshot: 'crate_open' },
  ],
};`.split('\n'),
  },
};

function escapeHtml(s) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function highlight(line) {
  const esc = escapeHtml(line);
  if (/^\s*\/\//.test(line)) return `<span class="tok-cm">${esc}</span>`;
  return esc
    .replace(/('[^']*')/g, '<span class="tok-str">$1</span>')
    .replace(/\b(import|from|export|const|default|function|return|new|true|false)\b/g, '<span class="tok-kw">$1</span>')
    .replace(/\b(0x[0-9a-fA-F]+|\d+(?:\.\d+)?)\b/g, '<span class="tok-num">$1</span>');
}

function setupHero(video) {
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  let visible = true;
  let unavailable = false;

  // All five displays share a single silent track. Leave the still in
  // place until playback starts, including when autoplay is blocked.
  function sync() {
    video.autoplay = !motion.matches && !unavailable && visible && !document.hidden;
    if (!video.autoplay) {
      video.pause();
      if (motion.matches || unavailable) video.classList.remove('ready');
      return;
    }
    if (!video.hasAttribute('src')) video.src = video.dataset.src;
    video.play().catch(error => {
      if (error.name !== 'AbortError') fallback();
    });
  }

  function fallback() {
    if (unavailable) return;
    unavailable = true;
    sync();
    video.removeAttribute('src');
    video.load();
  }

  video.muted = true;
  video.addEventListener('playing', () => {
    if (video.autoplay) video.classList.add('ready');
  });
  video.addEventListener('error', fallback, { once: true });
  motion.addEventListener('change', sync);
  document.addEventListener('visibilitychange', sync);
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      sync();
    }).observe(video);
  } else sync();
}

document.addEventListener('DOMContentLoaded', () => {
  const hero = document.getElementById('hero-video');
  if (hero) setupHero(hero);
  // Keep both copies of the prompt identical to the public text file.
  // When clipboard access is unavailable, reveal and select the actual text.
  const copied = new WeakMap();
  async function copyText(button, target) {
    if (!target) return;
    clearTimeout(copied.get(button));
    const original = button.dataset.label ||= button.textContent;
    try {
      await navigator.clipboard.writeText(target.textContent.trim());
      button.textContent = 'Copied!';
    } catch {
      target.focus({preventScroll:true});
      target.scrollIntoView({block:'center'});
      const selection = window.getSelection();
      const range = document.createRange();
      range.selectNodeContents(target);
      selection.removeAllRanges();
      selection.addRange(range);
      button.textContent = 'Text selected';
    }
    copied.set(button, setTimeout(() => {button.textContent = original;}, 1900));
  }
  const prompt = document.getElementById('install-prompt');
  for (const button of document.querySelectorAll('[data-copy-prompt]')) {
    button.addEventListener('click', () => copyText(button, prompt));
  }

  // Tabbed CLI Command Bar
  const termCmd = document.getElementById('term-cmd');
  const termTabs = document.querySelectorAll('.term-tab');
  const termCopy = document.getElementById('term-copy');
  TERM_COMMANDS.setup = termCmd?.textContent.trim();

  termTabs.forEach((btn) => {
    btn.addEventListener('click', () => {
      const activeTerm = btn.dataset.term;
      termTabs.forEach((t) => t.classList.toggle('active', t === btn));
      if (termCmd) termCmd.textContent = TERM_COMMANDS[activeTerm] || '';
    });
  });

  termCopy?.addEventListener('click', () => copyText(termCopy, termCmd));

  // Room quickstart and recorded CLI output
  const codeBody = document.getElementById('split-code-body');
  const proofTitle = document.getElementById('wb-proof-title');
  const proofBody = document.getElementById('wb-proof-body');
  const proofNote = document.getElementById('wb-proof-note');
  const codeTabs = document.querySelectorAll('.code-tab');
  let activeKey = 'world';

  function renderCode(key) {
    const ex = CODE_EXAMPLES[key];
    if (!ex || !codeBody) return;
    activeKey = key;
    codeBody.innerHTML = ex.lines
      .map((line, i) => `<div class="code-line"><span class="ln">${String(i + 1).padStart(2, '0')}</span><span>${highlight(line) || '&nbsp;'}</span></div>`)
      .join('');
    codeBody.scrollTop = codeBody.scrollLeft = 0;
    if (proofTitle) proofTitle.textContent = ex.proofTitle;
    if (proofBody) proofBody.textContent = ex.proof;
    if (proofNote) proofNote.textContent = ex.note;
    codeTabs.forEach((t) => t.classList.toggle('active', t.dataset.code === key));
  }

  if (codeBody) {
    renderCode('world');
    codeTabs.forEach((tab) => tab.addEventListener('click', () => renderCode(tab.dataset.code)));
  }

  const splitCopy = document.getElementById('split-copy-btn');
  splitCopy?.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(CODE_EXAMPLES[activeKey].lines.join('\n'));
      splitCopy.textContent = 'Copied';
      setTimeout(() => { splitCopy.textContent = 'Copy'; }, 1400);
    } catch {
      splitCopy.textContent = 'Select';
    }
  });

  // Studio Render Gallery
  const mainImg = document.getElementById('gallery-img');
  const mainTitle = document.getElementById('gallery-title');
  const mainDesc = document.getElementById('gallery-desc');
  const mainCmd = document.getElementById('gallery-cmd');
  const thumbs = document.querySelectorAll('.thumb-btn');

  thumbs.forEach((btn) => {
    btn.addEventListener('click', () => {
      thumbs.forEach((b) => {
        b.classList.toggle('active', b === btn);
        b.setAttribute('aria-pressed', String(b === btn));
      });
      if (mainImg) { mainImg.src = btn.dataset.src; mainImg.alt = btn.dataset.title; }
      if (mainTitle) mainTitle.textContent = btn.dataset.title;
      if (mainDesc) mainDesc.textContent = btn.dataset.desc;
      if (mainCmd) {
        mainCmd.hidden = !btn.dataset.cmd;
        mainCmd.textContent = btn.dataset.cmd || '';
      }
    });
  });

  // The pipeline strip unfolds when it scrolls into view
  const leaflet = document.querySelector('.fold-steps');
  if (leaflet && 'IntersectionObserver' in window && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    leaflet.classList.add('will-unfold');
    const seen = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) { leaflet.classList.add('unfolded'); seen.disconnect(); }
    }, { threshold: 0.35 });
    seen.observe(leaflet);
  }

  // Generic Copy Buttons
  document.querySelectorAll('.copy-btn').forEach((btn) => {
    if (btn.id === 'split-copy-btn') return;
    btn.addEventListener('click', async () => {
      const wrap = btn.closest('.code-wrap') || btn.closest('.inline-cmd');
      const target = wrap?.querySelector('pre') || wrap?.querySelector('code');
      await copyText(btn, target);
    });
  });
});
