const rooms = [
  [
    'willow-bedroom',
    'Willow Street',
    'Child’s bedroom',
    'A clockwork solar system, a mended rabbit and a music box sit beneath a drawing taped to the wall.',
  ],
  [
    'orrery',
    'Willow Street',
    'Clockwork planets',
    'Curved brass arms carry the planets around the sun. A hand crank sits at the end of the wooden base.',
  ],
  [
    'rabbit',
    'Willow Street',
    'Stuffed rabbit',
    'One ear folds over. A green ribbon holds a bow just under the chin.',
  ],
  [
    'music-box',
    'Willow Street',
    'Music box',
    'Fine gold lines follow the lid and corners of the little red box.',
  ],
  [
    'camera',
    'Willow Street',
    'Film camera',
    'The photographer left a camera on the bedside table.',
  ],
  [
    'clock',
    'Willow Street',
    'Desk clock',
    'A framed photograph of the street stands beside a clock on a green leather writing pad.',
  ],
  [
    'table',
    'Willow Street',
    'Coffee table',
    'A knitted throw drapes over the table between a stack of books and a blue teacup.',
  ],
  [
    'glasshouse',
    'Glasshouse',
    'Greenhouse flowers',
    'Rows of terracotta pots catch the light through the glass.',
  ],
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
    'A green glass lamp lights a writing desk beside the bookcase.',
  ],
  [
    'lounge',
    '46 Willow Street',
    'Front room',
    'A camera sits on the end table under a framed photograph of the street.',
  ],
  [
    'galley',
    'Rivers Rest',
    'Flooded galley',
    'The floor is underwater. Pots and pans still hang beside the stove.',
  ],
  [
    'lobby',
    'Kingfisher Hotel',
    'Lobby lounge',
    'A reading chair and sofa face the coffee table on a patterned rug.',
  ],
  [
    'triage',
    'St Anne Hospital',
    'Triage',
    'A noticeboard and a single chair mark the alcove beside the ward office.',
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
    'Someone left two books open on the bed beside the kitchen.',
  ],
];
const el = (id) => document.getElementById(id);
const image = (name) => 'images/bellwether/' + name + '.webp';
const pad = (n) => String(n).padStart(2, '0');
let current = 0,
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
function divide() {
  const frame = el('frame');
  const input = el('split');
  const value = Number(input.value);
  const [left, right] = frame.querySelectorAll('.label');
  frame.style.setProperty('--split', value + '%');
  left.hidden = value < 18;
  right.hidden = value > 82;
  input.setAttribute(
    'aria-valuetext',
    value + '% ' + left.textContent + ', ' + (100 - value) + '% ' + right.textContent,
  );
}
el('split').oninput = divide;
divide();

const buttons = rooms.map(([id, site, name], i) => {
  const btn = thumbnail(id, name, () => select(i));
  btn.setAttribute('aria-label', site + ', ' + name);
  el('scenes').appendChild(btn);
  return btn;
});
async function select(index, update = true) {
  current = (index + rooms.length) % rooms.length;
  const [id, site, name, text] = rooms[current];
  const before = id + '-original';
  if (update) history.replaceState(null, '', '#' + id);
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
      el('caption').textContent = 'Couldn’t load that view. Select the view to try again.';
    }
    return;
  }
  if (request !== revision) return;
  el('before').src = image(before);
  el('after').src = image(id);
  el('before').alt = 'Before · ' + site + ', ' + name;
  el('after').alt = 'After · ' + site + ', ' + name;
  el('site').textContent = site;
  el('room').textContent = name;
  el('count').textContent = pad(current + 1) + ' / ' + pad(rooms.length);
  el('caption').textContent = text;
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
function fromLink() {
  // Preserve the room in old shared URLs such as #ward/first.
  const [id, suffix] = location.hash.slice(1).split('/');
  const index = rooms.findIndex((room) => room[0] === id);
  select(Math.max(0, index), index >= 0 && suffix === 'first');
}
window.addEventListener('hashchange', fromLink);
fromLink();

document.addEventListener('keydown', (e) => {
  if (e.altKey || e.metaKey || e.ctrlKey || e.target.matches('input')) return;
  const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
  if (!step) return;
  e.preventDefault();
  select(current + step);
});
let reset;
el('copy').onclick = async () => {
  try {
    await navigator.clipboard.writeText(location.href);
    el('copy').textContent = 'Copied';
    clearTimeout(reset);
    reset = setTimeout(() => (el('copy').textContent = 'Copy link'), 1600);
  } catch {
    window.prompt('Copy this comparison link', location.href);
  }
};
