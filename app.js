// studythingy: static study site. Content lives in content/, see CLAUDE.md.
const app = document.getElementById('app');
const crumbs = document.getElementById('crumbs');
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');

const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const shuffle = a => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const store = {
  get(k, fallback) { try { return JSON.parse(localStorage.getItem(k)) ?? fallback; } catch { return fallback; } },
  set(k, v) { localStorage.setItem(k, JSON.stringify(v)); },
};

// Fetch once per page load. Missing optional files (notes) resolve to null.
const cache = {};
function load(url, kind, optional = false) {
  return cache[url] ??= fetch(url, { cache: 'no-cache' }).then(r => {
    if (r.ok) return r[kind]();
    if (optional && r.status === 404) return null;
    throw new Error(`Couldn't load ${url} (${r.status}).`);
  });
}

// One global key listener; each view sets its own handler.
let onKey = null;
document.addEventListener('keydown', e => {
  if (!onKey || e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.target.closest('input, textarea, select')) return;
  // Let focused buttons/links handle space and enter natively.
  if ((e.key === ' ' || e.key === 'Enter') && e.target.closest('button, a')) return;
  onKey(e);
});

function setCrumbs(...parts) {
  crumbs.innerHTML = parts.map(([label, href]) => `<span>${href ? `<a href="${href}">${esc(label)}</a>` : esc(label)}</span>`).join(' ');
  document.title = parts.length ? `${parts.at(-1)[0]} – studythingy` : 'studythingy';
}

async function route() {
  onKey = null;
  const [sub, set, mode] = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean).map(decodeURIComponent);
  try {
    const manifest = await load('content/index.json', 'json');
    if (!sub) return home(manifest);
    const subject = manifest.find(s => s.id === sub);
    const meta = subject?.sets.find(s => s.id === set);
    if (!subject || (set && !meta)) return notFound();
    if (!set) return await subjectPage(subject);
    await setPage(subject, meta, mode);
  } catch (err) {
    setCrumbs();
    app.innerHTML = `<h1>Something didn't load</h1><p class="error">${esc(err.message)}${location.protocol === 'file:'
      ? ' Open this site through a web server, e.g. <code>python3 -m http.server</code>, not as a file.' : ''}</p>`;
  }
}
addEventListener('hashchange', () => { route(); scrollTo(0, 0); });
route();

function notFound() {
  setCrumbs();
  app.innerHTML = `<h1>That page doesn't exist</h1><p><a href="#/">Back to all subjects</a></p>`;
}

function home(manifest) {
  setCrumbs();
  if (!manifest.length) {
    app.innerHTML = `<h1>No subjects yet</h1><p class="paper empty">Add a set to <code>content/</code> and list it in <code>content/index.json</code>.</p>`;
    return;
  }
  app.innerHTML = `<h1>Pick a subject</h1><div class="box">${manifest.map((s, i) => `
    <a class="divider" href="#/${s.id}" style="--tab: var(--tab${i % 5}); --tab-x: ${(i % 4) * 22}%">
      <span class="tab">${esc(s.name)}</span>
      <p>${s.sets.map(t => esc(t.title)).join(', ')}</p>
    </a>`).join('')}</div>`;
}

function meter(n, total, label) {
  return `<div class="meter-row"><div class="meter" aria-hidden="true"><i style="width:${total ? n / total * 100 : 0}%"></i></div><span>${n} of ${total} ${label}</span></div>`;
}

async function subjectPage(subject) {
  setCrumbs([subject.name]);
  const sets = await Promise.all(subject.sets.map(s => load(`content/${subject.id}/${s.id}.json`, 'json')));
  app.innerHTML = `<h1>${esc(subject.name)}</h1><div class="sets">${subject.sets.map((s, i) => {
    const data = sets[i];
    const known = new Set(store.get(`known:${subject.id}/${s.id}`, []));
    const n = data.cards.filter(c => known.has(c.q)).length;
    const bits = [plural(data.cards.length, 'card'), data.quiz?.length && plural(data.quiz.length, 'quiz question')].filter(Boolean);
    return `<a class="set paper ruled" href="#/${subject.id}/${s.id}">
      <h2>${esc(s.title)}</h2><p>${bits.join(', ')}</p>${meter(n, data.cards.length, 'known')}</a>`;
  }).join('')}</div>`;
}

async function setPage(subject, meta, mode) {
  const base = `content/${subject.id}/${meta.id}`;
  const [data, notes] = await Promise.all([load(`${base}.json`, 'json'), load(`${base}.md`, 'text', true)]);
  const modes = [['cards', 'Cards'], data.quiz?.length && ['quiz', 'Quiz'], notes && ['notes', 'Notes']].filter(Boolean);
  if (!modes.some(m => m[0] === mode)) mode = 'cards';
  setCrumbs([subject.name, `#/${subject.id}`], [meta.title]);
  app.innerHTML = `<h1>${esc(meta.title)}</h1>
    ${modes.length > 1 ? `<nav class="modes">${modes.map(([id, label]) =>
      `<a href="#/${subject.id}/${meta.id}/${id}"${id === mode ? ' aria-current="page"' : ''}>${label}</a>`).join('')}</nav>` : ''}
    <section id="view"></section>`;
  const view = document.getElementById('view');
  const key = `${subject.id}/${meta.id}`;
  if (mode === 'quiz') quizView(view, data.quiz, key);
  else if (mode === 'notes') view.innerHTML = `<article class="paper sheet notes">${md(notes)}</article>`;
  else cardsView(view, data.cards, key);
}

// ---------- flashcards ----------
function cardsView(view, all, key) {
  const storeKey = `known:${key}`;
  const known = new Set(store.get(storeKey, []));
  // ponytail: progress is keyed by question text, so rewording a card resets just that card.
  const save = () => store.set(storeKey, all.map(c => c.q).filter(q => known.has(q)));
  const unknown = () => all.filter(c => !known.has(c.q));
  let onlyUnknown = false, deck = [], i = 0, flipped = false, busy = false;

  const start = cards => { deck = cards; i = 0; flipped = false; draw(); };

  function draw() {
    busy = false;
    const progress = meter(all.length - unknown().length, all.length, 'known');
    const tools = `<div class="tools">
      <label><input type="checkbox" id="only"${onlyUnknown ? ' checked' : ''}> Only cards I don't know yet</label>
      <button class="btn small" id="shuffle">Shuffle</button>
      <button class="btn small" id="reset">Reset progress</button></div>`;

    if (i >= deck.length) {
      const left = unknown().length;
      onKey = null;
      view.innerHTML = `${tools}<div class="paper ruled done">
        <p>${left ? `You know ${all.length - left} of ${all.length} cards.` : deck.length ? `You know all ${all.length} cards.` : `Nothing left to learn in this set.`}</p>
        <div class="actions">
          ${left ? `<button class="btn primary" id="missed">Study the ${plural(left, 'card')} left</button>` : ''}
          <button class="btn${left ? '' : ' primary'}" id="restart">Start over with all cards</button>
        </div></div>${progress}`;
      view.querySelector('#missed')?.addEventListener('click', () => start(unknown()));
      view.querySelector('#restart').addEventListener('click', () => { onlyUnknown = false; start(all); });
    } else {
      const c = deck[i];
      view.innerHTML = `${tools}<p class="count">Card ${i + 1} of ${deck.length}</p>
        <div class="stage" id="stage">
          <button class="flash" id="flash" aria-label="Show answer">
            <div class="face front paper ruled"><div class="head"></div><div class="body"><div>${esc(c.q)}</div></div></div>
            <div class="face back paper ruled" aria-hidden="true"><div class="head">${esc(c.q)}</div><div class="body"><div>${esc(c.a)}</div></div></div>
          </button>
        </div>
        <div class="actions">
          <button class="btn" id="again">Again</button>
          <button class="btn primary" id="got">Got it</button>
        </div>
        ${progress}
        <p class="hint">Tap the card to flip it. On a keyboard: space flips, 1 is again, 2 is got it. On a phone, swipe right for got it, left for again.</p>`;
      wireCard();
    }
    view.querySelector('#only').addEventListener('change', e => { onlyUnknown = e.target.checked; start(onlyUnknown ? unknown() : all); });
    view.querySelector('#shuffle').addEventListener('click', () => start(shuffle(onlyUnknown ? unknown() : all)));
    view.querySelector('#reset').addEventListener('click', () => {
      if (!confirm('Reset your progress for this set?')) return;
      known.clear(); save(); start(all);
    });
  }

  function flip() {
    flipped = !flipped;
    const flash = view.querySelector('#flash');
    flash.classList.toggle('flipped', flipped);
    flash.setAttribute('aria-label', flipped ? 'Show question' : 'Show answer');
    flash.querySelector('.front').toggleAttribute('aria-hidden', flipped);
    flash.querySelector('.back').toggleAttribute('aria-hidden', !flipped);
  }

  function mark(got) {
    if (busy) return;
    busy = true;
    const q = deck[i].q;
    got ? known.add(q) : known.delete(q);
    save();
    view.querySelector('#stage').classList.add(got ? 'out-right' : 'out-left');
    setTimeout(() => { i++; flipped = false; draw(); }, reduceMotion.matches ? 0 : 220);
  }

  function wireCard() {
    const flash = view.querySelector('#flash');
    snapToRules(flash);
    document.fonts.ready.then(() => snapToRules(flash));
    const stage = view.querySelector('#stage');
    let x0 = null, swiped = false;
    stage.addEventListener('pointerdown', e => { x0 = e.clientX; swiped = false; });
    stage.addEventListener('pointerup', e => {
      if (x0 === null) return;
      const dx = e.clientX - x0;
      x0 = null;
      if (Math.abs(dx) > 70) { swiped = true; mark(dx > 0); }
    });
    view.querySelector('#flash').addEventListener('click', () => { if (!swiped) flip(); swiped = false; });
    view.querySelector('#again').addEventListener('click', () => mark(false));
    view.querySelector('#got').addEventListener('click', () => mark(true));
    onKey = e => {
      if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); flip(); }
      else if (e.key === '1' || e.key === 'ArrowLeft') mark(false);
      else if (e.key === '2' || e.key === 'ArrowRight') mark(true);
    };
  }

  start(all);
}

// Center card text vertically, but in whole ruled lines so it sits on the rules.
function snapToRules(flash) {
  for (const body of flash.querySelectorAll('.body')) {
    const line = parseFloat(getComputedStyle(body).lineHeight);
    const text = body.firstElementChild;
    text.style.marginTop = '0';
    const spare = Math.floor((body.clientHeight - text.offsetHeight) / line);
    text.style.marginTop = `${Math.max(0, Math.floor(spare / 2)) * line}px`;
  }
}
addEventListener('resize', () => { const f = document.getElementById('flash'); if (f) snapToRules(f); });

// ---------- quiz ----------
function quizView(view, items, key) {
  const storeKey = `quiz:${key}`;
  let qs, i, score, answered;

  const start = () => { qs = shuffle(items); i = 0; score = 0; draw(); };

  function draw() {
    answered = false;
    if (i >= qs.length) {
      const prev = store.get(storeKey, null);
      const best = prev?.total === qs.length ? Math.max(prev.best, score) : score;
      store.set(storeKey, { best, total: qs.length });
      onKey = null;
      view.innerHTML = `<div class="paper sheet">
        <p class="score">${score} / ${qs.length}</p>
        <p>${score === qs.length ? 'Every question right.' : score >= qs.length * .7 ? 'Solid. Try once more to clean up the misses.' : 'Run through the cards, then try again.'}</p>
        <p class="muted">Your best: ${best} / ${qs.length}</p>
        <button class="btn primary" id="retry">Try the quiz again</button></div>`;
      view.querySelector('#retry').addEventListener('click', start);
      return;
    }
    const q = qs[i];
    view.innerHTML = `<p class="count">Question ${i + 1} of ${qs.length}, ${score} right so far</p>
      <div class="paper sheet">
        <p class="question">${esc(q.q)}</p>
        <ol class="choices">${q.choices.map((c, j) =>
          `<li><button class="choice" data-j="${j}"><span class="letter">${'ABCDEFGH'[j]}</span><span>${esc(c)}</span></button></li>`).join('')}</ol>
        <div id="feedback" aria-live="polite"></div>
      </div>`;
    view.querySelectorAll('.choice').forEach(b => b.addEventListener('click', () => choose(+b.dataset.j)));
    onKey = e => {
      const j = '1234abcd'.indexOf(e.key.toLowerCase()) % 4;
      if (!answered && j >= 0 && j < q.choices.length) choose(j);
    };
  }

  function choose(j) {
    if (answered) return;
    answered = true;
    const q = qs[i], right = j === q.answer;
    if (right) score++;
    view.querySelectorAll('.choice').forEach((b, k) => {
      b.disabled = true;
      if (k === q.answer) b.classList.add('right');
      else if (k === j) b.classList.add('wrong');
    });
    const fb = view.querySelector('#feedback');
    fb.innerHTML = `<p class="verdict"><strong>${right ? 'Correct.' : `Not quite. It's ${'ABCDEFGH'[q.answer]}.`}</strong>${q.why ? esc(q.why) : ''}</p>
      <button class="btn primary" id="next">${i + 1 < qs.length ? 'Next question' : 'See my score'}</button>`;
    const next = fb.querySelector('#next');
    next.addEventListener('click', () => { i++; draw(); });
    next.focus();
  }

  start();
}

// ---------- tiny markdown (headings, lists, quotes, tables, code, bold/italic) ----------
// ponytail: covers what CLAUDE.md lets notes use; swap in a real parser if notes need nested lists or links.
function md(src) {
  const inline = s => esc(s)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^*])\*([^*\s][^*]*)\*/g, '$1<em>$2</em>');
  const isList = l => /^\s*([-*]|\d+\.)\s/.test(l);
  const isBlock = l => /^(#{1,4}\s|```|>)/.test(l) || isList(l) || l.trim().startsWith('|');
  const cells = r => r.trim().replace(/^\||\|$/g, '').split('|').map(c => c.trim());
  const lines = src.replace(/\r/g, '').split('\n');
  const out = [];
  let i = 0, m;
  while (i < lines.length) {
    const l = lines[i];
    if (!l.trim()) { i++; continue; }
    if (l.startsWith('```')) {
      const buf = [];
      for (i++; i < lines.length && !lines[i].startsWith('```'); i++) buf.push(lines[i]);
      i++;
      out.push(`<pre><code>${esc(buf.join('\n'))}</code></pre>`);
    } else if ((m = l.match(/^(#{1,4})\s+(.*)/))) {
      const n = m[1].length + 1; // page already has the h1
      out.push(`<h${n}>${inline(m[2])}</h${n}>`); i++;
    } else if (isList(l)) {
      const tag = /^\s*\d+\./.test(l) ? 'ol' : 'ul', items = [];
      while (i < lines.length && isList(lines[i])) items.push(lines[i++].replace(/^\s*([-*]|\d+\.)\s+/, ''));
      out.push(`<${tag}>${items.map(x => `<li>${inline(x)}</li>`).join('')}</${tag}>`);
    } else if (l.startsWith('>')) {
      const buf = [];
      while (i < lines.length && lines[i].startsWith('>')) buf.push(lines[i++].replace(/^>\s?/, ''));
      out.push(`<blockquote>${inline(buf.join(' '))}</blockquote>`);
    } else if (l.trim().startsWith('|')) {
      const rows = [];
      while (i < lines.length && lines[i].trim().startsWith('|')) rows.push(lines[i++]);
      const [head, ...body] = rows.filter(r => !/^\s*\|[\s:|-]+\|\s*$/.test(r));
      if (head) out.push(`<table><thead><tr>${cells(head).map(c => `<th>${inline(c)}</th>`).join('')}</tr></thead><tbody>${
        body.map(r => `<tr>${cells(r).map(c => `<td>${inline(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>`);
    } else {
      const buf = [lines[i++]];
      while (i < lines.length && lines[i].trim() && !isBlock(lines[i])) buf.push(lines[i++]);
      out.push(`<p>${inline(buf.join(' '))}</p>`);
    }
  }
  return out.join('\n');
}
