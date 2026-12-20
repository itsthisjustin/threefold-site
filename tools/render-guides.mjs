// Build the guide pages at publish time. Raw Markdown remains available at
// its stable URL, and no parser or client-side routing ships to the browser.
import fs from 'node:fs';
import path from 'node:path';
import { Marked, Renderer } from 'marked';
import { quickstarts } from '../sdk/packages/cli/starters.mjs';
import { covers } from '../sdk/tools/starter-covers.mjs';

const escape = s => s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');

// The public guides use full-size gallery art. The SDK's Arcade ships compact covers.
const artwork = {
  bellwether: 'bellwether-starter.webp',
  railway: 'railway.png',
  skate: 'skate.png',
  wave_shooter: 'wave-shooter.png',
  sidescroller: 'sidescroller.png',
};

function illustration(file,title) {
  if (file==='generators.md' && title==='Optional AstrobotanyJS integration')
    return '<img class="docs-figure" src="../images/greenhouse.png" alt="A Frosthorn specimen in bloom under the glass roof" loading="lazy" width="1280" height="720" />';
  if (file!=='starters.md') return '';
  const id=Object.keys(covers).find(key=>quickstarts[key].title===title);
  if (!id) return '';
  const [genre,alt]=covers[id];
  const image=artwork[id];
  return `<figure class="guide-game">
    <img src="../images/${image}" alt="${escape(alt)}" loading="lazy" width="1280" height="720" />
    <figcaption><span>${genre}</span><a href="../studio.html#item=starter.${id}&amp;params=%7B%7D">Open ${escape(title)} in Studio ↗</a></figcaption>
  </figure>`;
}

function render(source,file,files) {
  const sections=[], ids=new Set();
  const renderer=new Renderer();
  let title='';
  renderer.heading=function({text,tokens,depth}) {
    const label=text.replaceAll('`','');
    if(depth===1) title=label;
    const base=text.toLowerCase().replace(/[^a-z0-9 -]/g,'').replaceAll(' ','-');
    let id=base;
    for(let n=1;ids.has(id);n++) id=base+'-'+n;
    ids.add(id);
    if(depth===2) sections.push(`<li><a href="#${id}">${escape(label)}</a></li>`);
    const photo=depth===2 ? illustration(file,label) : '';
    return `<h${depth} id="${id}">${this.parser.parseInline(tokens)}</h${depth}>\n${photo}`;
  };
  renderer.link=function(token) {
    const [ref]=token.href.split('#');
    const target=path.posix.join(path.posix.dirname(file),ref);
    if(files.has(target)) token={...token,href:token.href.replace(/\.md(?=#|$)/,'.html')};
    return Renderer.prototype.link.call(this,token);
  };
  renderer.table=function(token) {
    const table=Renderer.prototype.table.call(this,token).replace('<table>','<table class="ref-table">');
    return `<div class="table-scroll" tabindex="0">${table}</div>`;
  };
  renderer.code=function(token) {
    const code=Renderer.prototype.code.call(this,token);
    return `<div class="code-wrap"><div class="code-bar"><span>${escape(token.lang || 'Example')}</span><button class="copy-btn" type="button">Copy</button></div>${code}</div>`;
  };
  const body=new Marked({renderer}).parse(source);
  return {title:escape(title),body,nav:`<ul class="sidebar-links">${sections.join('\n')}</ul>`};
}

export function renderGuides(site) {
  const dir=path.join(site,'docs');
  const layout=fs.readFileSync(path.join(site,'docs.html'),'utf8');
  const files=new Set(fs.readdirSync(dir,{recursive:true}).filter(f=>f.endsWith('.md')).map(f=>f.split(path.sep).join('/')));
  for(const file of files) {
    const source=fs.readFileSync(path.join(dir,file),'utf8');
    const {title,body,nav}=render(source,file,files);
    const root='../'.repeat(file.split('/').length);
    const content=`<main class="docs-shell guide">
      <aside class="docs-sidebar"><nav aria-label="On this page"><div class="sidebar-title">On this page</div>${nav}</nav></aside>
      <article class="docs-content">
        <div class="guide-path"><a href="${root}docs.html#markdown-docs">← SDK guides</a><a href="${path.basename(file)}">Markdown</a></div>
        <details class="guide-menu"><summary>On this page</summary>${nav}</details>
        ${body}
      </article>
    </main>`;
    const html=layout.replace(/((?:href|src)=")(?!https?:|\/|#)/g,'$1'+root)
      .replace('<title>Documentation |',()=>'<title>'+title+' |')
      .replace(/<meta name="description" [^>]+>/,()=>`<meta name="description" content="${title} for the ThreeFold SDK." />`)
      .replace(/<div class="docs-shell">[^]*?(?=<footer class="site-footer">)/,()=>content+'\n');
    fs.writeFileSync(path.join(dir,file.replace(/\.md$/,'.html')),html);
  }
}
