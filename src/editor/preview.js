// ===================================================================
// PREVIEW RENDERER — live preview for home page and sheet pages
//   'print' : the 8.5x11 printed-sheet layout (rendered here)
//   'web'   : the real public site in an iframe, fed the working data
//   'phone' : same as web, at phone width
// ===================================================================
let PREVIEW_MODE='print';
try{PREVIEW_MODE=localStorage.getItem('chbs-preview-mode')||'print'}catch(e){}
let _pvFrame=null,_pvReady=false,_pvTimer=null,_pvLastTarget=null;

function setPreviewMode(m){
  PREVIEW_MODE=m;
  try{localStorage.setItem('chbs-preview-mode',m)}catch(e){}
  document.querySelectorAll('.preview-toolbar .seg button').forEach(b=>b.classList.toggle('active',b.dataset.pm===m));
  const pc=document.getElementById('preview-content');
  if(m==='print'){if(_pvFrame){_pvFrame.remove();_pvFrame=null;_pvReady=false;}pc.className='';}
  refreshPreview();
}

function previewTarget(slug){
  if(!slug&&currentView!=='sheets'&&currentView!=='welcome'&&currentView!=='siteinfo'&&currentView!=='help')slug=currentView;
  return slug&&DATA.sheets[slug]?slug:'';
}

function refreshPreview(slug){
  const pc=document.getElementById('preview-content');
  document.querySelectorAll('.preview-toolbar .seg button').forEach(b=>b.classList.toggle('active',b.dataset.pm===PREVIEW_MODE));
  if(!dataLoaded){if(_pvFrame){_pvFrame.remove();_pvFrame=null;_pvReady=false;}pc.className='';pc.innerHTML='<div class="empty-state"><h3>Load data to see preview</h3></div>';return;}
  if(PREVIEW_MODE!=='print'){pc.style.zoom='';refreshWebPreview(previewTarget(slug));return;}
  slug=previewTarget(slug);
  if(!slug){pc.innerHTML=renderHomePreview();fitPrintPreview();return;}
  const sheet=DATA.sheets[slug];
  if(!sheet||!sheet.pages||sheet.pages.length===0){pc.innerHTML='<div class="empty-state"><h3>No content yet</h3></div>';return;}
  pc.innerHTML=sheet.pages.map((pg,i)=>renderPagePreview(sheet,pg,i)).join('');
  fitPrintPreview();
}

// Shrink the 8.5in printed pages to fit the panel width
function fitPrintPreview(){
  const pc=document.getElementById('preview-content'), panel=document.getElementById('preview-panel');
  if(!pc||!panel)return;
  if(PREVIEW_MODE!=='print'){pc.style.zoom='';return;}
  const avail=panel.clientWidth-48, pageW=816;
  pc.style.zoom=avail<pageW?String(Math.max(.4,avail/pageW)):'';
}

function refreshWebPreview(target){
  const pc=document.getElementById('preview-content');
  pc.className='web-preview '+PREVIEW_MODE;
  if(!_pvFrame){
    pc.innerHTML='<div class="pv-frame-wrap"><iframe class="pv-frame" title="Website preview" src="../index.html?preview=1"></iframe></div>';
    _pvFrame=pc.querySelector('iframe');_pvReady=false;
  }
  layoutWebPreview();
  clearTimeout(_pvTimer);
  _pvTimer=setTimeout(()=>postPreview(target),150);
}

function postPreview(target){
  if(!_pvFrame||!_pvReady||!_pvFrame.contentWindow)return;
  const view=currentView==='siteinfo'?'announcements':'';
  const t=target||view;
  _pvFrame.contentWindow.postMessage({type:'chbs-preview',data:DATA,sheet:target,view,keepScroll:t===_pvLastTarget},'*');
  _pvLastTarget=t;
}

// Desktop preview renders the site at 1280px wide and scales it to fit
function layoutWebPreview(){
  const pc=document.getElementById('preview-content');
  const wrap=pc&&pc.querySelector('.pv-frame-wrap');
  if(!wrap||!_pvFrame)return;
  const panel=document.getElementById('preview-panel');
  const availW=panel.clientWidth-32, availH=panel.clientHeight-70;
  if(PREVIEW_MODE==='phone'){
    const w=390,h=Math.min(844,availH);
    _pvFrame.style.width=w+'px';_pvFrame.style.height=h+'px';_pvFrame.style.transform='none';
    wrap.style.width=w+'px';wrap.style.height=h+'px';
  } else {
    const W=1280,scale=Math.min(1,availW/W),H=Math.max(400,availH/scale);
    _pvFrame.style.width=W+'px';_pvFrame.style.height=H+'px';_pvFrame.style.transform='scale('+scale+')';
    wrap.style.width=(W*scale)+'px';wrap.style.height=(H*scale)+'px';
  }
}
window.addEventListener('resize',()=>{if(PREVIEW_MODE!=='print')layoutWebPreview();else fitPrintPreview()});
window.addEventListener('message',ev=>{
  if(_pvFrame&&ev.source===_pvFrame.contentWindow&&ev.data&&ev.data.type==='chbs-preview-ready'){
    _pvReady=true;_pvLastTarget=null;postPreview(previewTarget());
  }
});

function renderHomePreview(){
  let cards='';
  DATA.home.forEach(entry=>{
    const slug=slugify(entry.sheetName),sheet=DATA.sheets[slug];
    const has=sheet&&sheet.pages&&sheet.pages.length>0;
    const st=entry.status||'live';
    if(st==='pending'||st==='in-progress')return;
    if(!has&&st!=='coming-soon')return;
    cards+=`<div class="home-card${st==='coming-soon'?' coming-soon':''}"><div class="card-icon">${entry.icon||'📄'}</div><div class="card-title">${esc(entry.title)}</div></div>`;
  });
  return `<div class="home-preview-page"><div class="home-hero"><div class="org-name">Community Health &amp; Behavioral Services</div><h1>Resource Hub</h1><p class="subtitle">Your guide to local services, support, and resources in the Utica area</p></div><div class="home-grid">${cards}</div></div>`;
}

function renderPagePreview(sheet,pg,idx){
  const blocks = pg.blocks || [];
  // Split blocks into columns at newCol flags, extract NOTFINDING
  let cols=[[]], nfBlock=false;
  blocks.forEach(b=>{
    if(b.type==='NOTFINDING'){nfBlock=true;return;}
    if(b.newCol&&cols[cols.length-1].length>0){cols.push([]);}
    cols[cols.length-1].push(b);
  });

  function renderBlock(b){
    const mb=b.spacing?`margin-bottom:${b.spacing}pt`:'';
    switch(b.type){
      case 'FAQ':{
        const content=b.aHTML||faqFallbackHTML(b.a);
        let twoCol='';
        if(b.useTwoCol&&(b.colLeft||b.colRight)){
          twoCol=`<div class="two-col-block"><div>${b.colLeft||''}</div><div>${b.colRight||''}</div></div>`;
        }
        const qHeader=b.headerStyle==='banner'?`<div class="section-hdr">${esc(b.q)}</div>`:`<h3>${esc(b.q)}</h3>`;
        return `<div class="faq-block" style="${mb}">${qHeader}${content}${twoCol}</div>`;
      }
      case 'CALLOUT':{
        const ctContent=b.textHTML||`<p>${esc(b.text).replace(/\n/g,'<br>')}</p>`;
        let twoCol='';
        if(b.useTwoCol&&(b.colLeft||b.colRight)){
          twoCol=`<div class="two-col-block"><div>${b.colLeft||''}</div><div>${b.colRight||''}</div></div>`;
        }
        return `<div class="chbs-callout" style="${mb}"><h3>${esc(b.title)}</h3>${ctContent}${twoCol}</div>`;
      }
      case 'QR':{
        let qh='';
        (b.items||[]).forEach(it=>{
          const imgTag=it.imgData?`<div class="qr-img"><img src="${it.imgData}"></div>`:'';
          qh+=`<div class="qr-banner" style="background:${it.bgColor||'#1b3a5c'}"><span class="qr-label">${esc(it.label)}</span>${imgTag}</div>`;
        });
        return `<div style="${mb}">${qh}</div>`;
      }
      case 'SECTION':{
        let s=`<div class="section-hdr">${esc(b.title)}</div>`+(b.sub?`<div class="section-sub">${esc(b.sub)}</div>`:'');
        (b.r||[]).forEach(r=>{s+=renderEntryPreview(r)});
        return `<div style="${mb}">${s}</div>`;
      }
      default: return '';
    }
  }

  let body='', cls='page-body one-col';
  if(cols.length>=2){
    cls='page-body two-col';
    body=cols.map(col=>`<div class="resource-column">${col.map(renderBlock).join('')}</div>`).join('');
  } else {
    body=`<div class="resource-column">${cols[0].map(renderBlock).join('')}</div>`;
  }

  const nf=nfBlock?`<div class="not-finding-bar"><h4>Not Finding What You Need?</h4><p>Speak with any staff at CHBS, or try: <a>United Way 211</a> · <a>NY Connects</a> 1-800-342-9871 · <a>Oneida County System of Care</a> 315-768-3660</p></div>`:'';
  return `<div class="print-page"><div class="page-header"><h1>${(sheet.title||'').toUpperCase()}</h1></div><div class="${cls}">${body}</div>${nf}<div class="page-footer"><div class="footer-group"><div class="footer-col"><h4>Utica Office</h4><p>1002 Oswego St.<br>Utica, NY 13502</p></div><div class="footer-col"><h4>Rome Office</h4><p>207 W. Dominick St.<br>Rome, NY 13440</p></div><div class="footer-col"><h4>Herkimer Office</h4><p>235 N. Prospect St.<br>Herkimer, NY 13350</p></div><div class="footer-col"><p>Call: 315-798-8868<br>Fax: 315-733-7105</p></div></div><div class="footer-group"><div class="footer-col"><h4>Crisis Stabilization Center</h4><p>1002 Oswego St.<br>Utica NY, 13502</p></div><div class="footer-col"><p><b>24/7/365</b><br>Call: 315-520-7802</p></div></div></div></div>`;
}

function faqFallbackHTML(text){
  if(!text)return'';
  const lines=text.split('\n');let html='',inList=false;
  for(let i=0;i<lines.length;i++){
    const line=lines[i].trim();
    if(!line){if(inList){html+='</ul>';inList=false;}continue;}
    if(inList){
      if(line.endsWith(':')){html+='</ul>';inList=false;html+=`<p>${esc(line)}</p>`}
      else{html+=`<li>${esc(line)}</li>`}
    } else {
      let prev='';for(let j=i-1;j>=0;j--){if(lines[j].trim()){prev=lines[j].trim();break;}}
      if(prev.endsWith(':')&&!line.endsWith(':')){inList=true;html+='<ul>';html+=`<li>${esc(line)}</li>`}
      else{html+=`<p>${esc(line)}</p>`}
    }
  }
  if(inList)html+='</ul>';
  return html;
}

// renderSecsPreview removed — flat block renderer handles all block types inline

function renderEntryPreview(r){
  let ct=[];
  if(r.p)ct.push(`<span class="ph"><svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.127.96.361 1.903.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0 1 22 16.92z"/></svg> ${esc(r.p)}</span>`);
  if(r.t)ct.push(`<span class="tx"><svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg> ${esc(r.t)}</span>`);
  if(r.w)ct.push(`<a class="ws">${esc(r.w)}</a>`);
  let addr=r.a?`<div class="res-addr"><svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg> ${esc(r.a)}${r.c?' | '+esc(r.c):''}</div>`:'';
  let hrs=r.h?`<div class="res-hours">${esc(r.h)}</div>`:'';
  return `<div class="res-entry"><div class="res-name">${esc(r.n)}</div>${r.s?`<div class="res-svc">${esc(r.s)}</div>`:''}${hrs}${addr}${ct.length?`<div class="res-contact">${ct.join(' ')}</div>`:''}${renderLocsPreview(r)}</div>`;
}

function renderLocsPreview(r){
  const locs=(r.locs||[]).filter(x=>x&&(x.l||x.p||x.a));
  if(!locs.length)return '';
  return '<ul class="res-locs">'+locs.map(x=>'<li>'+(x.l?`<span class="loc-label">${esc(x.l)}</span>`:'')+(x.p?`<span class="ph">${esc(x.p)}</span>`:'')+(x.a?`<span class="loc-addr">${esc(x.a)}${x.c?' | '+esc(x.c):''}</span>`:'')+(x.h?`<span class="loc-hours">${esc(x.h)}</span>`:'')+'</li>').join('')+'</ul>';
}
