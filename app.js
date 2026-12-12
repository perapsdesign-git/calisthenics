/* Calisthenics — PWA personale */
(() => {
  const $app = document.getElementById('app');
  const $file = document.getElementById('file');
  const LS = {
    get(k, d) { try { const v = localStorage.getItem('cp.' + k); return v ? JSON.parse(v) : d; } catch { return d; } },
    set(k, v) { try { localStorage.setItem('cp.' + k, JSON.stringify(v)); } catch {} }
  };

  // ---------- dati ----------
  // sources: { id: { text, name } } — si salva il testo e si ri-analizza all'avvio
  let sources = LS.get('sources', {});
  let removed = LS.get('removed', []);
  let programs = {};
  let nav = LS.get('nav', {});          // { view, pid, w, d }
  let done = LS.get('done', {});        // { "pid|w|d": { blockIndex: n } }
  let editMode = false;

  function rebuild() {
    programs = {};
    for (const id of Object.keys(sources)) {
      const r = SchedaParser.parse(sources[id].text);
      const p = r.programs.find(p => p.id === id) || r.programs[0];
      if (p) programs[id] = p;
    }
  }

  async function loadBundled() {
    try {
      const list = await (await fetch('programmi/index.json', { cache: 'no-cache' })).json();
      let changed = false;
      for (const f of list) {
        const text = await (await fetch('programmi/' + f, { cache: 'no-cache' })).text();
        const r = SchedaParser.parse(text);
        for (const p of r.programs) {
          if (removed.includes(p.id) || sources[p.id]) continue;
          sources[p.id] = { text: sliceProgram(text, p.name), name: p.name, bundled: true };
          changed = true;
        }
      }
      if (changed) { LS.set('sources', sources); rebuild(); render(); }
    } catch (e) { /* offline al primo avvio: nessun programma incluso */ }
  }

  // Estrae dal testo la sola sezione "# Nome" (file con più programmi)
  function sliceProgram(text, name) {
    const lines = text.replace(/\r\n?/g, '\n').split('\n');
    const out = []; let on = false;
    for (const l of lines) {
      const m = l.trim().match(/^#\s+(.+)$/);
      if (m) on = m[1].trim() === name;
      if (on) out.push(l);
    }
    return out.join('\n');
  }

  function importText(text) {
    const r = SchedaParser.parse(text);
    if (r.errors.length) {
      const e = r.errors.slice(0, 3).map(e => (e.line ? `riga ${e.line}: ` : '') + e.msg).join('<br>');
      toast(`<b>Scheda non importata.</b><br>${e}`, 9000);
      return;
    }
    const names = [];
    for (const p of r.programs) {
      sources[p.id] = { text: sliceProgram(text, p.name), name: p.name };
      removed = removed.filter(x => x !== p.id);
      names.push(p.name);
    }
    LS.set('sources', sources); LS.set('removed', removed);
    rebuild();
    const w = r.warnings.length ? `<br>${r.warnings.length} valori letti come testo (es. riga ${r.warnings[0].line}).` : '';
    toast(`<b>Importato:</b> ${esc(names.join(', '))}${w}`, 4000, true);
    if (r.programs.length === 1) go({ view: 'program', pid: r.programs[0].id, w: 0 });
    else render();
  }

  $file.addEventListener('change', async () => {
    const f = $file.files[0]; $file.value = '';
    if (f) importText(await f.text());
  });

  // ---------- utilità ----------
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const icon = {
    back: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"/></svg>',
    chev: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M9 6l6 6-6 6"/></svg>',
    tick: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12l5 5 9-10"/></svg>',
    play: '<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><path d="M7 4l14 8-14 8z"/></svg>'
  };
  const fmtTarget = t => t.kind === 'time' ? `${t.value}"` : t.kind === 'max' ? 'max' : t.value;
  const fmtClock = s => { s = Math.max(0, Math.ceil(s)); const m = Math.floor(s / 60); return m ? `${m}:${String(s % 60).padStart(2, '0')}` : String(s); };
  const dayKey = () => `${nav.pid}|${nav.w}|${nav.d}`;
  const getDone = (key, i) => (done[key] || {})[i] || 0;
  function setDone(key, i, n) { done[key] = done[key] || {}; done[key][i] = n; LS.set('done', done); }
  function dayProgress(pid, w, d) {
    const day = programs[pid]?.weeks[w]?.days[d]; if (!day) return [0, 0];
    const key = `${pid}|${w}|${d}`; let a = 0, b = 0;
    day.blocks.forEach((bl, i) => { const tot = bl.type === 'single' || bl.type === 'superset' ? bl.sets : 1; b += tot; a += Math.min(getDone(key, i), tot); });
    return [a, b];
  }

  let toastTimer;
  function toast(html, ms = 3000, ok = false) {
    document.querySelector('.toast')?.remove();
    const el = document.createElement('div'); el.className = 'toast' + (ok ? ' ok' : ''); el.innerHTML = html;
    el.onclick = () => el.remove();
    document.body.appendChild(el); clearTimeout(toastTimer); toastTimer = setTimeout(() => el.remove(), ms);
  }

  // ---------- audio ----------
  let ctx;
  function unlockAudio() {
    try {
      ctx = ctx || new (window.AudioContext || window.webkitAudioContext)();
      if (ctx.state === 'suspended') ctx.resume();
    } catch {}
  }
  document.addEventListener('touchstart', unlockAudio, { passive: true });
  document.addEventListener('click', unlockAudio);
  function beep(freq = 880, dur = 0.12, vol = 0.5) {
    if (!ctx) return;
    const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime;
    o.type = 'square'; o.frequency.value = freq;
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + dur + 0.02);
  }
  const tick = () => beep(880, 0.1);
  const gong = () => { beep(1320, 0.35, 0.6); };

  // ---------- schermo acceso ----------
  let wake = null;
  async function keepAwake(on) {
    try {
      if (on && !wake && 'wakeLock' in navigator) { wake = await navigator.wakeLock.request('screen'); wake.addEventListener('release', () => wake = null); }
      if (!on && wake) { await wake.release(); wake = null; }
    } catch {}
  }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && (nav.view === 'day' || timer)) keepAwake(true); });

  // ---------- navigazione ----------
  function go(n) { nav = { ...nav, ...n }; LS.set('nav', nav); render(); window.scrollTo(0, 0); }

  function render() {
    const p = programs[nav.pid];
    if (nav.view === 'program' && p) renderProgram(p);
    else if (nav.view === 'day' && p?.weeks[nav.w]?.days[nav.d]) renderDay(p);
    else { nav.view = 'home'; renderHome(); }
    keepAwake(nav.view === 'day');
  }

  function header(crumb, onBack) {
    return `<div class="top">${onBack ? `<button class="back" data-act="back" aria-label="Indietro">${icon.back}</button>` : ''}<div class="crumb grow">${esc(crumb)}</div></div>`;
  }

  // ---------- Home ----------
  function renderHome() {
    const list = Object.values(programs);
    let html = `<div class="top"><div class="crumb grow">Allenamento</div>
      <button class="del" style="color:var(--muted)" data-act="edit">${editMode ? 'Fine' : 'Modifica'}</button></div>
      <h1>Programmi</h1>`;
    if (!list.length) html += `<div class="empty">Nessun programma. Importa un file .txt con la tua scheda.</div>`;
    for (const p of list) {
      const days = p.weeks[0]?.days.length || 0;
      html += `<div class="card ${editMode ? '' : 'tap'}" ${editMode ? '' : `data-act="open-prog" data-pid="${p.id}"`}>
        <div class="row"><div class="grow"><div class="title">${esc(p.name)}</div>
        <div class="sub">${p.weeks.length} ${p.weeks.length === 1 ? 'settimana' : 'settimane'} · ${days} ${days === 1 ? 'giorno' : 'giorni'}</div></div>
        ${editMode ? `<button class="del" data-act="delete" data-pid="${p.id}">Elimina</button>` : `<span class="chev">${icon.chev}</span>`}</div></div>`;
    }
    html += `<button class="btn" data-act="import">Importa scheda</button>
      <p class="note" style="text-align:center;margin-top:10px">File .txt da Drive, iCloud o File. Un programma con lo stesso nome viene sostituito.</p>`;
    $app.innerHTML = html;
  }

  // ---------- Programma ----------
  function renderProgram(p) {
    const w = Math.min(nav.w || 0, p.weeks.length - 1);
    const week = p.weeks[w];
    let html = header('Programmi', true) + `<h1>${esc(p.name)}</h1>`;
    if (p.weeks.length > 1) {
      html += `<div class="tabs">${p.weeks.map((wk, i) => `<button class="tab ${i === w ? 'on' : ''}" data-act="week" data-w="${i}">${esc(wk.name)}</button>`).join('')}</div>`;
    }
    for (const n of [...p.notes, ...week.notes]) html += `<p class="note">${esc(n)}</p>`;
    week.days.forEach((day, d) => {
      const [a, b] = dayProgress(p.id, w, d);
      const exs = day.blocks.filter(b => b.type !== 'note');
      const summary = exs.slice(0, 3).map(b => b.type === 'emom' ? `EMOM ${b.minutes}'` : b.items.map(i => i.name).join(' + ')).join(' · ');
      html += `<div class="card tap ${a && a === b ? 'done' : ''}" data-act="open-day" data-pid="${p.id}" data-w="${w}" data-d="${d}">
        <div class="row"><div class="grow"><div class="title">${esc(day.name)}</div>
        <div class="sub" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(summary)}</div></div>
        ${a ? `<span class="pill ${a === b ? 'acc' : ''} num">${a}/${b}</span>` : ''}<span class="chev">${icon.chev}</span></div></div>`;
    });
    $app.innerHTML = html;
  }

  // ---------- Giorno ----------
  function exLine(ex, prefix = '') {
    const notes = ex.notes.length ? `<div class="exnote">${esc(ex.notes.join(' · '))}</div>` : '';
    return `<div class="ex-name">${esc(ex.name)}</div>
      <div class="ex-meta"><span class="big num">${esc(prefix + fmtTarget(ex.target))}</span>${ex.load ? `<span class="load">${esc(ex.load)}</span>` : ''}</div>${notes}`;
  }

  function renderDay(p) {
    const week = p.weeks[nav.w], day = week.days[nav.d], key = dayKey();
    let html = header(`${p.name} · ${week.name}`, true) + `<h1>${esc(day.name)}</h1>`;
    for (const n of day.notes) html += `<p class="note">${esc(n)}</p>`;

    day.blocks.forEach((b, i) => {
      const n = getDone(key, i);
      if (b.type === 'note') {
        html += `<div class="card tap ${n ? 'done' : ''}" data-act="toggle-note" data-i="${i}"><div class="row">
          <span class="check ${n ? 'on' : ''}">${n ? icon.tick : ''}</span><div class="title grow">${esc(b.title)}</div></div></div>`;
        return;
      }
      if (b.type === 'emom') {
        const labels = b.mode === 'alt'
          ? (b.items.length === 2 ? ['Dispari', 'Pari'] : b.items.map((_, k) => `Min ${k + 1}`))
          : b.items.map(() => 'Ogni');
        html += `<div class="card ${n ? 'done' : ''}"><div class="blk-head"><span class="pill ${n ? 'acc' : ''}">EMOM ${b.minutes}' · ${b.mode === 'alt' ? 'alternato' : 'ogni minuto'}</span>
          <span class="sub num">rec ${b.rest}"</span></div>
          ${b.items.map((ex, k) => `<div class="ex row"><span class="minute">${labels[k]}</span><div class="grow">${exLine(ex)}</div></div>`).join('')}
          ${b.notes.length ? `<p class="note" style="margin-top:10px">${esc(b.notes.join(' · '))}</p>` : ''}
          <button class="btn ${n ? 'ghost' : ''}" data-act="emom" data-i="${i}">${icon.play} ${n ? 'Rifai EMOM' : 'Avvia EMOM'}</button></div>`;
        return;
      }
      // single / superset
      const isSS = b.type === 'superset';
      const ex0 = b.items[0];
      const hold = !isSS && ex0.target.kind === 'time';
      html += `<div class="card ${n >= b.sets ? 'done' : ''}">
        ${isSS ? `<div class="blk-head"><span class="pill">Superset · ${b.sets} giri</span><span class="sub num">rec ${b.rest}"</span></div>` : ''}
        ${b.items.map(ex => `<div class="ex">${exLine(ex, isSS || ex.target.kind === 'max' ? '' : `${b.sets} × `)}</div>`).join('')}
        <div class="sets">${Array.from({ length: b.sets }, (_, s) => `<button class="set num ${s < n ? 'on' : ''}" data-act="set" data-i="${i}" data-s="${s}">${s < n ? icon.tick : s + 1}</button>`).join('')}
        ${hold && n < b.sets ? `<button class="holdbtn" data-act="hold" data-i="${i}">${icon.play} ${esc(ex0.target.value)}"</button>` : ''}</div>
        ${!isSS ? `<div class="sub num" style="margin-top:10px">rec ${b.rest}"</div>` : ''}</div>`;
    });
    html += `<button class="link" data-act="reset-day">Azzera la giornata</button>`;
    $app.innerHTML = html;
  }

  // ---------- trova prossimo esercizio (per la schermata di recupero) ----------
  function nextUp(day, key) {
    for (let i = 0; i < day.blocks.length; i++) {
      const b = day.blocks[i]; if (b.type === 'note') continue;
      const tot = b.type === 'emom' ? 1 : b.sets, n = getDone(key, i);
      if (n < tot) {
        if (b.type === 'emom') return `EMOM ${b.minutes}' · ${b.items.map(x => x.name).join(' / ')}`;
        const names = b.items.map(x => `${x.name} · ${fmtTarget(x.target)}${x.load ? ' ' + x.load : ''}`).join(' + ');
        return `${names} · ${b.type === 'superset' ? 'giro' : 'serie'} ${n + 1}/${tot}`;
      }
    }
    return 'Fine allenamento';
  }

  // ---------- azioni ----------
  $app.addEventListener('click', e => {
    const el = e.target.closest('[data-act]'); if (!el) return;
    const act = el.dataset.act, i = +el.dataset.i;
    const p = programs[nav.pid];
    switch (act) {
      case 'back': go({ view: nav.view === 'day' ? 'program' : 'home' }); break;
      case 'import': $file.click(); break;
      case 'edit': editMode = !editMode; render(); break;
      case 'delete': {
        const id = el.dataset.pid;
        if (!confirmDelete(id)) return;
        delete sources[id]; if (!removed.includes(id)) removed.push(id);
        LS.set('sources', sources); LS.set('removed', removed); rebuild(); render(); break;
      }
      case 'open-prog': go({ view: 'program', pid: el.dataset.pid, w: LS.get('week.' + el.dataset.pid, 0) }); break;
      case 'week': nav.w = +el.dataset.w; LS.set('nav', nav); LS.set('week.' + nav.pid, nav.w); render(); break;
      case 'open-day': LS.set('week.' + el.dataset.pid, +el.dataset.w); go({ view: 'day', pid: el.dataset.pid, w: +el.dataset.w, d: +el.dataset.d }); break;
      case 'toggle-note': setDone(dayKey(), i, getDone(dayKey(), i) ? 0 : 1); render(); break;
      case 'reset-day': delete done[dayKey()]; LS.set('done', done); render(); break;
      case 'set': {
        const s = +el.dataset.s, key = dayKey(), n = getDone(key, i);
        const b = p.weeks[nav.w].days[nav.d].blocks[i];
        if (s < n) { setDone(key, i, s); render(); break; }      // togli spunta
        setDone(key, i, s + 1); render();
        const day = p.weeks[nav.w].days[nav.d];
        if (nextUp(day, key) !== 'Fine allenamento') startRest(b.rest, day, key);
        else toast('<b>Allenamento completato.</b>', 3000, true);
        break;
      }
      case 'hold': {
        const day = p.weeks[nav.w].days[nav.d], b = day.blocks[i];
        startHold(parseInt(b.items[0].target.value, 10), b.items[0].name, () => {
          const key = dayKey(); setDone(key, i, Math.min(getDone(key, i) + 1, b.sets)); render();
          if (nextUp(day, key) !== 'Fine allenamento') startRest(b.rest, day, key);
        });
        break;
      }
      case 'emom': startEmom(p.weeks[nav.w].days[nav.d].blocks[i], i); break;
    }
  });

  // confirm() nativo blocca i timer ma qui non ce ne sono attivi
  function confirmDelete(id) { return window.confirm(`Eliminare "${programs[id]?.name}"?`); }

  // ---------- motore timer ----------
  // fasi: [{label, secs, onTick(rem), render(rem)}] — basato su timestamp, regge il background
  let timer = null;

  function runTimer(cfg) {
    closeTimer(true);
    timer = { ...cfg, idx: 0, endAt: Date.now() + cfg.phases[0].secs * 1000, paused: false, lastSec: null };
    const ov = document.createElement('div'); ov.className = 'ov'; ov.id = 'ov';
    document.body.appendChild(ov); timer.el = ov;
    ov.addEventListener('click', onOvClick);
    keepAwake(true);
    loop();
  }

  function loop() {
    if (!timer) return;
    const ph = timer.phases[timer.idx];
    const rem = timer.paused ? timer.remPaused : (timer.endAt - Date.now()) / 1000;
    const sec = Math.ceil(rem);
    if (!timer.paused && sec !== timer.lastSec) {
      timer.lastSec = sec;
      ph.onSec?.(sec);
    }
    if (rem <= 0 && !timer.paused) {
      ph.onEnd?.();
      timer.idx++;
      if (timer.idx >= timer.phases.length) { const fin = timer.onDone; closeTimer(); fin?.(); return; }
      timer.endAt += timer.phases[timer.idx].secs * 1000; timer.lastSec = null;
      return loop();
    }
    // la struttura si ridisegna solo a cambio fase o pausa: i pulsanti restano gli stessi nodi e il tocco non si perde
    const key = timer.idx + '|' + timer.paused;
    if (timer.key !== key) { timer.key = key; timer.el.innerHTML = timer.view(ph, timer); }
    const r = Math.max(0, rem), d = timer.dyn(ph, r, timer);
    const clock = timer.el.querySelector('[data-k=clock]');
    if (clock) { if (clock.textContent !== d.clock) clock.textContent = d.clock; clock.classList.toggle('hot', d.hot); }
    const bar = timer.el.querySelector('[data-k=bar]');
    if (bar && d.bar != null) bar.style.width = Math.min(100, Math.max(0, d.bar * 100)) + '%';
    timer.raf = requestAnimationFrame(() => setTimeout(loop, 100));
  }

  function closeTimer(silent) {
    if (!timer) return;
    cancelAnimationFrame(timer.raf); timer.el?.remove(); timer = null;
    if (nav.view !== 'day') keepAwake(false);
    if (!silent) render();
  }

  function onOvClick(e) {
    const el = e.target.closest('[data-t]'); if (!el || !timer) return;
    const a = el.dataset.t;
    if (a === 'stop') { const c = timer.onCancel; closeTimer(); c?.(); }
    else if (a === 'skip') { timer.endAt = Date.now(); timer.paused = false; }
    else if (a === 'plus') { timer.endAt += 15000; if (timer.paused) timer.remPaused += 15; }
    else if (a === 'minus') { timer.endAt -= 15000; if (timer.paused) timer.remPaused = Math.max(0, timer.remPaused - 15); }
    else if (a === 'pause') {
      if (timer.paused) { timer.endAt = Date.now() + timer.remPaused * 1000; timer.paused = false; }
      else { timer.remPaused = (timer.endAt - Date.now()) / 1000; timer.paused = true; }
    }
  }

  const countdownBeeps = sec => { if (sec <= 3 && sec >= 1) tick(); };

  function startRest(secs, day, key) {
    runTimer({
      phases: [{ secs, onSec: countdownBeeps, onEnd: gong }],
      dyn: (ph, rem) => ({ clock: fmtClock(rem), hot: rem <= 3.05, bar: 1 - rem / ph.secs }),
      view: () => `
        <div class="ov-label">Recupero</div>
        <div class="ov-mid"><div class="clock num" data-k="clock"></div>
          <div class="bar"><i data-k="bar"></i></div>
          <div class="next">Prossimo<br><b style="color:var(--text);font-size:19px">${esc(nextUp(day, key))}</b></div></div>
        <div class="ov-btns"><button class="btn ghost" data-t="minus">−15"</button><button class="btn ghost" data-t="plus">+15"</button></div>
        <div class="ov-btns" style="margin-top:10px"><button class="btn" data-t="skip">Salta</button></div>`
    });
  }

  function startHold(secs, name, onDone) {
    runTimer({
      phases: [
        { secs: 3, label: 'Pronti', onSec: s => s >= 1 && tick(), onEnd: gong },
        { secs, label: name, onSec: countdownBeeps, onEnd: gong }
      ],
      onDone,
      dyn: (ph, rem, t) => ({ clock: fmtClock(rem), hot: t.idx === 0 || rem <= 3.05 }),
      view: (ph, t) => `
        <div class="ov-label">${t.idx === 0 ? 'Pronti' : 'Tenuta'}</div>
        <div class="ov-mid"><div class="clock num" data-k="clock"></div>
          <div class="cur-name">${esc(name)}</div></div>
        <div class="ov-btns"><button class="btn ghost" data-t="stop">Annulla</button><button class="btn" data-t="skip">Fatto</button></div>`
    });
  }

  function startEmom(b, i) {
    const key = dayKey();
    const p = programs[nav.pid], day = p.weeks[nav.w].days[nav.d];
    const exAt = m => b.mode === 'alt' ? [b.items[m % b.items.length]] : b.items;   // m da 0
    const phases = [{ secs: 5, kind: 'prep', onSec: s => s >= 1 && s <= 3 && tick(), onEnd: gong }];
    for (let m = 0; m < b.minutes; m++) phases.push({ secs: 60, kind: 'min', m, onSec: s => s <= 3 && s >= 1 && tick(), onEnd: gong });
    const fmtEx = arr => arr.map(x => `${esc(x.name)}`).join('<br>');
    const fmtT = arr => arr.map(x => `${esc(fmtTarget(x.target))}${x.load ? ` <span style="font-size:24px">${esc(x.load)}</span>` : ''}`).join(' + ');
    runTimer({
      phases,
      onDone: () => { setDone(key, i, 1); render(); if (nextUp(day, key) !== 'Fine allenamento') startRest(b.rest, day, key); else toast('<b>Allenamento completato.</b>', 3000, true); },
      dyn: (ph, rem) => ph.kind === 'prep'
        ? { clock: fmtClock(rem), hot: true, bar: null }
        : { clock: String(Math.ceil(rem)), hot: rem <= 3.05, bar: (ph.m + (1 - rem / 60)) / b.minutes },
      view: (ph, t) => {
        if (ph.kind === 'prep') return `
          <div class="ov-label">EMOM ${b.minutes}' · si parte</div>
          <div class="ov-mid"><div class="clock num" data-k="clock"></div>
            <div class="cur-name">${fmtEx(exAt(0))}</div><div class="cur-target num">${fmtT(exAt(0))}</div></div>
          <div class="ov-btns"><button class="btn ghost" data-t="stop">Esci</button></div>`;
        const cur = exAt(ph.m), nxt = ph.m + 1 < b.minutes ? exAt(ph.m + 1) : null;
        const extra = cur.map(x => x.notes.join(' · ')).filter(Boolean).join(' · ');
        return `
          <div class="ov-label num">Minuto ${ph.m + 1} / ${b.minutes}${t.paused ? ' · pausa' : ''}</div>
          <div class="bar"><i data-k="bar"></i></div>
          <div class="ov-mid"><div class="clock num" data-k="clock"></div>
            <div class="cur-name">${fmtEx(cur)}</div><div class="cur-target num">${fmtT(cur)}</div>
            ${extra ? `<div class="sub">${esc(extra)}</div>` : ''}
            <div class="next">${nxt ? `Poi: ${nxt.map(x => esc(x.name) + ' ' + esc(fmtTarget(x.target))).join(' + ')}` : 'Ultimo minuto'}</div></div>
          <div class="ov-btns"><button class="btn ghost" data-t="stop">Esci</button><button class="btn ghost" data-t="pause">${t.paused ? 'Riprendi' : 'Pausa'}</button></div>`;
      }
    });
  }

  // ---------- avvio ----------
  rebuild();
  render();
  loadBundled();
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js');
})();
