/* ===================================================================
   CHBS Resource Hub — Public Site Logic
   Fetches published.json and renders the entire site dynamically.
   =================================================================== */

(function () {
  'use strict';

  // --- Utility ---
  function slugify(s) { return s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''); }
  function esc(s) { return s ? String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;') : ''; }
  // Plain text from stored rich-text HTML (DOMParser is inert: no scripts or image loads)
  function htmlToText(html) {
    if (!html) return '';
    var doc = new DOMParser().parseFromString(String(html), 'text/html');
    return (doc.body.textContent || '').replace(/\s+/g, ' ').trim();
  }
  function blurbOf(plain, html) {
    var t = plain ? String(plain).replace(/\s+/g, ' ').trim() : '';
    return t || htmlToText(html);
  }

  // --- SVG Icons ---
  var ICO_PH = '<svg class="ico" width="14" height="14" aria-hidden="true" focusable="false" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.127.96.361 1.903.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0 1 22 16.92z"/></svg>';
  var ICO_TX = '<svg class="ico" width="14" height="14" aria-hidden="true" focusable="false" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>';
  var ICO_PIN = '<svg class="ico" width="14" height="14" aria-hidden="true" focusable="false" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>';

  // --- State ---
  var DATA = null;
  var SEARCH_INDEX = [];
  var PENDING_HL = null;
  var IS_PREVIEW = /[?&]preview=1\b/.test(location.search) && window.parent !== window;
  var TEXT_MODE = false;   // plain "Text only" view of sheets, remembered per browser
  try { TEXT_MODE = localStorage.getItem('chbs-text-mode') === '1'; } catch (e) {}   // { sheet, key, words } set when a search result is clicked

  // Search result blurbs: up to this many characters show in full inline;
  // longer ones are clipped to two lines and shown in full in a hover popup.
  var BLURB_INLINE_MAX = 160;
  var BLURB_POPUP_MAX = 600;
  // How long highlights last after jumping to a sheet (keep in sync with CSS)
  var HL_ENTRY_MS = 6000;
  var HL_WORDS_MS = 8000;

  // =========================================================
  // DATA LOADING
  // =========================================================
  function loadData() {
    // Add a loading overlay without destroying the existing DOM elements
    var container = document.getElementById('main-content');
    var overlay = document.createElement('div');
    overlay.className = 'loading-overlay';
    overlay.id = 'loading-overlay';
    overlay.innerHTML = '<div class="spinner"></div><p>Loading resources\u2026</p>';
    // Hide home page content while loading
    var homePage = document.getElementById('home-page');
    if (homePage) homePage.style.display = 'none';
    container.appendChild(overlay);

    // Editor live preview: the editor embeds this page in an iframe with
    // ?preview=1 and sends its working data by postMessage instead.
    if (IS_PREVIEW) {
      window.addEventListener('message', function (ev) {
        if (ev.source !== window.parent || !ev.data || ev.data.type !== 'chbs-preview') return;
        DATA = ev.data.data;
        SEARCH_INDEX = buildIndex();
        var ol = document.getElementById('loading-overlay');
        if (ol) ol.remove();
        if (homePage) homePage.style.display = '';
        var mc = document.querySelector('.main-content'), keep = mc ? mc.scrollTop : 0;
        var sb = document.querySelector('.sheet-body'), keepSb = sb ? sb.scrollTop : 0;
        var target = ev.data.sheet && DATA.sheets[ev.data.sheet] ? '#/' + ev.data.sheet : (ev.data.view === 'announcements' ? '#/announcements' : '');
        if (location.hash !== target) history.replaceState(null, null, target || location.pathname + location.search);
        try { renderSidebar(); renderHome(); handleRoute(); } catch (e) { console.error(e); }
        if (ev.data.keepScroll) {
          if (mc) mc.scrollTop = keep;
          var sb2 = document.querySelector('.sheet-body'); if (sb2) sb2.scrollTop = keepSb;
        }
      });
      window.parent.postMessage({ type: 'chbs-preview-ready' }, '*');
      return;
    }

    fetch('data/published.json', { cache: 'no-cache' })
      .then(function (r) {
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.json();
      })
      .then(function (json) {
        DATA = json;
        SEARCH_INDEX = buildIndex();
        // Remove loading overlay and restore home page
        var ol = document.getElementById('loading-overlay');
        if (ol) ol.remove();
        if (homePage) homePage.style.display = '';
        // Render inside try/catch so fetch errors and render errors are separate
        try {
          renderSidebar();
          renderHome();
          handleRoute();
        } catch (renderErr) {
          console.error('Render error:', renderErr);
        }
      })
      .catch(function (err) {
        console.error('Load error:', err);
        var ol = document.getElementById('loading-overlay');
        if (ol) ol.innerHTML = '<h2 style="color:var(--p4);font-family:\'Barlow Condensed\',sans-serif;margin-bottom:.5rem">Unable to load resources</h2><p style="color:rgba(255,255,255,.5)">' + esc(err.message) + '</p><button onclick="location.reload()" style="margin-top:1rem;padding:.5rem 1.5rem;border:1px solid rgba(255,255,255,.2);background:transparent;color:#fff;border-radius:6px;cursor:pointer;font-family:\'Barlow\',sans-serif;font-weight:600">Retry</button>';
      });
  }

  // =========================================================
  // SIDEBAR (dynamic from siteInfo)
  // =========================================================
  function renderSidebar() {
    var si = DATA.siteInfo || {};
    var offices = si.offices || [];
    var ann = si.announcements || '';

    // Announcements (list with optional expiry; falls back to the old single text)
    var annEl = document.getElementById('sidebar-ann');
    if (annEl) {
      var list = activeAnnouncements();
      if (!list.length && ann && !si.announcementsList) list = [{ text: ann }];
      if (!list.length) { annEl.style.display = 'none'; annEl.classList.add('empty'); }
      else {
        annEl.classList.remove('empty');
        var shown = list.slice(0, ANN_SIDEBAR_MAX);
        annEl.innerHTML = '<div class="ann-label">Announcements</div>' + shown.map(annItemHTML).join('') +
          (list.length > shown.length || list.some(function (a) { return a.title && a.text && a.text.length > 140; }) ? '<a class="ann-more" href="#/announcements">See all announcements' + (list.length > shown.length ? ' (' + list.length + ')' : '') + ' \u2192</a>' : '');
      }
    }

    // Offices
    var officeEl = document.getElementById('sidebar-offices');
    if (officeEl) {
      officeEl.innerHTML = offices.map(function (o) {
        return '<div class="office"><strong>' + esc(o.label) + '</strong> ' + esc(o.address) + '</div>';
      }).join('');
    }

    // Contact info
    var contactEl = document.getElementById('sidebar-contact');
    if (contactEl) {
      var hours = si.hours || 'Mon\u2013Fri 8am \u2013 4:30pm';
      var phone = si.phone || '315-798-8868';
      var fax = si.fax || '315-733-7105';
      var digits = phone.replace(/[^0-9]/g, '');
      contactEl.innerHTML = esc(hours) + '<br><span class="phone-main"><a href="tel:' + digits + '">' + esc(phone) + '</a></span> <span style="opacity:.4;font-size:.63rem;margin-left:.2rem">Fax: ' + esc(fax) + '</span>';
    }

    // Crisis info
    var crisisEl = document.getElementById('sidebar-crisis');
    if (crisisEl) {
      var cAddr = si.crisisAddress || '1002 Oswego St., Utica 13502';
      var cPhone = si.crisisPhone || '315-520-7802';
      var cHours = si.crisisHours || '24/7/365';
      var cDigits = cPhone.replace(/[^0-9]/g, '');
      crisisEl.innerHTML = esc(cAddr) + '<br><b>' + esc(cHours) + '</b> \u00b7 <a href="tel:' + cDigits + '">' + esc(cPhone) + '</a>';
    }
    renderUpdateLinks();
  }


  // =========================================================
  // ANNOUNCEMENTS
  // =========================================================
  var ANN_SIDEBAR_MAX = 2;
  function todayISO() { var d = new Date(); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
  function activeAnnouncements() {
    var si = (DATA && DATA.siteInfo) || {}, t = todayISO();
    return (si.announcementsList || []).filter(function (a) {
      return a && (a.title || a.text) && !a.hidden && (!a.start || a.start <= t) && (!a.expires || a.expires >= t);
    }).sort(function (a, b) {
      if (!!b.pinned !== !!a.pinned) return b.pinned ? 1 : -1;
      return (b.date || '').localeCompare(a.date || '');
    });
  }
  function fmtDate(iso) {
    if (!iso) return '';
    var p = iso.split('-'); if (p.length !== 3) return esc(iso);
    var m = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][parseInt(p[1], 10) - 1];
    return m ? m + ' ' + parseInt(p[2], 10) + ', ' + p[0] : esc(iso);
  }
  function linkify(text) {
    return esc(text).replace(/\n/g, '<br>').replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" target="_blank" rel="noopener">$1</a>');
  }
  function annItemHTML(a) {
    return '<div class="ann-item' + (a.pinned ? ' pinned' : '') + '">' + (a.title ? '<div class="ann-title">' + esc(a.title) + '</div>' : '') +
      (a.text ? '<p>' + linkify(a.text) + '</p>' : '') + (a.date ? '<div class="ann-date">' + fmtDate(a.date) + '</div>' : '') + '</div>';
  }
  function showAnnouncements() {
    var hp = document.getElementById('home-page'); if (hp) hp.classList.remove('active');
    var annSide = document.getElementById('sidebar-ann'); if (annSide) annSide.style.display = 'none';
    renderSheetNav('');
    var sc = document.getElementById('sheet-container');
    sc.className = '';
    var list = activeAnnouncements();
    var si = DATA.siteInfo || {};
    if (!list.length && si.announcements && !si.announcementsList) list = [{ text: si.announcements }];
    sc.innerHTML = '<div class="screen-view"><div class="sheet-header"><a class="back-link" href="#/" aria-label="Back to Resource Hub">\u2190 Back</a><h2>ANNOUNCEMENTS</h2><span></span></div><div class="sheet-body ann-page">' +
      (list.length ? list.map(annItemHTML).join('') : '<p class="ann-none">No announcements right now.</p>') + '</div></div>';
    document.querySelector('.main-content').scrollTop = 0;
    document.title = 'CHBS Resource Hub \u2013 Announcements';
  }

  // =========================================================
  // REQUEST AN UPDATE (mailto link; shown only when an email is set)
  // =========================================================
  function updateMailto(sheetTitle) {
    var si = (DATA && DATA.siteInfo) || {};
    var email = (si.updateEmail || '').trim();
    if (!email) return '';
    var subj = 'Resource Hub update' + (sheetTitle ? ': ' + sheetTitle : '');
    var body = 'Page: ' + (sheetTitle || 'Resource Hub') + '\n\n' +
      'What needs to change (or what resource should we add)?\n\n\n' +
      'Name of the program / agency:\n' +
      'Correct phone, address, hours, or website:\n\n' +
      'Your name and contact (optional):\n';
    return 'mailto:' + encodeURI(email) + '?subject=' + encodeURIComponent(subj) + '&body=' + encodeURIComponent(body);
  }
  function renderUpdateLinks() {
    var f = document.getElementById('nf-update');
    if (!f) return;
    var href = updateMailto('');
    f.innerHTML = href ? '<span class="sep">&#xb7;</span><a href="' + esc(href) + '">Suggest an update or a new resource</a>' : '';
  }

  // =========================================================
  // HOME PAGE
  // =========================================================
  function renderHome() {
    var g = document.getElementById('home-grid');
    if (!g) return;
    g.innerHTML = '';
    DATA.home.forEach(function (e) {
      var slug = slugify(e.sheetName), sh = DATA.sheets[slug];
      var has = sh && sh.pages && sh.pages.length > 0 && sh.pages.some(function (p) { return p.blocks && p.blocks.length > 0; });
      var st = e.status || 'live';
      if (st === 'pending' || st === 'in-progress') return;
      if (!has && st !== 'coming-soon') return;
      var c = document.createElement('a');
      c.className = 'home-card' + (st === 'coming-soon' ? ' coming-soon' : '');
      c.setAttribute('data-sheet', slug);
      if (st !== 'coming-soon' && has) { c.href = '#/' + slug; }
      else { c.href = '#'; c.addEventListener('click', function (ev) { ev.preventDefault(); }); }
      c.innerHTML = '<div class="card-icon">' + (e.icon || '') + '</div><div class="card-title">' + esc(e.title) + '</div>';
      g.appendChild(c);
    });
  }

  function renderSheetNav(activeSlug) {
    var nav = document.getElementById('sheet-nav');
    var html = '<div class="sheets-label">Resources</div><a href="#/" style="margin-bottom:.4rem">\u2190 Back to Hub</a>';
    DATA.home.forEach(function (e) {
      var slug = slugify(e.sheetName), sh = DATA.sheets[slug];
      var has = sh && sh.pages && sh.pages.length > 0 && sh.pages.some(function (p) { return p.blocks && p.blocks.length > 0; });
      var st = e.status || 'live';
      if (st === 'pending' || st === 'in-progress' || st === 'coming-soon') return;
      if (!has) return;
      html += '<a href="#/' + slug + '"' + (slug === activeSlug ? ' class="active"' : '') + '>' + ((e.icon && e.icon.length < 10) ? e.icon + ' ' : '') + esc(e.title) + '</a>';
    });
    nav.innerHTML = html;
    nav.style.display = '';
  }

  // =========================================================
  // SEARCH
  // =========================================================
  function buildIndex() {
    var idx = [];
    for (var slug in DATA.sheets) {
      var sh = DATA.sheets[slug];
      if (!sh.pages || !sh.pages.length) continue;
      var st = 'live', icon = '';
      DATA.home.forEach(function (e) { if (slugify(e.sheetName) === slug) { icon = e.icon || ''; st = e.status || 'live'; } });
      if (st === 'pending' || st === 'in-progress') continue;
      var hasContent = sh.pages.some(function (p) { return p.blocks && p.blocks.length > 0; });
      if (!hasContent) continue;
      idx.push({ text: sh.title.toLowerCase(), name: sh.title, detail: 'Resource Sheet', sheet: slug, sheetTitle: sh.title, icon: icon, type: 'sheet', pri: 0 });
      sh.pages.forEach(function (pg) {
        (pg.blocks || []).forEach(function (b) {
          if (b.type === 'FAQ' && b.q) {
            var fb = blurbOf(b.a, b.aHTML);
            idx.push({ text: (sh.title + ' ' + b.q + ' ' + fb).toLowerCase(), name: b.q, detail: '', blurb: fb, key: 'q:' + b.q, sheet: slug, sheetTitle: sh.title, icon: icon, type: 'info', pri: 1 });
          }
          if (b.type === 'CALLOUT' && b.title) {
            var cb = blurbOf(b.text, b.textHTML);
            idx.push({ text: (sh.title + ' ' + b.title + ' ' + cb).toLowerCase(), name: b.title, detail: '', blurb: cb, key: 'c:' + b.title, sheet: slug, sheetTitle: sh.title, icon: icon, type: 'info', pri: 1 });
          }
          if (b.type === 'SECTION') {
            (b.r || []).forEach(function (r) {
              var locTxt = (r.locs || []).map(function (x) { return [x.l, x.p, x.a, x.c, x.h].filter(Boolean).join(' '); }).join(' ');
              idx.push({ text: [sh.title, b.title, b.sub, r.n, r.s, r.p, r.a, r.c, r.h, r.w, r.t, locTxt].filter(Boolean).join(' ').toLowerCase(), name: r.n || '', detail: [r.s, r.p, r.a].filter(Boolean).join(' \u00b7 '), key: 'r:' + (r.n || ''), sheet: slug, sheetTitle: sh.title, icon: icon, type: 'resource', pri: 2 });
            });
          }
        });
      });
    }
    return idx;
  }

  function handleSearch() {
    var q = document.getElementById('search-input').value.trim().toLowerCase();
    var grid = document.getElementById('home-grid');
    var sr = document.getElementById('search-results');
    var nr = document.getElementById('no-results');
    var cards = grid.querySelectorAll('.home-card');
    cards.forEach(function (c) { c.classList.remove('highlighted'); });
    if (!q) {
      sr.className = 'search-results'; sr.innerHTML = '';
      nr.style.display = 'none';
      return;
    }
    var words = q.split(/\s+/);
    var matches = SEARCH_INDEX.filter(function (item) { return words.every(function (w) { return item.text.indexOf(w) > -1; }); });
    matches.sort(function (a, b) { return (a.pri || 2) - (b.pri || 2); });
    var hitSheets = {};
    matches.forEach(function (m) { hitSheets[m.sheet] = 1; });
    cards.forEach(function (c) { if (hitSheets[c.getAttribute('data-sheet')]) c.classList.add('highlighted'); });
    var results = [], seen = {};
    matches.forEach(function (m) {
      if (m.type === 'sheet') return;
      var k = m.name + '|' + m.sheet; if (seen[k]) return; seen[k] = 1;
      results.push(m);
    });
    if (matches.length === 0) { nr.style.display = 'block'; sr.className = 'search-results'; sr.innerHTML = ''; return; }
    nr.style.display = 'none';
    var html = '';
    results.slice(0, 30).forEach(function (m) {
      var extra = '', pop = '', cls = 'search-result';
      if (m.detail) extra = '<div class="result-detail">' + esc(m.detail) + '</div>';
      else if (m.blurb) {
        var long = m.blurb.length > BLURB_INLINE_MAX;
        extra = '<div class="result-blurb' + (long ? ' clipped' : '') + '">' + esc(m.blurb) + '</div>';
        if (long) {
          cls += ' has-pop';
          var full = m.blurb.length > BLURB_POPUP_MAX ? m.blurb.slice(0, BLURB_POPUP_MAX).replace(/\s+\S*$/, '') + '…' : m.blurb;
          pop = '<div class="result-pop" aria-hidden="true">' + esc(full) + '</div>';
        }
      }
      html += '<a class="' + cls + '" href="#/' + m.sheet + '" data-key="' + esc(m.key || '') + '"><div class="result-info"><div class="result-name">' + esc(m.name) + '</div>' + extra + '</div><span class="result-sheet"><span class="rs-icon">' + m.icon + '</span>' + esc(m.sheetTitle) + '</span>' + pop + '</a>';
    });
    if (results.length > 30) html += '<div class="search-count">Showing first 30 of ' + results.length + ' results.</div>';
    sr.innerHTML = html;
    sr.className = results.length ? 'search-results active' : 'search-results';
  }

  // =========================================================
  // SHEET RENDERING — Screen View
  // =========================================================
  function phoneLink(p) {
    var digits = p.replace(/[^0-9]/g, '');
    return digits.length >= 10 ? '<a class="e-phone" href="tel:' + digits + '">' + ICO_PH + ' ' + esc(p) + '</a>' : '<span class="e-phone">' + ICO_PH + ' ' + esc(p) + '</span>';
  }

  // Extra labeled locations / contacts for one listing, e.g. several branch
  // offices: r.locs = [{ l: label, p: phone, a: address, c: city, h: hours }]
  function renderLocs(r, print) {
    var locs = (r.locs || []).filter(function (x) { return x && (x.l || x.p || x.a); });
    if (!locs.length) return '';
    var rows = locs.map(function (x) {
      var parts = [];
      if (x.l) parts.push('<span class="' + (print ? 'loc-label' : 'l-label') + '">' + esc(x.l) + '</span>');
      if (x.p) parts.push(print ? pPhoneLink(x.p) : phoneLink(x.p));
      if (x.a) parts.push('<span class="' + (print ? 'loc-addr' : 'l-addr') + '">' + ICO_PIN + ' ' + esc(x.a) + (x.c ? ' | ' + esc(x.c) : '') + '</span>');
      if (x.h) parts.push('<span class="' + (print ? 'loc-hours' : 'l-hours') + '">' + esc(x.h) + '</span>');
      return '<li>' + parts.join(' ') + '</li>';
    }).join('');
    return '<ul class="' + (print ? 'res-locs' : 'e-locs') + '">' + rows + '</ul>';
  }

  function renderEntry(r) {
    var ct = [];
    if (r.p) ct.push(phoneLink(r.p));
    if (r.t) ct.push('<span class="e-text">' + ICO_TX + ' ' + esc(r.t) + '</span>');
    if (r.w) ct.push('<a class="e-web" href="' + (r.w.indexOf('http') === 0 ? r.w : 'https://' + r.w) + '" target="_blank">' + esc(r.w) + '</a>');
    var addr = r.a ? '<div class="e-addr">' + ICO_PIN + ' ' + esc(r.a) + (r.c ? ' | ' + esc(r.c) : '') + '</div>' : '';
    var hrs = r.h ? '<div class="e-hours">' + esc(r.h) + '</div>' : '';
    return '<div class="s-entry" data-hl="' + esc('r:' + (r.n || '')) + '"><div class="e-name">' + esc(r.n) + '</div>' + (r.s ? '<div class="e-svc">' + esc(r.s) + '</div>' : '') + hrs + addr + (ct.length ? '<div class="e-contact">' + ct.join(' ') + '</div>' : '') + renderLocs(r, false) + '</div>';
  }

  function faqFB(text) {
    if (!text) return '';
    var lines = text.split('\n'), html = '', inL = false;
    for (var i = 0; i < lines.length; i++) {
      var l = lines[i].trim();
      if (!l) { if (inL) { html += '</ul>'; inL = false; } continue; }
      if (inL) {
        if (l.slice(-1) === ':') { html += '</ul>'; inL = false; html += '<p>' + esc(l) + '</p>'; }
        else { html += '<li>' + esc(l) + '</li>'; }
      } else {
        var p = ''; for (var j = i - 1; j >= 0; j--) { if (lines[j].trim()) { p = lines[j].trim(); break; } }
        if (p.slice(-1) === ':' && l.slice(-1) !== ':') { inL = true; html += '<ul><li>' + esc(l) + '</li>'; }
        else { html += '<p>' + esc(l) + '</p>'; }
      }
    }
    if (inL) html += '</ul>';
    return html;
  }

  function rb(b) {
    var mb = b.spacing ? 'margin-bottom:' + b.spacing + 'pt' : '';
    switch (b.type) {
      case 'FAQ':
        var c = b.aHTML || faqFB(b.a);
        var tc = '';
        if (b.useTwoCol && (b.colLeft || b.colRight)) { tc = '<div class="two-col-block"><div>' + (b.colLeft || '') + '</div><div>' + (b.colRight || '') + '</div></div>'; }
        var qh = b.headerStyle === 'banner' ? '<div class="s-section-hdr">' + esc(b.q) + '</div>' : '<h3>' + esc(b.q) + '</h3>';
        return '<div class="s-faq" data-hl="' + esc('q:' + (b.q || '')) + '" style="' + mb + '">' + qh + c + tc + '</div>';
      case 'CALLOUT':
        var ct = b.textHTML || ('<p>' + esc(b.text).replace(/\n/g, '<br>') + '</p>');
        var ctc = '';
        if (b.useTwoCol && (b.colLeft || b.colRight)) { ctc = '<div class="two-col-block"><div>' + (b.colLeft || '') + '</div><div>' + (b.colRight || '') + '</div></div>'; }
        return '<div class="s-callout" data-hl="' + esc('c:' + (b.title || '')) + '" style="' + mb + '"><h3>' + esc(b.title) + '</h3>' + ct + ctc + '</div>';
      case 'QR':
        var qh2 = '';
        (b.items || []).forEach(function (it) {
          var img = it.imgData ? '<div class="qr-img"><img src="' + it.imgData + '"></div>' : '';
          qh2 += '<div class="qr-banner" style="background:' + (it.bgColor || '#1b3a5c') + '"><span class="qr-label">' + esc(it.label) + '</span>' + img + '</div>';
        });
        return '<div style="' + mb + '">' + qh2 + '</div>';
      case 'SECTION':
        var s = '<div class="s-section-hdr">' + esc(b.title) + '</div>' + (b.sub ? '<div class="s-section-sub">' + esc(b.sub) + '</div>' : '');
        (b.r || []).forEach(function (r) { s += renderEntry(r); });
        return '<div style="' + mb + '">' + s + '</div>';
      default: return '';
    }
  }

  function renderSheetContent(sh) {
    var html = '';
    sh.pages.forEach(function (pg) {
      var blocks = pg.blocks || [];
      var cols = [[]], nfBlock = false;
      blocks.forEach(function (b) {
        if (b.type === 'NOTFINDING') { nfBlock = true; return; }
        if (b.newCol && cols[cols.length - 1].length > 0) { cols.push([]); }
        cols[cols.length - 1].push(b);
      });
      if (cols.length >= 2) {
        html += '<div class="sheet-columns">' + cols.map(function (col) { return '<div>' + col.map(rb).join('') + '</div>'; }).join('') + '</div>';
      } else {
        html += cols[0].map(rb).join('');
      }
      if (nfBlock) {
        html += '<div class="not-finding-bar"><h4>Not Finding What You Need?</h4><p>Speak with any staff at CHBS, or try: <a href="http://211midyork.org">United Way</a> 211 &middot; <a href="http://nyconnects.ny.gov">NY Connects</a> <a class="nf-tel" href="tel:18003429871">1-800-342-9871</a> &middot; <a href="http://oneidacountysoc.com">Oneida County System of Care</a> <a class="nf-tel" href="tel:3157683660">315-768-3660</a></p></div>';
      }
    });
    return html;
  }

  // =========================================================
  // SHEET RENDERING — Print View
  // =========================================================
  function pPhoneLink(p) {
    var digits = p.replace(/[^0-9]/g, '');
    return digits.length >= 10 ? '<a class="ph" href="tel:' + digits + '">' + ICO_PH + ' ' + esc(p) + '</a>' : '<span class="ph">' + ICO_PH + ' ' + esc(p) + '</span>';
  }

  function pRenderEntry(r) {
    var ct = [];
    if (r.p) ct.push(pPhoneLink(r.p));
    if (r.t) ct.push('<span class="tx">' + ICO_TX + ' ' + esc(r.t) + '</span>');
    if (r.w) ct.push('<a class="ws" href="' + (r.w.indexOf('http') === 0 ? r.w : 'https://' + r.w) + '" target="_blank">' + esc(r.w) + '</a>');
    var addr = r.a ? '<div class="res-addr">' + ICO_PIN + ' ' + esc(r.a) + (r.c ? ' | ' + esc(r.c) : '') + '</div>' : '';
    var hrs = r.h ? '<div class="res-hours">' + esc(r.h) + '</div>' : '';
    return '<div class="res-entry"><div class="res-name">' + esc(r.n) + '</div>' + (r.s ? '<div class="res-svc">' + esc(r.s) + '</div>' : '') + hrs + addr + (ct.length ? '<div class="res-contact">' + ct.join(' ') + '</div>' : '') + renderLocs(r, true) + '</div>';
  }

  function prb(b) {
    var mb = b.spacing ? 'margin-bottom:' + b.spacing + 'pt' : '';
    switch (b.type) {
      case 'FAQ':
        var c = b.aHTML || faqFB(b.a);
        var tc = '';
        if (b.useTwoCol && (b.colLeft || b.colRight)) { tc = '<div class="two-col-block"><div>' + (b.colLeft || '') + '</div><div>' + (b.colRight || '') + '</div></div>'; }
        var qh = b.headerStyle === 'banner' ? '<div class="section-hdr">' + esc(b.q) + '</div>' : '<h3>' + esc(b.q) + '</h3>';
        return '<div class="faq-block" style="' + mb + '">' + qh + c + tc + '</div>';
      case 'CALLOUT':
        var ct = b.textHTML || ('<p>' + esc(b.text).replace(/\n/g, '<br>') + '</p>');
        var ctc = '';
        if (b.useTwoCol && (b.colLeft || b.colRight)) { ctc = '<div class="two-col-block"><div>' + (b.colLeft || '') + '</div><div>' + (b.colRight || '') + '</div></div>'; }
        return '<div class="chbs-callout" style="' + mb + '"><h3>' + esc(b.title) + '</h3>' + ct + ctc + '</div>';
      case 'QR':
        var qh2 = '';
        (b.items || []).forEach(function (it) {
          var img = it.imgData ? '<div class="qr-img"><img src="' + it.imgData + '"></div>' : '';
          qh2 += '<div class="qr-banner" style="background:' + (it.bgColor || '#1b3a5c') + '"><span class="qr-label">' + esc(it.label) + '</span>' + img + '</div>';
        });
        return '<div style="' + mb + '">' + qh2 + '</div>';
      case 'SECTION':
        var s = '<div class="section-hdr">' + esc(b.title) + '</div>' + (b.sub ? '<div class="section-sub">' + esc(b.sub) + '</div>' : '');
        (b.r || []).forEach(function (r) { s += pRenderEntry(r); });
        return '<div style="' + mb + '">' + s + '</div>';
      default: return '';
    }
  }

  function renderPrintPage(sh, pg) {
    var blocks = pg.blocks || [];
    var cols = [[]], nfBlock = false;
    blocks.forEach(function (b) {
      if (b.type === 'NOTFINDING') { nfBlock = true; return; }
      if (b.newCol && cols[cols.length - 1].length > 0) { cols.push([]); }
      cols[cols.length - 1].push(b);
    });
    var body = '', cls = 'page-body one-col';
    if (cols.length >= 2) {
      cls = 'page-body two-col';
      body = cols.map(function (col) { return '<div class="resource-column">' + col.map(prb).join('') + '</div>'; }).join('');
    } else {
      body = '<div class="resource-column">' + cols[0].map(prb).join('') + '</div>';
    }
    var nf = nfBlock ? '<div class="not-finding-bar"><h4>Not Finding What You Need?</h4><p>Speak with any staff at CHBS, or try: <a href="http://211midyork.org">United Way</a> 211 &middot; <a href="http://nyconnects.ny.gov">NY Connects</a> 1-800-342-9871 &middot; <a href="http://oneidacountysoc.com">Oneida County System of Care</a> 315-768-3660</p></div>' : '';
    var si = DATA.siteInfo || {};
    var offices = si.offices || [];
    var footerOffices = offices.map(function (o) { return '<div class="footer-col"><h4>' + esc(o.label) + ' Office</h4><p>' + esc(o.address).replace(/,/, '<br>') + '</p></div>'; }).join('');
    var ph = si.phone || '315-798-8868', fx = si.fax || '315-733-7105';
    var cAddr = si.crisisAddress || '1002 Oswego St., Utica 13502', cPh = si.crisisPhone || '315-520-7802', cHrs = si.crisisHours || '24/7/365';
    return '<div class="print-page"><div class="page-header"><h1>' + sh.title.toUpperCase() + '</h1></div><div class="' + cls + '">' + body + '</div>' + nf + '<div class="page-footer"><div class="footer-group">' + footerOffices + '<div class="footer-col"><p>Call: <a href="tel:' + ph.replace(/[^0-9]/g, '') + '">' + esc(ph) + '</a><br>Fax: ' + esc(fx) + '</p></div></div><div class="footer-group"><div class="footer-col"><h4>Crisis Stabilization Center</h4><p>' + esc(cAddr).replace(/,/, '<br>') + '</p></div><div class="footer-col"><p><b>' + esc(cHrs) + '</b><br>Call: <a href="tel:' + cPh.replace(/[^0-9]/g, '') + '">' + esc(cPh) + '</a></p></div></div></div></div>';
  }

  function renderPrintContent(sh) {
    return sh.pages.map(function (pg) { return renderPrintPage(sh, pg); }).join('');
  }

  // =========================================================
  // NAVIGATION
  // =========================================================
  // =========================================================
  // TEXT-ONLY VIEW — one plain column, large type, no icons or cards
  // =========================================================
  function tPhone(p) {
    var digits = p.replace(/[^0-9]/g, '');
    return digits.length >= 10 ? '<a href="tel:' + digits + '">' + esc(p) + '</a>' : esc(p);
  }
  function tEntry(r) {
    var lines = [];
    if (r.s) lines.push(esc(r.s));
    if (r.h) lines.push('Hours: ' + esc(r.h));
    if (r.a) lines.push('Address: ' + esc(r.a) + (r.c ? ', ' + esc(r.c) : ''));
    if (r.p) lines.push('Phone: ' + tPhone(r.p));
    if (r.t) lines.push('Text: ' + esc(r.t));
    if (r.w) lines.push('Website: <a href="' + (r.w.indexOf('http') === 0 ? r.w : 'https://' + r.w) + '" target="_blank" rel="noopener">' + esc(r.w) + '</a>');
    (r.locs || []).forEach(function (x) {
      if (!x || !(x.l || x.p || x.a)) return;
      var bits = [];
      if (x.p) bits.push(tPhone(x.p));
      if (x.a) bits.push(esc(x.a) + (x.c ? ', ' + esc(x.c) : ''));
      if (x.h) bits.push(esc(x.h));
      lines.push((x.l ? esc(x.l) + ': ' : '') + bits.join(' \u2014 '));
    });
    return '<li data-hl="' + esc('r:' + (r.n || '')) + '"><strong>' + esc(r.n) + '</strong>' + (lines.length ? '<br>' + lines.join('<br>') : '') + '</li>';
  }
  function renderTextContent(sh) {
    var html = '';
    sh.pages.forEach(function (pg) {
      (pg.blocks || []).forEach(function (b) {
        switch (b.type) {
          case 'FAQ':
            html += '<section data-hl="' + esc('q:' + (b.q || '')) + '"><h3>' + esc(b.q) + '</h3>' + (b.aHTML || faqFB(b.a)) + (b.useTwoCol ? (b.colLeft || '') + (b.colRight || '') : '') + '</section>';
            break;
          case 'CALLOUT':
            html += '<section data-hl="' + esc('c:' + (b.title || '')) + '"><h3>' + esc(b.title) + '</h3>' + (b.textHTML || ('<p>' + esc(b.text).replace(/\n/g, '<br>') + '</p>')) + (b.useTwoCol ? (b.colLeft || '') + (b.colRight || '') : '') + '</section>';
            break;
          case 'SECTION':
            html += '<h2>' + esc(b.title) + '</h2>' + (b.sub ? '<p class="t-sub">' + esc(b.sub) + '</p>' : '') + '<ul class="t-list">' + (b.r || []).map(tEntry).join('') + '</ul>';
            break;
          case 'QR':
            (b.items || []).forEach(function (it) { if (it.label) html += '<p><strong>' + esc(it.label) + '</strong> (QR code on the printed sheet)</p>'; });
            break;
        }
      });
    });
    return html;
  }
  function toggleTextMode() {
    TEXT_MODE = !TEXT_MODE;
    try { localStorage.setItem('chbs-text-mode', TEXT_MODE ? '1' : '0'); } catch (e) {}
    var h = location.hash.replace('#/', '');
    if (h && DATA && DATA.sheets[h]) showSheet(h);
  }

  function showSheet(k) {
    if (!DATA || !DATA.sheets[k]) return;
    if (location.hash !== '#/' + k) history.pushState(null, null, '#/' + k);
    var hp = document.getElementById('home-page'); if (hp) hp.classList.remove('active');
    var ann = document.getElementById('sidebar-ann'); if (ann) ann.style.display = 'none';
    renderSheetNav(k);
    var sh = DATA.sheets[k], sc = document.getElementById('sheet-container');
    sc.className = TEXT_MODE ? 'text-mode' : '';
    var contentHTML = renderSheetContent(sh);
    var printHTML = renderPrintContent(sh);
    var textHTML = renderTextContent(sh);
    sc.innerHTML = '<div class="screen-view"><div class="sheet-header"><a class="back-link" href="#/" aria-label="Back to Resource Hub">\u2190 Back</a><h2>' + esc(sh.title).toUpperCase() + '</h2><div class="sheet-actions"><button class="print-btn text-btn" type="button" aria-pressed="' + (TEXT_MODE ? 'true' : 'false') + '" onclick="toggleTextMode()">' + (TEXT_MODE ? 'Standard view' : 'Text only') + '</button><button class="print-btn" onclick="window.print()" aria-label="Print or save as PDF">Print / Save PDF</button></div></div><div class="sheet-body">' + contentHTML + '</div><div class="text-view">' + textHTML + '</div>' + (updateMailto(sh.title) ? '<div class="update-bar">See something out of date, or know a resource we\u2019re missing? <a href="' + esc(updateMailto(sh.title)) + '">Request an update</a></div>' : '') + '</div><div class="print-view">' + printHTML + '</div>';
    document.querySelector('.main-content').scrollTop = 0;
    document.title = 'CHBS Resource Hub \u2013 ' + sh.title;
    if (PENDING_HL && PENDING_HL.sheet === k) applyHighlight(sc.querySelector(TEXT_MODE ? '.screen-view .text-view' : '.screen-view .sheet-body'), PENDING_HL);
    PENDING_HL = null;
  }

  // =========================================================
  // SEARCH HIGHLIGHT \u2014 after clicking a result, flash the clicked
  // entry and mark the search words on the sheet (screen view only)
  // =========================================================
  function markWords(root, words) {
    words = words.filter(function (w) { return w.length >= 2; });
    if (!root || !words.length) return [];
    var re = new RegExp('(' + words.map(function (w) { return w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }).join('|') + ')', 'gi');
    var walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode: function (n) {
        var p = n.parentNode && n.parentNode.nodeName;
        if (p === 'SCRIPT' || p === 'STYLE' || p === 'MARK') return NodeFilter.FILTER_REJECT;
        re.lastIndex = 0;
        return re.test(n.nodeValue) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP;
      }
    });
    var nodes = [], n, marks = [];
    while ((n = walker.nextNode())) nodes.push(n);
    nodes.forEach(function (node) {
      var frag = document.createDocumentFragment(), text = node.nodeValue, last = 0, m;
      re.lastIndex = 0;
      while ((m = re.exec(text))) {
        if (m.index > last) frag.appendChild(document.createTextNode(text.slice(last, m.index)));
        var mk = document.createElement('mark');
        mk.className = 'search-hit';
        mk.textContent = m[0];
        frag.appendChild(mk); marks.push(mk);
        last = m.index + m[0].length;
      }
      if (last < text.length) frag.appendChild(document.createTextNode(text.slice(last)));
      node.parentNode.replaceChild(frag, node);
    });
    return marks;
  }

  function applyHighlight(body, hl) {
    if (!body) return;
    var marks = markWords(body, hl.words || []);
    var target = null;
    if (hl.key) {
      var els = body.querySelectorAll('[data-hl]');
      for (var i = 0; i < els.length; i++) { if (els[i].getAttribute('data-hl') === hl.key) { target = els[i]; break; } }
    }
    if (target) target.classList.add('hl-target');
    var scrollTo = target || marks[0];
    if (scrollTo) {
      var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      scrollTo.scrollIntoView({ block: 'center', behavior: reduce ? 'auto' : 'smooth' });
    }
    // Clean up once the CSS fade has finished
    if (target) setTimeout(function () { target.classList.remove('hl-target'); }, HL_ENTRY_MS);
    if (marks.length) setTimeout(function () {
      marks.forEach(function (mk) {
        var p = mk.parentNode; if (!p) return;
        p.replaceChild(document.createTextNode(mk.textContent), mk);
        p.normalize();
      });
    }, HL_WORDS_MS);
  }

  function currentSearchWords() {
    var si = document.getElementById('search-input');
    var q = si ? si.value.trim().toLowerCase() : '';
    return q ? q.split(/\s+/) : [];
  }

  function wireSearchClicks() {
    var sr = document.getElementById('search-results');
    if (sr) sr.addEventListener('click', function (ev) {
      var a = ev.target.closest && ev.target.closest('a.search-result');
      if (!a) return;
      PENDING_HL = { sheet: a.getAttribute('href').replace('#/', ''), key: a.getAttribute('data-key') || '', words: currentSearchWords() };
    });
    // Clicking a highlighted category card during a search marks the words too
    var grid = document.getElementById('home-grid');
    if (grid) grid.addEventListener('click', function (ev) {
      var c = ev.target.closest && ev.target.closest('.home-card.highlighted');
      if (!c) return;
      var words = currentSearchWords();
      if (words.length) PENDING_HL = { sheet: c.getAttribute('data-sheet'), key: '', words: words };
    });
  }

  function goHome() {
    if (location.hash) history.pushState(null, null, location.pathname + location.search);
    var hp = document.getElementById('home-page'); if (hp) hp.classList.add('active');
    var sc = document.getElementById('sheet-container'); if (sc) { sc.innerHTML = ''; sc.className = ''; }
    var nav = document.getElementById('sheet-nav'); if (nav) nav.style.display = 'none';
    var ann = document.getElementById('sidebar-ann'); if (ann && !ann.classList.contains('empty')) ann.style.display = '';
    var mc = document.querySelector('.main-content'); if (mc) mc.scrollTop = 0;
    document.title = 'CHBS Resource Hub';
    var si = document.getElementById('search-input');
    if (si) { si.value = ''; handleSearch(); }
  }

  function handleRoute() {
    if (!DATA) return;
    var h = location.hash.replace('#/', '');
    if (h && DATA.sheets[h]) { showSheet(h); }
    else if (h === 'announcements') { showAnnouncements(); }
    else { goHome(); }
  }

  // =========================================================
  // INIT
  // =========================================================
  window.addEventListener('popstate', handleRoute);

  // Expose search handler globally for the oninput attribute
  window.handleSearch = handleSearch;
  window.toggleTextMode = toggleTextMode;

  // Load data on DOM ready
  function init() { wireSearchClicks(); loadData(); }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

})();
