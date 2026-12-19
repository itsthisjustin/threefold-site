const rooms = [
  [
    'suite-201',
    'Kingfisher Hotel',
    'Suite 201',
    'Both nightstands sit against the headboard wall. Clear aisles lead to either side of the bed.',
  ],
  [
    'reception',
    'Kingfisher Hotel',
    'Reception',
    'Room keys, outgoing mail and a service bell at the lobby counter.',
  ],
  [
    'gallery',
    'Kingfisher Hotel',
    'Bridge gallery',
    'The runner and framed photographs mark the route to the hospital bridge.',
  ],
  [
    'ward',
    'St Anne Hospital',
    'Ward A',
    'A bedside cabinet, visitor chair and patient chart beside the lift.',
  ],
  [
    'science',
    '44 Willow Street',
    'Science corner',
    'A desk and reference books sit across from the unfinished solar system.',
  ],
  [
    'lounge',
    '46 Willow Street',
    'Front room',
    'The photographer’s sitting room opens onto a half-packed bedroom.',
  ],
  [
    'galley',
    'Rivers Rest',
    'Flooded galley',
    'The galley stays flooded until the player drains the outfall.',
  ],
  [
    'lobby',
    'Kingfisher Hotel',
    'Lobby lounge',
    'The seating area leads to the breakfast room behind the stairs.',
  ],
  [
    'triage',
    'St Anne Hospital',
    'Triage',
    'A work desk, rosters and armchairs mark the route to the staff rooms.',
  ],
  ['waiting', 'St Anne Hospital', 'Waiting area', 'A quiet place between the lift and the nurses’ kitchen.'],
  [
    'ward-b',
    'St Anne Hospital',
    'Ward B',
    'A chart hangs at the foot of the bed, with space for a visitor beside the nightstand.',
  ],
  [
    'flat-bedroom',
    'Flats No. 8',
    'Bedroom',
    'A single bed leaves a clear path between the wardrobe and the window.',
  ],
  [
    'hayes',
    '42 Willow Street',
    'Guest room',
    'A narrow bed, a bedside cabinet and a chair fit into the bay beside the kitchen.',
  ],
];
const details = [
  ['desk', 'Hotel desk'],
  ['suite', 'Suite 201'],
  ['parlor', 'Sitting room'],
  ['upper', 'Upper gallery'],
  ['kitchen', 'Hayes kitchen'],
  ['breakfast', 'Mercer breakfast nook'],
  ['packing', 'Packing list'],
  ['guest', 'Guest bedroom'],
  ['diner', 'Union Diner'],
  ['flats', 'Flats No. 8'],
  ['patient', 'Ward B'],
  ['rounds', 'Rounds'],
  ['scullery', 'Hotel kitchen'],
  ['bridge', 'Bridge entrance'],
  ['headboard', 'Bedside lights'],
  ['bedside', 'Nightstand detail'],
  ['willow', 'Willow Street', 'outside'],
  ['saloon', 'Cracked screen', 'outside'],
  ['avenue', 'Autumn canopy', 'outside'],
  ['estate', 'Abandoned estate', 'outside'],
  ['service-night', 'After curfew', 'outside'],
  ['collision', 'Broken lens', 'outside'],
  ['willow-night', 'Chest light', 'outside'],
  ['north', 'North bank', 'outside'],
];
const el = (id) => document.getElementById(id);
const image = (name) => 'images/bellwether/' + name + '.webp';
const pad = (n) => String(n).padStart(2, '0');
let current = 0,
  first = false,
  photo = 0,
  revision = 0;

function thumbnail(id, title, action) {
  const button = document.createElement('button');
  const img = document.createElement('img');
  img.alt = '';
  img.loading = 'lazy';
  img.src = image(id);
  const span = document.createElement('span');
  span.textContent = title;
  button.append(img, span);
  button.onclick = action;
  return button;
}
function divide(frame = el('frame')) {
  const input = frame.querySelector('input');
  const value = Number(input.value);
  const [left, right] = frame.querySelectorAll('.label');
  frame.style.setProperty('--split', value + '%');
  left.hidden = value < 14;
  right.hidden = value > 86;
  input.setAttribute(
    'aria-valuetext',
    value + '% ' + left.textContent + ', ' + (100 - value) + '% ' + right.textContent,
  );
}
for (const frame of document.querySelectorAll('.comparison')) {
  frame.querySelector('input').oninput = () => divide(frame);
  divide(frame);
}

const buttons = rooms.map(([id, site, name], i) => {
  const btn = thumbnail(id, name, () => select(i));
  btn.setAttribute('aria-label', site + ', ' + name);
  el('scenes').appendChild(btn);
  return btn;
});
async function select(index, mode = first, update = true) {
  current = (index + rooms.length) % rooms.length;
  first = mode;
  const [id, site, name, text] = rooms[current];
  const before = id + (first ? '-first' : '-original');
  if (update) history.replaceState(null, '', '#' + id + (first ? '/first' : ''));
  // Decode both at once, so fast navigation never pairs different rooms.
  const request = ++revision;
  el('frame').setAttribute('aria-busy', 'true');
  try {
    await Promise.all(
      [id, before].map((key) => {
        const img = new Image();
        img.src = image(key);
        return img.decode();
      }),
    );
  } catch {
    if (request === revision) {
      el('frame').setAttribute('aria-busy', 'false');
      el('caption').textContent = 'Couldn’t load that view. Select the room to try again.';
    }
    return;
  }
  if (request !== revision) return;
  el('before').src = image(before);
  el('after').src = image(id);
  el('leftLabel').textContent = first ? 'First pass' : 'Original';
  el('before').alt = el('leftLabel').textContent + ' · ' + site + ', ' + name;
  el('after').alt = 'Final · ' + site + ', ' + name;
  el('site').textContent = site;
  el('room').textContent = name;
  el('count').textContent = pad(current + 1) + ' / ' + pad(rooms.length);
  el('caption').textContent = text;
  el('original').setAttribute('aria-pressed', String(!first));
  el('first').setAttribute('aria-pressed', String(first));
  buttons.forEach((button, i) => button.setAttribute('aria-pressed', String(i === current)));
  const strip = el('scenes'),
    selected = buttons[current];
  strip.scrollLeft =
    selected.offsetLeft - buttons[0].offsetLeft - (strip.clientWidth - selected.offsetWidth) / 2;
  divide();
  el('frame').setAttribute('aria-busy', 'false');
}
el('prev').onclick = () => select(current - 1);
el('next').onclick = () => select(current + 1);
el('original').onclick = () => select(current, false);
el('first').onclick = () => select(current, true);
function fromLink() {
  const [id, mode] = location.hash.slice(1).split('/');
  select(
    Math.max(
      0,
      rooms.findIndex((room) => room[0] === id),
    ),
    mode === 'first',
    false,
  );
}
window.addEventListener('hashchange', fromLink);
fromLink();

function openPhoto(index) {
  photo = (index + details.length) % details.length;
  const [key, name] = details[photo];
  el('large').src = image(key);
  el('large').alt = name;
  el('which').textContent = name;
  if (!el('zoom').open) el('zoom').showModal();
}
details.forEach(([id, name, gallery = 'photos'], i) =>
  el(gallery).appendChild(thumbnail(id, name, () => openPhoto(i))),
);
el('close').onclick = () => el('zoom').close();
el('zoom').onclick = (e) => {
  if (e.target === el('zoom')) el('zoom').close();
};
el('back').onclick = () => openPhoto(photo - 1);
el('forward').onclick = () => openPhoto(photo + 1);
document.addEventListener('keydown', (e) => {
  if (e.altKey || e.metaKey || e.ctrlKey || e.target.matches('input')) return;
  const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
  if (!step) return;
  e.preventDefault();
  if (el('zoom').open) openPhoto(photo + step);
  else select(current + step);
});
let reset;
el('copy').onclick = async () => {
  try {
    await navigator.clipboard.writeText(location.href);
    el('copy').textContent = 'Copied';
    clearTimeout(reset);
    reset = setTimeout(() => (el('copy').textContent = 'Copy link'), 1600);
  } catch {
    window.prompt('Copy this room link', location.href);
  }
};
