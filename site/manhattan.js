const byId = id => document.getElementById(id);
const split = byId('split');
function update() {
  const previous = byId('previous').checked;
  byId('frame').style.setProperty('--split', split.value + '%');
  byId('engine').hidden = split.value < 24;
  byId('right').hidden = split.value > 76;
  split.setAttribute('aria-valuetext', split.value + '% ' + (previous ? 'earlier Defold' : 'Three.js') + ', ' + (100 - split.value) + '% current Defold');
}
split.addEventListener('input', update);
for (const view of ['sky', 'tower']) {
  byId(view).onclick = () => {
    byId('frame').classList.toggle('tower', view === 'tower');
    for (const id of ['sky', 'tower']) byId(id).setAttribute('aria-pressed', id === view);
  };
}
function setReference() {
  const previous = byId('previous').checked;
  const label = previous ? 'Earlier Defold' : 'Three.js';
  const img = document.querySelector('#left img');
  img.src = 'images/manhattan/' + (previous ? 'previous' : 'three') + '.png';
  img.alt = label + ' render of Manhattan';
  byId('engine').textContent = label;
  byId('original').textContent = label + ' PNG';
  byId('original').href = img.src;
  update();
}
byId('previous').onchange = setReference;
setReference();
byId('copy').onclick = async () => {
  const url = document.querySelector('link[rel=canonical]').href;
  try {
    await navigator.clipboard.writeText(url);
    byId('copy').textContent = 'Copied!';
    setTimeout(() => byId('copy').textContent = 'Copy link', 1800);
  } catch {
    window.prompt('Copy this link', url);
  }
};
