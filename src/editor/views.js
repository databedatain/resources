// ===================================================================
// VIEWS — sheet management, menus, site info, and view routing
// ===================================================================
function addNewSheet(){const name=prompt('Sheet name:');if(!name)return;const slug=slugify(name);DATA.home.push({sheetName:name,title:name,icon:'📄',status:'live',owner:'',comments:''});DATA.sheets[slug]={title:name,icon:'📄',status:'live',owner:'',comments:'',pages:[{blocks:[]}]};sheetBlocks[slug]=[];renderSheetList();toast('Sheet added: '+name)}

function editSheetIcon(slug){
  const entry=DATA.home.find(h=>slugify(h.sheetName)===slug);
  if(!entry)return;
  const icon=prompt('Enter an emoji icon for this sheet:',entry.icon&&!entry.icon.startsWith('<img')?entry.icon:'📄');
  if(icon===null)return;
  entry.icon=icon;
  if(DATA.sheets[slug])DATA.sheets[slug].icon=icon;
  renderSheetEditor(slug);refreshPreview(slug);
}

var STATUSES=['live','in-progress','pending','coming-soon'];
function statusLabel(s){return{'live':'Live','in-progress':'In Progress','pending':'Pending','coming-soon':'Coming Soon'}[s||'live']||'Live'}
function setStatus(idx,newStatus){var e=DATA.home[idx];e.status=newStatus;var slug=slugify(e.sheetName);if(DATA.sheets[slug])DATA.sheets[slug].status=newStatus;renderSheetList();refreshPreview();toast(esc(e.title)+' → '+statusLabel(newStatus))}

function uploadSheetIcon(slug){
  document.getElementById('icon-upload-'+slug).click();
}

function handleSheetIconUpload(ev,slug){
  const file=ev.target.files[0];
  if(!file)return;
  const reader=new FileReader();
  reader.onload=function(e){
    const entry=DATA.home.find(h=>slugify(h.sheetName)===slug);
    if(!entry)return;
    const imgTag=`<img src="${e.target.result}" style="width:28px;height:28px;object-fit:contain">`;
    entry.icon=imgTag;
    if(DATA.sheets[slug])DATA.sheets[slug].icon=imgTag;
    renderSheetEditor(slug);refreshPreview(slug);
    toast('Icon updated');
  };
  reader.readAsDataURL(file);
  ev.target.value='';
}

function updateSheetTitle(slug,newTitle){
  const entry=DATA.home.find(h=>slugify(h.sheetName)===slug);
  if(!entry)return;
  entry.title=newTitle;
  if(DATA.sheets[slug])DATA.sheets[slug].title=newTitle;
  refreshPreview(slug);
}
function updateSheetOwner(slug,owner){
  const entry=DATA.home.find(h=>slugify(h.sheetName)===slug);
  if(!entry)return;
  entry.owner=owner;
  if(DATA.sheets[slug])DATA.sheets[slug].owner=owner;
}
function updateSheetComments(slug,comments){
  const entry=DATA.home.find(h=>slugify(h.sheetName)===slug);
  if(!entry)return;
  entry.comments=comments;
  if(DATA.sheets[slug])DATA.sheets[slug].comments=comments;
}
function toggleAddMenu(e){e.stopPropagation();document.getElementById('add-menu').classList.toggle('open')}
function closeAddMenu(){const m=document.getElementById('add-menu');if(m)m.classList.remove('open')}
document.addEventListener('click',closeAddMenu);

// ===================================================================
// VIEW MANAGEMENT — site info, navigation, and drop zone
// ===================================================================
function getSiteInfo(){
  if(!DATA.siteInfo)DATA.siteInfo={};
  const d=DATA.siteInfo;
  if(!d.offices)d.offices=[
    {label:'Utica',address:'1002 Oswego St., Utica 13502'},
    {label:'Rome',address:'207 W. Dominick St., Rome 13440'},
    {label:'Herkimer',address:'235 N. Prospect St., Herkimer 13350'}
  ];
  if(!d.hours)d.hours='Mon\u2013Fri 8am \u2013 4:30pm';
  if(!d.phone)d.phone='315-798-8868';
  if(!d.fax)d.fax='315-733-7105';
  if(!d.crisisAddress)d.crisisAddress='1002 Oswego St., Utica 13502';
  if(!d.crisisPhone)d.crisisPhone='315-520-7802';
  if(!d.crisisHours)d.crisisHours='24/7/365';
  return d;
}

function renderSiteInfo(){
  const el=document.getElementById('editor-body');
  const d=getSiteInfo();
  let officesHTML='';
  d.offices.forEach((o,i)=>{
    officesHTML+=`<div style="display:flex;gap:6px;margin-bottom:6px;align-items:center">
      <input type="text" value="${esc(o.label)}" placeholder="Label" style="width:80px;padding:5px 8px;border:1px solid var(--g200);border-radius:4px;font-size:.82rem" onchange="DATA.siteInfo.offices[${i}].label=this.value;siChanged()">
      <input type="text" value="${esc(o.address)}" placeholder="Address" style="flex:1;padding:5px 8px;border:1px solid var(--g200);border-radius:4px;font-size:.82rem" onchange="DATA.siteInfo.offices[${i}].address=this.value;siChanged()">
      <button onclick="DATA.siteInfo.offices.splice(${i},1);renderSiteInfo();siChanged()" style="padding:3px 8px;border:1px solid var(--danger);border-radius:4px;background:var(--danger-light);color:var(--danger);font-size:.75rem;cursor:pointer">\u00d7</button>
    </div>`;
  });
  el.innerHTML=`<div style="max-width:600px">
    <h2 style="font-size:1.1rem;color:var(--bd);margin-bottom:1rem;border-bottom:1px solid var(--g200);padding-bottom:.5rem">Site Info</h2>

    <div class="si-section">
      <div class="si-head"><label>Announcements</label><button class="si-add" onclick="addAnnouncement()">+ Add announcement</button></div>
      <div class="si-help">The newest ${'2'} show in the sidebar; all current ones are on the Announcements page. Leave "Expires" blank to keep one up until you remove it.</div>
      ${renderAnnouncementsEditor(d)}
    </div>

    <div class="si-section">
      <label class="si-label">"Request an update" email</label>
      <div class="si-help">Where the "Request an update" links send email. Leave blank to hide the links.</div>
      <input type="email" class="si-input" value="${esc(d.updateEmail||'')}" placeholder="e.g. resourcehub@yourorg.org" onchange="DATA.siteInfo.updateEmail=this.value.trim();siChanged()">
    </div>

    <label style="font-weight:700;font-size:.82rem;color:var(--g700);display:block;margin-bottom:4px">Offices</label>
    <div id="si-offices">${officesHTML}</div>
    <button onclick="DATA.siteInfo.offices.push({label:'',address:''});renderSiteInfo();siChanged()" style="padding:4px 12px;border:1px solid var(--accent);border-radius:4px;background:var(--accent-light);color:var(--accent);font-size:.78rem;font-weight:600;cursor:pointer;margin-bottom:1rem">+ Add Office</button>

    <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:1rem">
      <div>
        <label style="font-weight:700;font-size:.82rem;color:var(--g700);display:block;margin-bottom:4px">Hours</label>
        <input type="text" value="${esc(d.hours)}" style="width:100%;padding:6px 8px;border:1px solid var(--g200);border-radius:4px;font-size:.85rem" onchange="DATA.siteInfo.hours=this.value;siChanged()">
      </div>
      <div>
        <label style="font-weight:700;font-size:.82rem;color:var(--g700);display:block;margin-bottom:4px">Phone</label>
        <input type="text" value="${esc(d.phone)}" style="width:100%;padding:6px 8px;border:1px solid var(--g200);border-radius:4px;font-size:.85rem" onchange="DATA.siteInfo.phone=this.value;siChanged()">
      </div>
      <div>
        <label style="font-weight:700;font-size:.82rem;color:var(--g700);display:block;margin-bottom:4px">Fax</label>
        <input type="text" value="${esc(d.fax)}" style="width:100%;padding:6px 8px;border:1px solid var(--g200);border-radius:4px;font-size:.85rem" onchange="DATA.siteInfo.fax=this.value;siChanged()">
      </div>
    </div>

    <label style="font-weight:700;font-size:.82rem;color:var(--g700);display:block;margin-bottom:4px;margin-top:.5rem;border-top:1px solid var(--g200);padding-top:.75rem">Crisis Stabilization Center</label>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:1rem">
      <div>
        <label style="font-size:.75rem;color:var(--g500);display:block;margin-bottom:2px">Address</label>
        <input type="text" value="${esc(d.crisisAddress)}" style="width:100%;padding:6px 8px;border:1px solid var(--g200);border-radius:4px;font-size:.85rem" onchange="DATA.siteInfo.crisisAddress=this.value;siChanged()">
      </div>
      <div>
        <label style="font-size:.75rem;color:var(--g500);display:block;margin-bottom:2px">Phone</label>
        <input type="text" value="${esc(d.crisisPhone)}" style="width:100%;padding:6px 8px;border:1px solid var(--g200);border-radius:4px;font-size:.85rem" onchange="DATA.siteInfo.crisisPhone=this.value;siChanged()">
      </div>
      <div>
        <label style="font-size:.75rem;color:var(--g500);display:block;margin-bottom:2px">Hours</label>
        <input type="text" value="${esc(d.crisisHours)}" style="width:100%;padding:6px 8px;border:1px solid var(--g200);border-radius:4px;font-size:.85rem" onchange="DATA.siteInfo.crisisHours=this.value;siChanged()">
      </div>
    </div>
  </div>`;
}

// ---- Site Info helpers ----
function siChanged(){
  if(typeof pushUndo==='function')pushUndo();
  if(typeof scheduleAutosave==='function')scheduleAutosave();
  refreshPreview();
}
function todayISO(){const d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')}
function annList(){
  const d=getSiteInfo();
  if(!d.announcementsList){
    // One-time move of the old single announcement text into the list
    const old=(d.announcements||'').trim();
    d.announcementsList=(old&&!/^Space for news/.test(old))?[{title:'',text:old,date:todayISO(),expires:'',pinned:false,hidden:false}]:[];
  }
  return d.announcementsList;
}
function renderAnnouncementsEditor(){
  const list=annList(), t=todayISO();
  if(!list.length)return '<div class="si-empty">No announcements yet.</div>';
  return list.map((a,i)=>{
    const expired=a.expires&&a.expires<t, future=a.start&&a.start>t;
    const badge=a.hidden?'<span class="ann-badge draft">Hidden</span>':expired?'<span class="ann-badge expired">Expired</span>':future?'<span class="ann-badge future">Scheduled</span>':'<span class="ann-badge live">Showing</span>';
    return `<div class="ann-edit${a.hidden||expired?' dim':''}">
      <div class="ann-edit-top">${badge}
        <input class="ann-title-in" value="${esc(a.title||'')}" placeholder="Title (optional)" onchange="annSet(${i},'title',this.value)">
        <button title="Move up" onclick="annMove(${i},-1)" ${i===0?'disabled':''}>↑</button>
        <button title="Move down" onclick="annMove(${i},1)" ${i===list.length-1?'disabled':''}>↓</button>
        <button class="del" title="Delete" onclick="annDelete(${i})">✕</button>
      </div>
      <textarea rows="2" placeholder="Announcement text (links starting with https:// become clickable)" onchange="annSet(${i},'text',this.value)">${esc(a.text||'')}</textarea>
      <div class="ann-edit-meta">
        <label>Posted <input type="date" value="${esc(a.date||'')}" onchange="annSet(${i},'date',this.value)"></label>
        <label>Show from <input type="date" value="${esc(a.start||'')}" onchange="annSet(${i},'start',this.value)"></label>
        <label>Expires <input type="date" value="${esc(a.expires||'')}" onchange="annSet(${i},'expires',this.value)"></label>
        <label class="chk"><input type="checkbox" ${a.pinned?'checked':''} onchange="annSet(${i},'pinned',this.checked)"> Pin to top</label>
        <label class="chk"><input type="checkbox" ${a.hidden?'checked':''} onchange="annSet(${i},'hidden',this.checked)"> Hide</label>
      </div>
    </div>`;}).join('');
}
function addAnnouncement(){annList().unshift({title:'',text:'',date:todayISO(),start:'',expires:'',pinned:false,hidden:false});renderSiteInfo();siChanged()}
function annSet(i,k,v){annList()[i][k]=v;siChanged();if(['expires','start','hidden','pinned'].includes(k))renderSiteInfo()}
function annMove(i,dir){const l=annList(),j=i+dir;if(j<0||j>=l.length)return;[l[i],l[j]]=[l[j],l[i]];renderSiteInfo();siChanged()}
function annDelete(i){if(!confirm('Delete this announcement?'))return;annList().splice(i,1);renderSiteInfo();siChanged()}

function showView(view){
  currentView=view;
  document.querySelectorAll('.top-bar .nav-btn').forEach(b=>b.classList.remove('active'));
  var navId=view==='siteinfo'?'nav-siteinfo':view==='help'?'nav-help':'nav-sheets';
  var nb=document.getElementById(navId);if(nb)nb.classList.add('active');
  var sr=document.getElementById('submit-reminder');if(sr)sr.style.display=dataLoaded?'':'none';
  if(view==='sheets'&&dataLoaded){renderSheetList();refreshPreview()}
  else if(view==='siteinfo'&&dataLoaded){renderSiteInfo();refreshPreview()}
  else if(view==='help'){renderHelp();if(dataLoaded)refreshPreview()}
  else if(view==='welcome'){
    document.getElementById('editor-body').innerHTML=`<div class="welcome-screen"><h2>CHBS Resource Hub Editor</h2><p>Load your data to get started.</p><div class="welcome-actions"><button class="welcome-btn primary" onclick="ghLoad()">Load from GitHub</button><button class="welcome-btn" onclick="importJSON()">Import Local JSON File</button><button class="welcome-btn" onclick="importExcel()">Import from Excel/CSV</button><button class="welcome-btn" onclick="startEmpty()">Start Empty</button></div><div class="drop-zone" id="drop-zone">Drop a .json, .xlsx, or .csv file here</div></div>`;
    setupDropZone();
  }
}
function openSheet(slug){currentView=slug;renderSheetEditor(slug);refreshPreview(slug)}
function startEmpty(){if(dataLoaded&&!confirm('This will discard all current data. Continue?'))return;DATA={home:[],sheets:{}};dataLoaded=true;initBlocks();showView('sheets');toast('Started with empty project')}

function setupDropZone(){
  const dz=document.getElementById('drop-zone');
  if(!dz)return;
  ['dragenter','dragover'].forEach(e=>dz.addEventListener(e,ev=>{ev.preventDefault();dz.classList.add('drag-over')}));
  ['dragleave','drop'].forEach(e=>dz.addEventListener(e,ev=>{ev.preventDefault();dz.classList.remove('drag-over')}));
  dz.addEventListener('drop',ev=>{
    const file=ev.dataTransfer.files[0];
    if(!file)return;
    if(file.name.endsWith('.json'))loadJSONFile(file);
    else if(file.name.endsWith('.xlsx')||file.name.endsWith('.xls')||file.name.endsWith('.csv'))loadExcelFile(file);
    else alert('Please drop a .json, .xlsx, or .csv file.');
  });
}
