/* Parser del formato testo delle schede.
   # Programma   ## Settimana   ### Giorno
   chiavi: recupero / serie / note / riscaldamento / stretching
   Esercizio: NxR [+carico] [| nota] [| rec 120]
   SUPERSET [Nx] [| rec X]   EMOM N [alternato] [| rec X]   - voce di gruppo */
(function (root) {
  const KEYS = ['recupero', 'serie', 'note', 'riscaldamento', 'stretching'];
  const YES = /^(s[iì]|yes|true|1)$/i;

  function slug(s) {
    return s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
      .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'programma';
  }

  // Divide "testo | nota | rec 120" -> {main, notes[], rest}
  function splitPipes(str) {
    const parts = str.split('|').map(s => s.trim()).filter(Boolean);
    const main = parts.shift() || '';
    const notes = [];
    let rest = null;
    for (const p of parts) {
      const m = p.match(/^rec(?:upero)?\s*:?\s*(\d+)\s*(?:s|sec|")?$/i);
      if (m) rest = parseInt(m[1], 10); else notes.push(p);
    }
    return { main, notes, rest };
  }

  // "4x15 +20kg" | "4x12s" | "max" | "20s" | "5"
  function parseValue(v) {
    const s = v.trim().replace(/[”″]/g, '"');
    const m = s.match(/^(?:(\d+)\s*[x×]\s*)?(max|\d+(?:\s*-\s*\d+)?)\s*(s|sec|secondi|"|reps?)?\b\s*(.*)$/i);
    if (!m) return { sets: null, target: { kind: 'text', value: s }, load: '' };
    const sets = m[1] ? parseInt(m[1], 10) : null;
    const raw = m[2].replace(/\s+/g, '');
    const unit = (m[3] || '').toLowerCase();
    let target;
    if (/^max$/i.test(raw)) target = { kind: 'max', value: 'max' };
    else if (unit && unit !== 'rep' && unit !== 'reps') target = { kind: 'time', value: raw };
    else target = { kind: 'reps', value: raw };
    return { sets, target, load: (m[4] || '').trim() };
  }

  function parseExercise(text) {
    const { main, notes, rest } = splitPipes(text);
    const idx = main.lastIndexOf(':');
    if (idx < 1) return null;
    const name = main.slice(0, idx).trim();
    const val = parseValue(main.slice(idx + 1));
    return { name, sets: val.sets, target: val.target, load: val.load, notes, rest,
             warn: val.target.kind === 'text' };
  }

  function parse(text) {
    const programs = [];
    const errors = [];
    const warnings = [];
    let prog = null, week = null, day = null, group = null;
    const lines = text.replace(/\r\n?/g, '\n').split('\n');

    const err = (n, msg) => errors.push({ line: n, msg });
    const scope = () => day || week || prog;
    const inherited = (key, fallback) => {
      for (const s of [day, week, prog]) if (s && s[key] != null) return s[key];
      return fallback;
    };
    const closeGroup = () => { group = null; };

    lines.forEach((rawLine, i) => {
      const n = i + 1;
      const line = rawLine.trim();
      if (!line || line.startsWith('//')) { closeGroup(); return; }

      let m;
      if ((m = line.match(/^###\s+(.+)$/))) {
        closeGroup();
        if (!week) { err(n, 'Giorno senza settimana: aggiungi prima una riga "## Settimana"'); return; }
        day = { name: m[1].trim(), notes: [], blocks: [] };
        week.days.push(day);
        return;
      }
      if ((m = line.match(/^##\s+(.+)$/))) {
        closeGroup();
        if (!prog) { err(n, 'Settimana senza programma: aggiungi prima una riga "# Programma"'); return; }
        week = { name: m[1].trim(), notes: [], days: [] };
        day = null;
        prog.weeks.push(week);
        return;
      }
      if ((m = line.match(/^#\s+(.+)$/))) {
        closeGroup();
        prog = { id: slug(m[1]), name: m[1].trim(), notes: [], weeks: [] };
        week = null; day = null;
        programs.push(prog);
        return;
      }

      // chiavi
      if ((m = line.match(/^([a-zà-ù]+)\s*:\s*(.*)$/i)) && KEYS.includes(m[1].toLowerCase()) && !group) {
        const key = m[1].toLowerCase(), val = m[2].trim();
        const s = scope();
        if (!s) { err(n, 'Riga prima del titolo del programma ("# Nome")'); return; }
        if (key === 'note') s.notes.push(val);
        else if (key === 'recupero' || key === 'serie') {
          const v = parseInt(val, 10);
          if (isNaN(v)) err(n, `Valore non valido per "${key}": ${val}`); else s[key === 'recupero' ? 'rest' : 'sets'] = v;
        } else if (key === 'riscaldamento') s.warmup = YES.test(val);
        else if (key === 'stretching') s.stretching = YES.test(val);
        return;
      }

      if (!day) { err(n, 'Esercizio fuori da un giorno: aggiungi prima "### Giorno"'); return; }

      // gruppi
      if ((m = line.match(/^superset\b(.*)$/i))) {
        const { main, notes, rest } = splitPipes(m[1]);
        const sm = main.match(/(\d+)\s*[x×]?/i);
        group = { type: 'superset', sets: sm ? parseInt(sm[1], 10) : inherited('sets', 1),
                  rest: rest ?? inherited('rest', 90), notes, items: [], line: n };
        day.blocks.push(group);
        return;
      }
      if ((m = line.match(/^emom\b(.*)$/i))) {
        const { main, notes, rest } = splitPipes(m[1]);
        const mm = main.match(/(\d+)/);
        if (!mm) { err(n, 'EMOM senza durata: scrivi ad esempio "EMOM 12" o "EMOM 12 alternato"'); return; }
        group = { type: 'emom', minutes: parseInt(mm[1], 10), mode: /altern/i.test(main) ? 'alt' : 'combo',
                  rest: rest ?? inherited('rest', 90), notes, items: [], line: n };
        day.blocks.push(group);
        return;
      }
      if (line.startsWith('- ')) {
        if (!group) { err(n, 'Voce "- ..." senza SUPERSET o EMOM sopra'); return; }
        const ex = parseExercise(line.slice(2));
        if (!ex) { err(n, 'Voce non leggibile: usa "- Nome: valore"'); return; }
        if (ex.warn) warnings.push({ line: n, msg: `Valore non riconosciuto, mostrato così com'è: "${ex.target.value}"` });
        group.items.push(ex);
        return;
      }

      // esercizio singolo
      closeGroup();
      const ex = parseExercise(line);
      if (!ex) { err(n, 'Riga non riconosciuta: usa "Nome: 4x10"'); return; }
      if (ex.warn) warnings.push({ line: n, msg: `Valore non riconosciuto, mostrato così com'è: "${ex.target.value}"` });
      const sets = ex.sets ?? (ex.target.kind === 'max' ? 1 : inherited('sets', 1));
      day.blocks.push({ type: 'single', sets, rest: ex.rest ?? inherited('rest', 90), items: [ex] });
    });

    // controlli finali
    for (const p of programs) {
      if (!p.weeks.length) errors.push({ line: 0, msg: `"${p.name}" non ha settimane` });
      for (const w of p.weeks) for (const d of w.days) {
        for (const b of d.blocks) if (b.type !== 'single' && !b.items.length)
          errors.push({ line: b.line, msg: `${b.type.toUpperCase()} senza esercizi` });
        if (p.warmup) d.blocks.unshift({ type: 'note', title: 'Riscaldamento' });
        if (p.stretching) d.blocks.push({ type: 'note', title: 'Stretching' });
      }
    }
    if (!programs.length && !errors.length) errors.push({ line: 0, msg: 'Nessun programma trovato (manca "# Nome")' });
    return { programs, errors, warnings };
  }

  const api = { parse, parseValue };
  if (typeof module !== 'undefined') module.exports = api; else root.SchedaParser = api;
})(this);
