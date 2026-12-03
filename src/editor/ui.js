// ===================================================================
// UI — light/dark theme, condensed mode, expand/collapse all,
//      bulk entry (paste resources), and the Help page
// ===================================================================

// ---------- Theme & density (saved per browser) ----------
function currentTheme(){
  const t=document.documentElement.getAttribute('data-theme');
  if(t)return t;
  return window.matchMedia&&window.matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light';
}
function updateViewButtons(){
  const tb=document.getElementById('theme-btn');
  if(tb){const d=currentTheme()==='dark';tb.textContent=d?'☀':'☾';tb.title=d?'Switch to light mode':'Switch to dark mode';}
  const db=document.getElementById('density-btn');
  if(db){
    const on=document.documentElement.classList.contains('condensed');
    db.classList.toggle('active',on);
    db.setAttribute('aria-pressed',on?'true':'false');
  }
}
function toggleTheme(){
  const next=currentTheme()==='dark'?'light':'dark';
  document.documentElement.setAttribute('data-theme',next);
  try{localStorage.setItem('chbs-editor-theme',next)}catch(e){}
  updateViewButtons();
}
function toggleDensity(){
  const on=document.documentElement.classList.toggle('condensed');
  try{localStorage.setItem('chbs-editor-density',on?'condensed':'comfortable')}catch(e){}
  updateViewButtons();
}
updateViewButtons();

// ---------- File menu ----------
function toggleFileMenu(e){e.stopPropagation();document.getElementById('file-menu').classList.toggle('open')}
function closeFileMenu(){const m=document.getElementById('file-menu');if(m)m.classList.remove('open')}
document.addEventListener('click',closeFileMenu);

// ---------- Expand / collapse every block on a sheet ----------
function setAllBlocks(slug,open){
  (sheetBlocks[slug]||[]).forEach((b,bi)=>{
    if(open)openBlocks.add(b.id);else openBlocks.delete(b.id);
    if(!open)(b.r||[]).forEach((r,ri)=>openBlocks.delete('res_'+bi+'_'+ri));
  });
  renderSheetEditor(slug);
}

// ===================================================================
// BULK ENTRY — paste many resources into a section at once
// Accepts either:
//   * rows copied from Excel / Google Sheets (tab-separated), with or
//     without a header row, or
//   * plain text, one resource per paragraph (blank line between).
//     First line = name; other lines are sorted automatically:
//     phone numbers, websites, addresses, hours, everything else = services.
// ===================================================================
const BULK_FIELDS=[
  {k:'n',label:'Name',aliases:['name','agency','program','organization','resource']},
  {k:'s',label:'Services',aliases:['services','service','description','desc','what']},
  {k:'h',label:'Hours',aliases:['hours','hour','times','schedule','days']},
  {k:'p',label:'Phone',aliases:['phone','phone number','tel','telephone','call']},
  {k:'a',label:'Address',aliases:['address','street','location','addr']},
  {k:'c',label:'City',aliases:['city','town','city/state','city state zip']},
  {k:'t',label:'Text #',aliases:['text','text #','text number','sms']},
  {k:'w',label:'Website',aliases:['website','web','url','site','link']}
];
const RX_PHONE=/^(?:\+?1[\s.-]?)?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}(?:\s*(?:ext\.?|x)\s*\d+)?$|^\d{3}$|^1-8\d{2}-/i;
const RX_URL=/^(https?:\/\/|www\.)\S+$|^[\w-]+(\.[\w-]+)+(\/\S*)?$/i;
const RX_ADDR=/^\d+[\w-]*\s+\S+.*\b(st|street|ave|avenue|rd|road|blvd|dr|drive|ln|lane|pl|place|way|ct|court|pkwy|hwy|route|rt)\b\.?/i;
const RX_HOURS=/\b(mon|tue|wed|thu|fri|sat|sun|daily|24\/7|\d{1,2}(:\d{2})?\s*(am|pm))\b/i;

function parseBulk(text){
  text=(text||'').replace(/\r\n?/g,'\n').trim();
  if(!text)return {rows:[],mode:'empty'};
  const lines=text.split('\n');
  // ---- Table mode (tabs from a spreadsheet) ----
  if(lines.some(l=>l.includes('\t'))){
    const cells=lines.filter(l=>l.trim()).map(l=>l.split('\t').map(c=>c.trim()));
    let map=BULK_FIELDS.map(f=>f.k), start=0;
    const head=cells[0].map(c=>c.toLowerCase().replace(/[:*]/g,'').trim());
    const hits=head.map(h=>{const f=BULK_FIELDS.find(f=>f.aliases.includes(h));return f?f.k:null});
    if(hits.filter(Boolean).length>=2){map=hits;start=1;}
    const rows=cells.slice(start).map(r=>{const o={};r.forEach((v,i)=>{const k=map[i];if(k&&v)o[k]=o[k]?o[k]+' '+v:v});return o}).filter(o=>o.n);
    return {rows,mode:start?'table with headers':'table (columns in order: '+BULK_FIELDS.map(f=>f.label).join(', ')+')'};
  }
  // ---- Paragraph mode ----
  const blocks=text.split(/\n\s*\n/).map(b=>b.split('\n').map(l=>l.trim()).filter(Boolean)).filter(b=>b.length);
  const rows=blocks.map(b=>{
    const o={n:b[0].replace(/^[-•*]\s*/,'')};const svc=[];
    b.slice(1).forEach(l=>{
      const clean=l.replace(/^(phone|tel|call|ph)\s*[:\-]\s*/i,'');
      const cleanTxt=l.replace(/^(text|sms)\s*[:\-]\s*/i,'');
      if(/^(text|sms)\s*[:\-]/i.test(l)){o.t=o.t||cleanTxt;}
      else if(RX_PHONE.test(clean)&&!o.p){o.p=clean;}
      else if(RX_URL.test(l)&&!o.w){o.w=l.replace(/^https?:\/\//i,'').replace(/\/$/,'');}
      else if((RX_ADDR.test(l)||/^\d+\s+\w+/.test(l)&&/,/.test(l))&&!o.a){
        const m=l.split('|');o.a=m[0].trim();if(m[1])o.c=m[1].trim();
      }
      else if(RX_HOURS.test(l)&&!o.h){o.h=l;}
      else svc.push(l);
    });
    if(svc.length)o.s=svc.join(' ');
    return o;
  });
  return {rows,mode:'one resource per paragraph'};
}

let _bulkTarget=null;
function openBulkEntry(slug,blockIdx){
  _bulkTarget={slug,blockIdx};
  const sec=sheetBlocks[slug][blockIdx];
  const root=document.getElementById('modal-root');
  root.innerHTML=`<div class="modal-overlay" onclick="if(event.target===this)closeBulkEntry()">
    <div class="modal bulk-modal" role="dialog" aria-modal="true" aria-labelledby="bulk-title">
      <h3 id="bulk-title">Bulk add to “${esc(sec.title||'section')}”</h3>
      <p class="bulk-help">Paste rows from Excel or Google Sheets, <b>or</b> plain text with one resource per paragraph (blank line between). In plain text the first line is the name; phone numbers, websites, addresses and hours are sorted out automatically, and anything else becomes the services line. You can fix anything after adding.</p>
      <textarea id="bulk-input" rows="9" placeholder="Hope House&#10;Mon-Sat 10-11am, 12-1pm&#10;112 South St | Utica, NY 13501&#10;315-793-3723&#10;&#10;Rescue Mission of Utica&#10;Bagged lunch&#10;203-205 Rutger St | Utica, NY 13501&#10;315-735-1645" oninput="bulkPreview()"></textarea>
      <div id="bulk-preview" class="bulk-preview"></div>
      <div class="modal-actions">
        <button onclick="closeBulkEntry()">Cancel</button>
        <button class="primary" id="bulk-add-btn" onclick="applyBulkEntry()" disabled>Add resources</button>
      </div>
    </div></div>`;
  document.getElementById('bulk-input').focus();
  document.addEventListener('keydown',bulkEsc);
}
function bulkEsc(e){if(e.key==='Escape')closeBulkEntry()}
function closeBulkEntry(){document.getElementById('modal-root').innerHTML='';document.removeEventListener('keydown',bulkEsc);_bulkTarget=null}
function bulkPreview(){
  const {rows,mode}=parseBulk(document.getElementById('bulk-input').value);
  const pv=document.getElementById('bulk-preview'), btn=document.getElementById('bulk-add-btn');
  btn.disabled=!rows.length;
  btn.textContent=rows.length?`Add ${rows.length} resource${rows.length===1?'':'s'}`:'Add resources';
  if(!rows.length){pv.innerHTML='';return;}
  pv.innerHTML=`<div class="bulk-mode">Reading as: ${esc(mode)}</div><div class="bulk-table-wrap"><table class="bulk-table"><thead><tr>${BULK_FIELDS.map(f=>`<th>${f.label}</th>`).join('')}</tr></thead><tbody>${rows.slice(0,50).map(r=>`<tr>${BULK_FIELDS.map(f=>`<td>${esc(r[f.k]||'')}</td>`).join('')}</tr>`).join('')}</tbody></table></div>${rows.length>50?`<div class="bulk-mode">…and ${rows.length-50} more</div>`:''}`;
}
function applyBulkEntry(){
  if(!_bulkTarget)return;
  const {rows}=parseBulk(document.getElementById('bulk-input').value);
  if(!rows.length)return;
  const {slug,blockIdx}=_bulkTarget;
  const sec=sheetBlocks[slug][blockIdx];
  if(!sec.r)sec.r=[];
  rows.forEach(r=>sec.r.push({...r,id:uid()}));
  openBlocks.add(sec.id);
  closeBulkEntry();
  syncSheetFromBlocks(slug);renderSheetEditor(slug);refreshPreview(slug);
  toast(`Added ${rows.length} resource${rows.length===1?'':'s'}`);
}

// ===================================================================
// HELP PAGE
// ===================================================================
function renderHelp(){
  const el=document.getElementById('editor-body');
  el.innerHTML=`<div class="help-page">
  <h2>Editor guide</h2>
  <p class="help-lead">Quick reminders for anyone editing the Resource Hub. Nothing on this page changes the site.</p>

  <nav class="help-toc">
    <a href="#h-basics">The basics</a><a href="#h-token">GitHub tokens</a><a href="#h-blocks">Blocks</a><a href="#h-resources">Resources</a>
    <a href="#h-bulk">Bulk add</a><a href="#h-site">Site Info</a><a href="#h-preview">Preview</a><a href="#h-trouble">Troubleshooting</a>
  </nav>

  <h3 id="h-basics">The basics</h3>
  <ol>
    <li><b>Load</b> pulls the current draft from GitHub (it happens automatically if your token is saved).</li>
    <li><b>Make your edits.</b> Your work is also auto-saved in this browser every few seconds, so a closed tab can be recovered.</li>
    <li><b>Save</b> (Ctrl+S) stores your draft on GitHub as <code>working.json</code>. The public site does <b>not</b> change. The last 3 saves are kept as backups.</li>
    <li><b>Publish</b> (Ctrl+Shift+P) copies the draft to the live site. Only admins can publish. The live site updates within a minute or two.</li>
  </ol>
  <p>Undo / Redo: Ctrl+Z / Ctrl+Shift+Z (outside of text boxes).</p>

  <h3 id="h-token">GitHub tokens</h3>
  <p>Each editor needs their <b>own free GitHub account</b> and their own token. Never share tokens.</p>
  <ul>
    <li><b>Repo owner:</b> GitHub → Settings → Developer settings → Personal access tokens → <b>Fine-grained tokens</b> → Generate. Repository access: only <code>resources</code>. Permissions → <b>Contents: Read and write</b>.</li>
    <li><b>Other editors:</b> the owner first invites them (repo → Settings → Collaborators). They accept, then create a <b>Tokens (classic)</b> token with only the <code>public_repo</code> box checked.</li>
    <li>Paste the token by clicking <b>GitHub</b> in the top bar → <b>Connect</b>. It is remembered in this browser only. Use <b>Clear</b> on shared computers.</li>
    <li>Tokens expire. When Load or Save starts failing with a permission error, make a new token and paste it in.</li>
  </ul>

  <h3 id="h-blocks">Blocks (the pieces of a sheet)</h3>
  <div class="help-blocks">
    <div><span class="bh-type section">Section</span> A blue header with a list of resources under it. Can have a <b>subtitle</b> line (e.g. what DSS does).</div>
    <div><span class="bh-type faq">FAQ</span> A question with a formatted answer. “Banner” style shows the question as a header bar.</div>
    <div><span class="bh-type callout">Callout</span> A highlighted box for something important.</div>
    <div><span class="bh-type qr">QR</span> QR codes or images with a colored label (printed sheets).</div>
    <div><span class="bh-type notfinding">Not Finding</span> Adds the “Not finding what you need?” bar at the bottom of the printed page.</div>
  </div>
  <p>On each block: <b>Col</b> starts a new column, <b>Pg</b> starts a new printed page, <b>+pt</b> adds space after it. Drag the ⠿ handle to reorder. Use <b>Expand all / Collapse all</b> at the top of a sheet.</p>

  <h3 id="h-resources">Resources</h3>
  <ul>
    <li>Fill in only what you have. Empty fields are simply not shown.</li>
    <li><b>Address</b> and <b>City</b> show as “Address | City”.</li>
    <li>Phone numbers with 10+ digits become tap-to-call links automatically.</li>
    <li><b>Extra locations / phone numbers:</b> for programs with several branches or numbers (e.g. YMCA, DSS by county). Each gets its own line with a label.</li>
    <li>Use <b>Move to…</b> to send a resource to another section on the same sheet.</li>
  </ul>

  <h3 id="h-bulk">Bulk add</h3>
  <p>Open a section and click <b>Bulk add / paste</b>. Paste rows straight from Excel, or plain text with one resource per paragraph. Check the preview table, then click <b>Add</b>. Everything can be edited afterwards.</p>

  <h3 id="h-site">Site Info</h3>
  <ul>
    <li><b>Announcements:</b> the newest 2 show in the sidebar; all current ones are on the Announcements page. Set <b>Expires</b> to have one disappear on its own, <b>Show from</b> to schedule one, <b>Pin</b> to keep one on top, <b>Hide</b> to keep it as a draft.</li>
    <li><b>“Request an update” email:</b> where the request links on every sheet send email. Blank = links hidden.</li>
    <li>Offices, hours and phone numbers feed the sidebar and the printed footer.</li>
  </ul>

  <h3 id="h-preview">Preview</h3>
  <ul>
    <li><b>Web</b>: the real public page, showing your unsaved edits. <b>Phone</b>: the same at phone width. <b>Print / PDF</b>: the printed sheet layout.</li>
    <li>Sheet statuses: <b>Live</b> shows on the site, <b>Coming Soon</b> shows a greyed card, <b>In Progress</b> and <b>Pending</b> are hidden from the public.</li>
  </ul>

  <h3 id="h-trouble">Troubleshooting</h3>
  <ul>
    <li><b>“… does not match”</b> when saving or publishing: GitHub had a newer copy than the editor expected. Wait a few seconds and try again.</li>
    <li><b>“Resource not accessible by personal access token”</b>: the token can’t write. Check it has <b>Contents: Read and write</b> (fine-grained) or <code>public_repo</code> (classic).</li>
    <li><b>Changes not showing on the live site</b>: did you Publish (not just Save)? Then refresh the site with Ctrl+F5.</li>
    <li><b>Editor looks out of date</b> after an update: refresh the editor with Ctrl+F5.</li>
  </ul>
  </div>`;
  el.scrollTop=0;
}
