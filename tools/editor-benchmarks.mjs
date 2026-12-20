// Medians from docs/parity/cozy-railways-results.json in the editor repository.
import data from '../site/data/editor-benchmarks.json' with { type: 'json' };

const metrics = [
  ['startup_s', 'Time to first project API response', 3, 's'],
  ['rss_mib', 'Resident memory', 1, 'MiB'],
  ['ref_ms', 'API reference search', 1, 'ms'],
];

export function results() {
  const { samples, project } = data;
  const order = ['defold', 'threefold-editor', 'threefold-editor', 'defold', 'defold', 'threefold-editor'];
  if (samples.length !== order.length || samples.some((s, i) => s.run !== Math.floor(i/2) || s.editor !== order[i])) {
    throw new Error(`Expected three alternating pairs for ${project}`);
  }
  return metrics.map(([key, label, digits, unit]) => {
    const median = editor => {
      const values = samples.filter(s => s.editor === editor).map(s => s[key]);
      if (!values.every(n => Number.isFinite(n) && n > 0)) throw new Error(`Invalid ${project} ${key}`);
      return values.sort((a, b) => a - b)[1];
    };
    const tf = median('threefold-editor'), df = median('defold');
    const format = n => n.toLocaleString('en-US', {minimumFractionDigits: digits, maximumFractionDigits: digits}) + ' ' + unit;
    const delta = Math.round(100 * (tf / df - 1));
    return { label, tf: format(tf), df: format(df), delta, ratio: tf / df };
  });
}

export function editorBenchmarks() {
  const {files, bytes, project} = data;
  const metric = ({label, tf, df, delta, ratio}) => `<div class="bench-stat">
      <dt>${label}</dt>
      <dd class="bench-delta">${delta < 0 ? '−' : '+'}${Math.abs(delta)}%</dd>
      <dd><span>ThreeFold</span> ${tf}</dd>
      <dd class="bench-bar" aria-hidden="true" style="--share:${(100 * Math.min(1, ratio)).toFixed(2)}%"></dd>
      <dd><span>Defold</span> ${df}</dd>
      <dd class="bench-bar" aria-hidden="true" style="--share:${(100 * Math.min(1, 1 / ratio)).toFixed(2)}%"></dd>
    </div>`;
  return `<div class="container">
    <div class="bench" role="group" aria-labelledby="bench-title">
      <div class="bench-head">
        <h3 id="bench-title">ThreeFold Editor vs. Defold ${data.defold}</h3>
        <p>${project} · ${files.toLocaleString('en-US')} files · ${(bytes/1048576).toFixed(1)} MiB · Median of 3 runs on an ${data.machine}</p>
      </div>
      <dl class="bench-stats">${results().map(metric).join('')}</dl>
    </div>
  </div>`;
}
