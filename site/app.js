/* Tidepool: static front end. No build step, no dependencies. */
'use strict';

/* ---------------------------------------------------------------
   CONFIG: set GITHUB_REPO to "owner/repo" before going public.
   Every Submit, Suggest-an-edit, and Report link opens a new issue there.
---------------------------------------------------------------- */
const CONFIG = {
  GITHUB_REPO: 'edg-r/tidepool-ucsd',
  DATA_URL: 'opportunities.json',
  SITE_NAME: 'Tidepool',
  MAX_ISSUE_URL: 7500, // GitHub rejects very long URLs; past this we offer copy-and-paste
};

/* ---------- Vocabulary ---------- */
const CATEGORY = {
  'fellowship': 'Fellowship', 'grant': 'Grant', 'scholarship': 'Scholarship', 'award': 'Award',
  'travel-funding': 'Travel funding', 'research-program': 'Paid research program', 'stipended-role': 'Stipended role',
};
/* Each kind of money has a creature. Drawn as <symbol>s in index.html. */
const CREATURE = {
  'fellowship': 'sea star', 'grant': 'anemone', 'scholarship': 'scallop shell', 'award': 'urchin',
  'travel-funding': 'hermit crab', 'research-program': 'octopus', 'stipended-role': 'mussels',
};
const AUDIENCE = {
  'undergraduate': 'Undergrad', 'masters': "Master's", 'phd': 'PhD', 'professional': 'Professional', 'all-students': 'All students',
};
const AUDIENCE_PHRASE = {
  'undergraduate': 'undergraduates', 'masters': "master's students", 'phd': 'PhD students', 'professional': 'professional students', 'all-students': 'all students',
};
const AUDIENCE_FILTERS = ['undergraduate', 'masters', 'phd', 'professional'];
const SPONSOR_TYPE = {
  'campus-wide': 'Campus-wide office', 'graduate-division': 'Graduate Division', 'school-or-division': 'School or division',
  'department': 'Department', 'research-center': 'Research center', 'college': 'Undergraduate college',
  'student-government': 'Student government', 'student-affairs': 'Student affairs', 'external-via-ucsd': 'External, through a campus office',
};
const STATUS = { 'open': 'Open now', 'upcoming': 'Opening soon', 'closed-recurring': 'Closed, recurs', 'unknown': 'Status unknown' };
const PAY_TYPE = {
  'lump-sum': 'Lump sum', 'stipend': 'Stipend', 'tuition-and-stipend': 'Tuition and stipend',
  'reimbursement': 'Reimbursement', 'hourly': 'Hourly', 'varies': 'Varies',
};
const CYCLE = { 'annual': 'Every year', 'quarterly': 'Every quarter', 'rolling': 'Rolling', 'one-time': 'One time', 'unknown': 'Unknown' };
const SORTS = { deadline: 'Deadline, soonest', amount: 'Amount, highest', verified: 'Recently verified', title: 'A to Z' };
const WITHIN = { '': 'Any time', '14': 'Next 2 weeks', '30': 'Next 30 days', '60': 'Next 60 days', '90': 'Next 90 days', '180': 'Next 6 months' };
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/* ---------- Helpers ---------- */
const $ = (sel, root = document) => root.querySelector(sel);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const DAY = 86400000;
const TODAY = (() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate()); })();
const reduceMotion = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };

function parseISO(s) {
  if (!s || !/^\d{4}-\d{2}-\d{2}/.test(s)) return null;
  const [y, m, d] = s.slice(0, 10).split('-').map(Number);
  return new Date(y, m - 1, d);
}
const daysUntil = (date) => Math.round((date - TODAY) / DAY);
const fmtDate = (d, opts = { month: 'short', day: 'numeric', year: 'numeric' }) => d ? d.toLocaleDateString('en-US', opts) : '';
const fmtMoney = (n) => '$' + Number(n).toLocaleString('en-US', { maximumFractionDigits: 0 });
const plainTitle = (t) => String(t || '').replace(/^\[SAMPLE\]\s*/, '');
const isSample = (r) => /^\[SAMPLE\]/.test(r.title || '');
const slugify = (s) => plainTitle(s).toLowerCase().normalize('NFKD').replace(/[^\w\s-]/g, '').trim().replace(/[\s_]+/g, '-').replace(/-+/g, '-').slice(0, 80);
const isUrl = (s) => { try { const u = new URL(s); return u.protocol === 'http:' || u.protocol === 'https:'; } catch { return false; } };
const safeHref = (s) => (isUrl(s) ? esc(s) : '#');
const listJoin = (xs) => (xs.length <= 1 ? xs.join('') : xs.length === 2 ? `${xs[0]} and ${xs[1]}` : `${xs.slice(0, -1).join(', ')}, and ${xs[xs.length - 1]}`);

/* Small seeded random number generator, so the pool and the stones look the same on every visit. */
function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
function hash(str) { let h = 2166136261; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
const glyph = (cat, cls = '') => `<svg${cls ? ` class="${cls}"` : ''} viewBox="0 0 48 48" aria-hidden="true" focusable="false"><use href="#g-${CATEGORY[cat] ? cat : 'any'}"/></svg>`;

function announce(msg) { const a = $('#announcer'); if (a) { a.textContent = ''; setTimeout(() => { a.textContent = msg; }, 30); } }

/* ---------- Data ---------- */
let DATA = [];
let INDEX = new Map();

function prepare(records) {
  DATA = records.filter((r) => r && r.id && r.title).map((r) => {
    const deadline = parseISO(r.deadline);
    const hay = [r.title, r.sponsor, r.description, r.eligibility, r.amount_text, r.deadline_text, r.application_method,
      r.contact, r.notes, CATEGORY[r.category], SPONSOR_TYPE[r.sponsor_type], (r.tags || []).join(' '),
      (r.audience || []).map((a) => AUDIENCE[a]).join(' ')].join(' ').toLowerCase();
    return Object.assign({}, r, { _deadline: deadline, _hay: hay, _amount: amountValue(r), _next: nextOccurrence(r, deadline), _h: hash(r.id) });
  });
  INDEX = new Map(DATA.map((r) => [r.id, r]));
}

function amountValue(r) {
  const v = r.amount_max ?? r.amount_min;
  return typeof v === 'number' && isFinite(v) ? v : null;
}

/* Next deadline we can place on a calendar. Annual awards whose date has passed are projected one year on. */
function nextOccurrence(r, d) {
  if (!d) return null;
  if (d >= TODAY) return { date: d, projected: false };
  if (r.cycle === 'annual' || r.status === 'closed-recurring') {
    const p = new Date(d);
    while (p < TODAY) p.setFullYear(p.getFullYear() + 1);
    return { date: p, projected: true };
  }
  return null;
}

/* ---------- Filter state (lives in the query string) ---------- */
const DEFAULT_STATE = { q: '', cat: '', aud: [], spon: '', status: '', intl: false, within: '', min: '', sort: 'deadline' };
let state = readState();

function readState() {
  const p = new URLSearchParams(location.search);
  const s = Object.assign({}, DEFAULT_STATE, { aud: [] });
  s.q = p.get('q') || '';
  s.cat = CATEGORY[p.get('cat')] ? p.get('cat') : '';
  s.aud = (p.get('aud') || '').split(',').filter((a) => AUDIENCE_FILTERS.includes(a));
  s.spon = SPONSOR_TYPE[p.get('spon')] ? p.get('spon') : '';
  s.status = STATUS[p.get('status')] ? p.get('status') : '';
  s.intl = p.get('intl') === '1';
  s.within = WITHIN[p.get('within') || ''] !== undefined ? (p.get('within') || '') : '';
  const min = p.get('min'); s.min = min && /^\d+$/.test(min) ? min : '';
  s.sort = SORTS[p.get('sort')] ? p.get('sort') : 'deadline';
  return s;
}

function writeState() {
  const p = new URLSearchParams();
  if (state.q.trim()) p.set('q', state.q.trim());
  if (state.cat) p.set('cat', state.cat);
  if (state.aud.length) p.set('aud', state.aud.join(','));
  if (state.spon) p.set('spon', state.spon);
  if (state.status) p.set('status', state.status);
  if (state.intl) p.set('intl', '1');
  if (state.within) p.set('within', state.within);
  if (state.min) p.set('min', state.min);
  if (state.sort !== 'deadline') p.set('sort', state.sort);
  const qs = p.toString();
  try { history.replaceState(null, '', (qs ? '?' + qs : location.pathname) + location.hash); } catch (e) { /* sandboxed preview */ }
}

function activeFilterCount() {
  return (state.cat ? 1 : 0) + (state.aud.length ? 1 : 0) + (state.spon ? 1 : 0) + (state.status ? 1 : 0) +
    (state.intl ? 1 : 0) + (state.within ? 1 : 0) + (state.min ? 1 : 0);
}

function applyFilters() {
  const tokens = state.q.toLowerCase().split(/\s+/).filter(Boolean);
  const min = state.min ? Number(state.min) : null;
  const within = state.within ? Number(state.within) : null;
  const out = DATA.filter((r) => {
    if (tokens.length && !tokens.every((t) => r._hay.includes(t))) return false;
    if (state.cat && r.category !== state.cat) return false;
    if (state.aud.length) {
      const a = r.audience || [];
      if (!a.includes('all-students') && !state.aud.some((x) => a.includes(x))) return false;
    }
    if (state.spon && r.sponsor_type !== state.spon) return false;
    if (state.status && r.status !== state.status) return false;
    if (state.intl && r.citizenship_restricted !== false) return false;
    if (within !== null) {
      if (!r._deadline) return false;
      const n = daysUntil(r._deadline);
      if (n < 0 || n > within) return false;
    }
    if (min !== null && (r._amount === null || r._amount < min)) return false;
    return true;
  });
  return sortRecords(out);
}

function sortRecords(list) {
  const byTitle = (a, b) => plainTitle(a.title).localeCompare(plainTitle(b.title));
  const upcoming = (r) => (r._deadline && r._deadline >= TODAY ? r._deadline.getTime() : null);
  const nullsLast = (va, vb, dir) => (va === null && vb === null ? 0 : va === null ? 1 : vb === null ? -1 : dir * (va - vb));
  const cmp = {
    deadline: (a, b) => nullsLast(upcoming(a), upcoming(b), 1) || nullsLast(a._next ? a._next.date.getTime() : null, b._next ? b._next.date.getTime() : null, 1) || byTitle(a, b),
    amount: (a, b) => nullsLast(a._amount, b._amount, -1) || byTitle(a, b),
    verified: (a, b) => nullsLast(parseISO(a.last_verified)?.getTime() ?? null, parseISO(b.last_verified)?.getTime() ?? null, -1) || byTitle(a, b),
    title: byTitle,
  }[state.sort];
  return list.slice().sort(cmp);
}

/* ---------- Shared fragments ---------- */
function audienceChips(r) {
  return (r.audience || []).map((a) => `<span class="pill">${esc(AUDIENCE[a] || a)}</span>`).join(' ');
}

function kindLine(r) {
  const aud = r.audience || [];
  const who = aud.includes('all-students') ? 'all students' : listJoin(aud.map((a) => AUDIENCE_PHRASE[a]).filter(Boolean));
  return `${CATEGORY[r.category] || 'Opportunity'}${who ? ` for ${who}` : ''}`;
}

/* The tide mark: a little round pool. Plenty of water means plenty of time; it drains as the date nears. */
function tideSvg(level, dashed) {
  const r = 11, c = 13;
  let water = '';
  if (level !== null) {
    const y = c + r - level * 2 * r;
    const w = Math.sqrt(Math.max(0, r * r - (y - c) * (y - c)));
    const large = y < c ? 1 : 0;
    water = `<path class="tidemark__water" d="M${(c - w).toFixed(2)},${y.toFixed(2)} C${(c - w * 0.3).toFixed(2)},${(y - 1.8).toFixed(2)} ${(c + w * 0.3).toFixed(2)},${(y + 1.8).toFixed(2)} ${(c + w).toFixed(2)},${y.toFixed(2)} A${r},${r} 0 ${large} 1 ${(c - w).toFixed(2)},${y.toFixed(2)}Z"/>`;
  }
  return `<svg viewBox="0 0 26 26" aria-hidden="true" focusable="false"><circle class="tidemark__bed" cx="${c}" cy="${c}" r="${r}"${dashed ? '' : ''}/>${water}</svg>`;
}

function deadlineInfo(r) {
  const d = r._deadline;
  if (d && d >= TODAY) {
    const n = daysUntil(d);
    const short = fmtDate(d, { month: 'short', day: 'numeric' });
    const text = n === 0 ? `Closes today, ${short}` : n === 1 ? `Closes tomorrow, ${short}` : `Closes in ${n} days, ${short}`;
    return { text, level: Math.min(0.9, Math.max(0.1, n / 75)), soon: n <= 7, kind: 'dated', n };
  }
  if (r._next && r._next.projected) {
    return { text: `Expected around ${fmtDate(r._next.date, { month: 'long' })}, based on last cycle`, level: null, kind: 'projected' };
  }
  return { text: r.cycle === 'rolling' ? 'Rolling deadline' : 'No fixed date listed', level: null, kind: 'none' };
}

function tideMark(r) {
  const info = deadlineInfo(r);
  const cls = info.kind === 'dated' ? (info.soon ? ' tidemark--soon' : '') : ' tidemark--none';
  return `<span class="tidemark${cls}">${tideSvg(info.level)}<span>${esc(info.text)}</span></span>`;
}

function intlTag(r) {
  if (r.citizenship_restricted === false) return '<span class="pill">Open to international students</span>';
  if (r.citizenship_restricted === true) return '<span class="pill">US citizens and residents only</span>';
  return '';
}

function stoneSize(r) {
  const n = r._deadline && r._deadline >= TODAY ? daysUntil(r._deadline) : null;
  if ((n !== null && n <= 45) || r.status === 'open') return 'lg';
  if (r._amount === null && !r._deadline && r.status === 'unknown') return 'sm';
  return 'md';
}

function card(r) {
  const amount = r.amount_text || (r._amount !== null ? fmtMoney(r._amount) : 'Amount not published');
  const verified = parseISO(r.last_verified);
  const size = stoneSize(r);
  const cls = `stone stone--${size} sh-${r._h % 6} x-${(r._h >>> 4) % 4} t-${CATEGORY[r.category] ? r.category : 'any'}`;
  return `<li class="${cls}" data-id="${esc(r.id)}">
    ${glyph(r.category)}
    <div class="stone__body">
      <h3><a href="#/o/${encodeURIComponent(r.id)}">${esc(r.title)}</a></h3>
      <p class="stone__by">${esc(r.sponsor)}</p>
      <p class="stone__amount">${esc(amount)}</p>
      <p class="stone__kind">${esc(kindLine(r))}</p>
      <div class="stone__foot">
        ${tideMark(r)}
        ${intlTag(r)}
        <span class="stone__checked">${verified ? 'Checked ' + esc(fmtDate(verified)) : 'Not yet checked'}</span>
      </div>
    </div>
  </li>`;
}

/* ---------- Tide table (deadlines per month, next 12 months) ---------- */
function monthBuckets(list) {
  const start = new Date(TODAY.getFullYear(), TODAY.getMonth(), 1);
  const buckets = [];
  for (let i = 0; i < 12; i++) {
    const m = new Date(start.getFullYear(), start.getMonth() + i, 1);
    buckets.push({ key: `${m.getFullYear()}-${String(m.getMonth() + 1).padStart(2, '0')}`, date: m, items: [] });
  }
  const undated = [];
  for (const r of list) {
    if (!r._next) { undated.push(r); continue; }
    const k = `${r._next.date.getFullYear()}-${String(r._next.date.getMonth() + 1).padStart(2, '0')}`;
    const b = buckets.find((x) => x.key === k);
    if (b) b.items.push(r); else undated.push(r);
  }
  for (const b of buckets) b.items.sort((a, c) => a._next.date - c._next.date);
  return { buckets, undated };
}

/* Tide prediction chart. Each month is a reading; between readings the water moves on a
   half-cosine, which gives the slack-water turns of a real tide curve. Peaks are high
   tides, troughs low tides, and the zero line is the chart datum. */
const TIDE = { W: 1200, H: 150, top: 30, bottom: 26 };
function tideY(c, max) {
  return TIDE.H - TIDE.bottom - (c / max) * (TIDE.H - TIDE.top - TIDE.bottom);
}
function tideX(i, n) { return ((i + 0.5) / n) * TIDE.W; }

function tidePath(counts, max) {
  const n = counts.length;
  const pts = counts.map((c, i) => [tideX(i, n), tideY(c, max)]);
  const ext = [[0, pts[0][1]], ...pts, [TIDE.W, pts[n - 1][1]]];
  let d = `M0,${ext[0][1].toFixed(1)}`;
  for (let i = 0; i < ext.length - 1; i++) {
    const [x0, y0] = ext[i], [x1, y1] = ext[i + 1];
    for (let s = 1; s <= 16; s++) {
      const t = s / 16, e = (1 - Math.cos(Math.PI * t)) / 2;
      d += ` L${(x0 + (x1 - x0) * t).toFixed(1)},${(y0 + (y1 - y0) * e).toFixed(1)}`;
    }
  }
  return { line: d, area: `${d} L${TIDE.W},${TIDE.H} L0,${TIDE.H} Z` };
}

/* High and low tides: turning points of the monthly counts (first month of a plateau). */
function tideTurns(counts) {
  const turns = [];
  let dir = 0;
  for (let i = 0; i < counts.length - 1; i++) {
    const step = Math.sign(counts[i + 1] - counts[i]);
    if (!step) continue;
    if (dir && step !== dir) {
      let j = i;
      while (j > 0 && counts[j - 1] === counts[i]) j--;
      turns.push({ i: j, kind: dir > 0 ? 'high' : 'low' });
    }
    if (!dir && turns.length === 0 && step < 0) {
      let j = i;
      while (j > 0 && counts[j - 1] === counts[i]) j--;
      turns.push({ i: j, kind: 'high' });
    }
    dir = step;
  }
  const last = counts.length - 1;
  if (dir > 0) {
    let j = last;
    while (j > 0 && counts[j - 1] === counts[last]) j--;
    turns.push({ i: j, kind: 'high' });
  }
  return turns.filter((t) => t.kind === 'low' || counts[t.i] > 0);
}

function tideChart(list, animate) {
  const { buckets } = monthBuckets(list);
  const counts = buckets.map((b) => b.items.length);
  const total = counts.reduce((a, b) => a + b, 0);
  const W = TIDE.W, H = TIDE.H, n = counts.length;
  const peak = Math.max(1, ...counts);
  const max = peak <= 4 ? 4 : Math.ceil(peak / 4) * 4;
  const { line, area } = tidePath(counts, max);
  const dayFrac = (TODAY.getDate() - 1) / new Date(TODAY.getFullYear(), TODAY.getMonth() + 1, 0).getDate();
  const nowX = (dayFrac / 12) * W;
  const pct = (x, y) => `left:${(x / W * 100).toFixed(2)}%;top:${(y / H * 100).toFixed(2)}%`;
  const grid = [0, max / 2, max].map((v) => {
    const y = tideY(v, max);
    return `<line class="tide__grid${v === 0 ? ' tide__grid--datum' : ''}" x1="0" x2="${W}" y1="${y.toFixed(1)}" y2="${y.toFixed(1)}"/>`;
  }).join('') + counts.map((_, i) => `<line class="tide__tick" x1="${(i / n * W).toFixed(1)}" x2="${(i / n * W).toFixed(1)}" y1="${TIDE.top - 8}" y2="${H}"/>`).join('');
  const axis = [max, max / 2, 0].map((v) => `<span class="tide__axis" style="${pct(0, tideY(v, max))}">${v}</span>`).join('');
  const turns = tideTurns(counts).map(({ i, kind }) => {
    const x = tideX(i, n), y = tideY(counts[i], max);
    const word = kind === 'high' ? 'High' : 'Low';
    return `<span class="tide__dot tide__dot--${kind}" style="${pct(x, y)}"></span><span class="tide__turn tide__turn--${kind}" style="${pct(x, y)}">${word} <b>${counts[i]}</b></span>`;
  }).join('');
  // Water level at today's spot: flat before the first reading, then easing toward month two.
  const t = Math.max(0, dayFrac - 0.5), ease = (1 - Math.cos(Math.PI * t)) / 2;
  const nowY = tideY(counts[0] + ((counts[1] ?? counts[0]) - counts[0]) * ease, max);
  const months = buckets.map((b) => {
    const n = b.items.length;
    const label = `${MONTHS[b.date.getMonth()]} ${b.date.getFullYear()}: ${n} ${n === 1 ? 'deadline' : 'deadlines'}`;
    return `<li><a href="#/calendar?m=${b.key}" aria-label="${esc(label)}"><span class="n${n ? '' : ' zero'}">${n}</span>${esc(MONTHS[b.date.getMonth()].slice(0, 3))}</a></li>`;
  }).join('');
  return `<figure class="tide" aria-labelledby="tide-cap">
    <figcaption class="tide__caption" id="tide-cap"><span><strong>${total} ${total === 1 ? 'deadline' : 'deadlines'}</strong> in the next 12 months</span><span>Recurring awards sit on last cycle's date</span></figcaption>
    <div class="tide__plot${animate ? ' rise' : ''}" aria-hidden="true">
      <svg class="tide__svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" focusable="false">
        <defs><linearGradient id="tide-water" x1="0" x2="0" y1="0" y2="1"><stop offset="0" class="tide__water-top"/><stop offset="1" class="tide__water-bottom"/></linearGradient></defs>
        ${grid}
        <path class="tide__area" d="${area}"/>
        <path class="tide__line" d="${line}"/>
        <line class="tide__now" x1="${nowX.toFixed(1)}" x2="${nowX.toFixed(1)}" y1="${TIDE.top - 14}" y2="${H}"/>
      </svg>
      ${axis}
      <span class="tide__now-dot" style="${pct(nowX, nowY)}"></span>
      <span class="tide__now-label" style="${pct(nowX, TIDE.top - 14)}">Today</span>
      ${turns}
    </div>
    <ol class="tide__months">${months}</ol>
  </figure>`;
}

/* ---------- The pool ---------- */
const POOL_SIZE = { wide: { W: 1000, H: 500 }, tall: { W: 600, H: 760 } };
const narrowMQ = window.matchMedia ? window.matchMedia('(max-width: 699px)') : { matches: false };
const poolMode = () => (narrowMQ.matches ? 'tall' : 'wide');
const fx = (n) => n.toFixed(1);

function closedSpline(pts) {
  const n = pts.length;
  let d = `M${fx(pts[0][0])},${fx(pts[0][1])}`;
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n], p1 = pts[i], p2 = pts[(i + 1) % n], p3 = pts[(i + 2) % n];
    d += ` C${fx(p1[0] + (p2[0] - p0[0]) / 6)},${fx(p1[1] + (p2[1] - p0[1]) / 6)} ${fx(p2[0] - (p3[0] - p1[0]) / 6)},${fx(p2[1] - (p3[1] - p1[1]) / 6)} ${fx(p2[0])},${fx(p2[1])}`;
  }
  return d + 'Z';
}
function blob(cx, cy, rx, ry, rand, n = 12, wob = 0.08) {
  const a1 = rand() * 6.283, a2 = rand() * 6.283, pts = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const k = 1 + wob * Math.sin(3 * a + a1) + wob * 0.6 * Math.sin(5 * a + a2) + (rand() - 0.5) * wob;
    pts.push([cx + Math.cos(a) * rx * k, cy + Math.sin(a) * ry * k]);
  }
  return closedSpline(pts);
}

/* Draw the pool: granite rim, coralline-crusted rocks, surfgrass, pebbles, and shade toward the edges. */
function poolSvg(mode) {
  const { W, H } = POOL_SIZE[mode];
  const rand = rng(mode === 'wide' ? 20261208 : 1208);
  const cx = W / 2, cy = H / 2, rim = mode === 'wide' ? 48 : 40;
  const prx = W / 2 - rim, pry = H / 2 - rim;
  const outer = blob(cx, cy, W / 2 - 3, H / 2 - 3, rand, 16, 0.025);
  const inner = blob(cx, cy, prx, pry, rand, 16, 0.035);
  const out = [];
  out.push(`<defs>
    <radialGradient id="pf" cx="48%" cy="42%" r="62%"><stop offset="0" style="stop-color:var(--pool-floor-1)"/><stop offset="0.55" style="stop-color:var(--pool-floor-1);stop-opacity:.85"/><stop offset="1" style="stop-color:var(--pool-floor-2)"/></radialGradient>
    <radialGradient id="ps" cx="50%" cy="50%" r="50%"><stop offset="0.62" stop-color="#000" stop-opacity="0"/><stop offset="1" style="stop-color:var(--pool-shade)"/></radialGradient>
    <clipPath id="pc"><path d="${inner}"/></clipPath>
    <filter id="sandgrain" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" seed="4"/><feColorMatrix values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 0.95  0 0 0 -2.2 1.35"/></filter>
  </defs>`);
  out.push(`<path d="${outer}" style="fill:var(--pool-rim)"/>`);
  // Boulders around the rim
  const nb = mode === 'wide' ? 26 : 22;
  for (let i = 0; i < nb; i++) {
    const a = (i / nb) * Math.PI * 2 + rand() * 0.2;
    const rr = rim * (0.45 + rand() * 0.5);
    const x = cx + Math.cos(a) * (prx + rim * 0.42), y = cy + Math.sin(a) * (pry + rim * 0.42);
    out.push(`<path d="${blob(x, y, rr * 1.25, rr * 0.9, rand, 8, 0.12)}" style="fill:var(--pool-rim-2)"/>`);
    out.push(`<ellipse cx="${fx(x - rr * 0.25)}" cy="${fx(y - rr * 0.3)}" rx="${fx(rr * 0.6)}" ry="${fx(rr * 0.32)}" style="fill:var(--pool-rim-hi)" opacity=".55"/>`);
    if (rand() < 0.45) out.push(`<path d="${blob(cx + Math.cos(a) * (prx + 6), cy + Math.sin(a) * (pry + 6), 14 + rand() * 12, 8 + rand() * 6, rand, 7, 0.2)}" style="fill:var(--pool-coralline)" opacity=".9"/>`);
  }
  // Inside the water
  out.push('<g clip-path="url(#pc)">');
  out.push(`<rect width="${W}" height="${H}" fill="url(#pf)"/>`);
  out.push(`<rect width="${W}" height="${H}" filter="url(#sandgrain)" style="opacity:var(--grain)"/>`);
  const inside = (u, v, k) => (((u - cx) / (prx * k)) ** 2 + ((v - cy) / (pry * k)) ** 2) <= 1;
  // Submerged rocks with coralline crust
  const rocks = mode === 'wide' ? 6 : 5;
  for (let i = 0; i < rocks; i++) {
    let x, y, t = 0;
    do { const a = rand() * 6.283, d = 0.55 + rand() * 0.45; x = cx + Math.cos(a) * prx * d; y = cy + Math.sin(a) * pry * d; t++; } while (!inside(x, y, 1.05) && t < 20);
    const s = 34 + rand() * 46;
    out.push(`<path d="${blob(x, y, s * 1.2, s * 0.85, rand, 9, 0.14)}" style="fill:var(--pool-rock)" opacity=".85"/>`);
    out.push(`<path d="${blob(x - s * 0.15, y - s * 0.12, s * 0.8, s * 0.5, rand, 8, 0.2)}" style="fill:var(--pool-coralline)"/>`);
    out.push(`<path d="${blob(x - s * 0.3, y - s * 0.28, s * 0.32, s * 0.16, rand, 7, 0.2)}" style="fill:var(--pool-coralline-2)" opacity=".8"/>`);
  }
  // Surfgrass, reaching in from the rim
  const blades = mode === 'wide' ? 22 : 18;
  for (let i = 0; i < blades; i++) {
    const a = rand() * 6.283;
    const bx = cx + Math.cos(a) * prx * 1.02, by = cy + Math.sin(a) * pry * 1.02;
    const len = 50 + rand() * 90, bend = (rand() - 0.5) * 1.2;
    const ex = bx - Math.cos(a + bend * 0.5) * len, ey = by - Math.sin(a + bend * 0.5) * len;
    const mx = bx - Math.cos(a - bend) * len * 0.55, my = by - Math.sin(a - bend) * len * 0.55;
    out.push(`<path d="M${fx(bx)},${fx(by)} Q${fx(mx)},${fx(my)} ${fx(ex)},${fx(ey)}" fill="none" style="stroke:var(${rand() < 0.5 ? '--pool-grass' : '--pool-grass-2'})" stroke-width="${fx(3 + rand() * 4)}" stroke-linecap="round" opacity=".9"/>`);
  }
  // Pebbles and bits of shell on the sand
  const pebbles = mode === 'wide' ? 70 : 55;
  const tones = ['--pool-peb-a', '--pool-peb-b', '--pool-peb-c', '--pool-peb-a'];
  for (let i = 0; i < pebbles; i++) {
    const x = rand() * W, y = rand() * H;
    if (!inside(x, y, 0.98)) continue;
    const s = 3 + rand() * 9;
    out.push(`<ellipse cx="${fx(x)}" cy="${fx(y)}" rx="${fx(s * 1.3)}" ry="${fx(s)}" transform="rotate(${Math.round(rand() * 180)} ${fx(x)} ${fx(y)})" style="fill:var(${tones[i % 4]})"/>`);
    if (s > 6) out.push(`<ellipse cx="${fx(x - s * 0.35)}" cy="${fx(y - s * 0.35)}" rx="${fx(s * 0.45)}" ry="${fx(s * 0.25)}" fill="#fff" opacity=".35"/>`);
  }
  out.push(`<rect width="${W}" height="${H}" fill="url(#ps)"/>`);
  out.push('</g>');
  out.push(`<path d="${inner}" fill="none" style="stroke:var(--pool-meniscus)" stroke-width="2.5"/>`);
  return { svg: `<svg class="pool__floor" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true" focusable="false">${out.join('')}</svg>`, W, H, prx, pry };
}

/* Pick creatures: the soonest deadlines, at most two of any one kind so the pool holds a mix. */
function pickCritters(n) {
  const up = DATA.filter((r) => r._deadline && r._deadline >= TODAY).sort((a, b) => a._deadline - b._deadline || a._h - b._h);
  const per = {}, out = [];
  for (const r of up) {
    if ((per[r.category] || 0) >= 2) continue;
    per[r.category] = (per[r.category] || 0) + 1; out.push(r);
    if (out.length >= n) break;
  }
  for (const r of up) { if (out.length >= n) break; if (!out.includes(r)) out.push(r); }
  return out;
}

function placeCritters(mode, count, geo) {
  const { W, H, prx, pry } = geo;
  const rand = rng(mode === 'wide' ? 77 : 707);
  const avoid = mode === 'wide' ? [0.25, 0.75, 0.56, 0.92] : [0.04, 0.96, 0.62, 0.92];
  const minD = mode === 'wide' ? 125 : 112;
  const pts = [];
  for (let t = 0; t < 4000 && pts.length < count; t++) {
    const a = rand() * 6.283, d = Math.sqrt(rand()) * 0.8;
    const x = W / 2 + Math.cos(a) * prx * d, y = H / 2 + Math.sin(a) * pry * d;
    const u = x / W, v = y / H;
    if (u > avoid[0] && u < avoid[1] && v > avoid[2] && v < avoid[3]) continue;
    if (pts.some((p) => Math.hypot(p[0] - x, p[1] - y) < minD)) continue;
    pts.push([x, y]);
  }
  return pts.map(([x, y]) => [x / W, y / H]);
}

function critterLabel(r) {
  const info = deadlineInfo(r);
  const amount = r._amount !== null ? fmtMoney(r._amount) + (r.amount_min != null && r.amount_max != null && r.amount_min !== r.amount_max ? ' max' : '') : null;
  return { info, amount };
}

function poolHtml() {
  const mode = poolMode();
  const geo = poolSvg(mode);
  const critters = pickCritters(mode === 'wide' ? 10 : 8);
  const spots = placeCritters(mode, critters.length, geo);
  const rand = rng(31);
  const items = critters.slice(0, spots.length).map((r, i) => {
    const [u, v] = spots[i];
    const { info, amount } = critterLabel(r);
    const side = u < 0.3 ? ' critter--left' : u > 0.7 ? ' critter--right' : '';
    const below = v < 0.42 ? ' critter--below' : '';
    const label = `${plainTitle(r.title)}. ${CATEGORY[r.category]}${amount ? `, ${amount}` : ''}. ${info.text}.`;
    return `<a class="critter${side}${below}${r.category === 'stipended-role' || r.category === 'scholarship' ? ' critter--sm' : ''}" href="#/o/${encodeURIComponent(r.id)}" style="left:${(u * 100).toFixed(2)}%;top:${(v * 100).toFixed(2)}%;--rot:${Math.round(rand() * 70 - 35)}deg;--d:${(-rand() * 9).toFixed(1)}s" aria-label="${esc(label)}">
      ${glyph(r.category)}
      <span class="critter__tag" aria-hidden="true"><strong>${esc(plainTitle(r.title))}</strong><span>${esc(CATEGORY[r.category])}${amount ? `, ${esc(amount)}` : ''}</span><span class="${info.soon ? 'soon' : ''}">${esc(info.text)}</span></span>
    </a>`;
  }).join('');
  const glints = Array.from({ length: 14 }, () => {
    const a = rand() * 6.283, d = Math.sqrt(rand()) * 0.85;
    return `<span class="glint" style="left:${(50 + Math.cos(a) * d * (geo.prx / geo.W) * 100).toFixed(1)}%;top:${(50 + Math.sin(a) * d * (geo.pry / geo.H) * 100).toFixed(1)}%;--d:${(-rand() * 7).toFixed(1)}s"></span>`;
  }).join('');
  return `<div class="pool pool--${mode}" data-mode="${mode}">
    ${geo.svg}
    <div class="pool__light" aria-hidden="true"><div class="caustic caustic--a"></div><div class="caustic caustic--b"></div><div class="moon"></div>${glints}</div>
    <nav class="pool__critters" aria-label="Closing soon">${items}</nav>
    <div class="pool__search" role="search">
      <label for="f-q">Search listings</label>
      <input id="f-q" type="search" placeholder="Try travel, PhD, or first-gen" value="${esc(state.q)}" autocomplete="off">
    </div>
  </div>`;
}

/* Caustics: a tileable network of light, drawn once on a canvas and slid slowly across the pool. */
let causticReady = false;
function makeCaustics() {
  if (causticReady) return;
  causticReady = true;
  try {
    const S = 160, c = document.createElement('canvas'); c.width = c.height = S;
    const ctx = c.getContext('2d'); if (!ctx) return;
    const strong = ctx.createImageData(S, S), faint = ctx.createImageData(S, S);
    const rand = rng(11), P = [];
    for (let i = 0; i < 24; i++) P.push([rand() * S, rand() * S]);
    const width = S * 0.016;
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      let f1 = 1e9, f2 = 1e9;
      for (const [px, py] of P) {
        let dx = Math.abs(x - px); if (dx > S / 2) dx = S - dx;
        let dy = Math.abs(y - py); if (dy > S / 2) dy = S - dy;
        const dd = dx * dx + dy * dy;
        if (dd < f1) { f2 = f1; f1 = dd; } else if (dd < f2) f2 = dd;
      }
      const edge = Math.sqrt(f2) - Math.sqrt(f1);
      const a = Math.exp(-((edge / width) ** 2));
      const i = (y * S + x) * 4;
      strong.data[i] = 255; strong.data[i + 1] = 255; strong.data[i + 2] = 246; strong.data[i + 3] = Math.round(a * 235);
      faint.data[i] = 255; faint.data[i + 1] = 255; faint.data[i + 2] = 255; faint.data[i + 3] = Math.round(a * 34);
    }
    ctx.putImageData(strong, 0, 0);
    const root = document.documentElement.style;
    root.setProperty('--caustic', `url(${c.toDataURL()})`);
    ctx.clearRect(0, 0, S, S); ctx.putImageData(faint, 0, 0);
    root.setProperty('--texture', `url(${c.toDataURL()})`);
  } catch (e) { /* canvas unavailable: the pool simply has no light */ }
}

/* Touch: the first tap on a creature shows its label, the second opens it. */
let lastPointer = 'mouse';
/* Keep the whole pool on screen when the page loads: on wide screens, shrink it so its
   bottom edge sits inside the window instead of being cut off below the fold. */
function fitPool() {
  const slot = $('#pool-slot');
  if (!slot) return;
  slot.style.maxWidth = '';
  if (poolMode() !== 'wide') return;
  const top = slot.getBoundingClientRect().top + window.scrollY;
  const pool = slot.querySelector('.pool');
  const margin = pool ? parseFloat(getComputedStyle(pool).marginTop) || 0 : 0;
  const avail = window.innerHeight - top - margin - 20;
  const width = Math.max(560, avail * 2); // the wide pool is twice as wide as it is tall
  if (width < slot.clientWidth) slot.style.maxWidth = `${Math.round(width)}px`;
}
let fitTimer = 0;
window.addEventListener('resize', () => { clearTimeout(fitTimer); fitTimer = setTimeout(fitPool, 120); });
if (document.fonts && document.fonts.ready) document.fonts.ready.then(fitPool);

function bindPool() {
  const pool = $('.pool');
  fitPool();
  if (!pool) return;
  pool.addEventListener('pointerdown', (e) => { lastPointer = e.pointerType || 'mouse'; }, { passive: true });
  pool.addEventListener('click', (e) => {
    const c = e.target.closest('.critter');
    pool.querySelectorAll('.critter.is-open').forEach((x) => { if (x !== c) x.classList.remove('is-open'); });
    if (!c) return;
    if (lastPointer === 'touch' && !c.classList.contains('is-open')) { e.preventDefault(); c.classList.add('is-open'); return; }
    // Opening a creature scrolls down to its stone in the list and lifts it up, instead of
    // leaving the page. If the stone is filtered out or the calendar is showing, open the listing.
    const id = decodeURIComponent(c.getAttribute('href').replace(/^#\/o\//, ''));
    const stone = [...document.querySelectorAll('.stone[data-id]')].find((s) => s.dataset.id === id);
    if (!stone) return;
    e.preventDefault();
    c.classList.remove('is-open');
    surfaceStone(stone);
  });
}

function surfaceStone(stone) {
  const still = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  document.querySelectorAll('.stone.is-surfacing').forEach((s) => s.classList.remove('is-surfacing'));
  stone.scrollIntoView({ behavior: still ? 'auto' : 'smooth', block: 'center' });
  void stone.offsetWidth; // restart the lift if the same stone is picked twice
  stone.classList.add('is-surfacing');
  const link = stone.querySelector('h3 a');
  if (link) link.focus({ preventScroll: true });
  const title = stone.querySelector('h3')?.textContent.trim();
  if (title) announce(`${title}, in the list below`);
  setTimeout(() => stone.classList.remove('is-surfacing'), 4200);
}

/* ---------- Views ---------- */
const main = () => $('#main');
let shellView = null; // 'list' | 'calendar' when the browse shell is mounted

function sampleBanner() {
  return DATA.some(isSample)
    ? '<div class="sample-note"><div class="wrap"><p>These are sample records for testing the layout. Real, verified listings are on the way.</p></div></div>'
    : '';
}

function filtersPanel() {
  const opt = (map, sel, any) => `<option value="">${any}</option>` + Object.entries(map).map(([k, v]) => `<option value="${k}"${k === sel ? ' selected' : ''}>${esc(v)}</option>`).join('');
  const n = activeFilterCount();
  const wide = window.matchMedia && window.matchMedia('(min-width: 900px)').matches;
  const cats = [['', 'All types'], ...Object.entries(CATEGORY)];
  return `<aside class="filters" aria-label="Filters">
    <div class="filters__panel">
      <details id="f-details"${wide || n ? ' open' : ''}>
        <summary>Filters${n ? ` (${n} on)` : ''}</summary>
        <div class="filters__body">
          <fieldset class="field"><legend>Type of money</legend>
            <div class="pebbles">${cats.map(([k, v]) => `<label class="pebble"><input type="radio" name="cat" value="${k}"${k === state.cat ? ' checked' : ''}><span>${glyph(k || 'any')}${esc(v)}</span></label>`).join('')}</div>
          </fieldset>
          <fieldset class="field"><legend>Who can apply</legend>
            <div class="pebbles">${AUDIENCE_FILTERS.map((a) => `<label class="pebble"><input type="checkbox" name="aud" value="${a}"${state.aud.includes(a) ? ' checked' : ''}><span>${esc(AUDIENCE[a])}</span></label>`).join('')}</div>
          </fieldset>
          <label class="check"><input type="checkbox" id="f-intl"${state.intl ? ' checked' : ''}><span><strong>Open to international students</strong><small>Hides awards limited to US citizens and residents, and ones that do not say.</small></span></label>
          <div class="field"><label for="f-within">Deadline within</label><select id="f-within">${Object.entries(WITHIN).map(([k, v]) => `<option value="${k}"${k === state.within ? ' selected' : ''}>${v}</option>`).join('')}</select></div>
          <div class="field"><label for="f-status">Status</label><select id="f-status">${opt(STATUS, state.status, 'Any status')}</select></div>
          <div class="field"><label for="f-min">Minimum amount (USD)</label><input id="f-min" type="number" inputmode="numeric" min="0" step="100" placeholder="For example, 1000" value="${esc(state.min)}"></div>
          <div class="field"><label for="f-spon">Offered by</label><select id="f-spon">${opt(SPONSOR_TYPE, state.spon, 'Any office')}</select></div>
          <button type="button" class="btn-link" id="f-clear">Clear all filters</button>
        </div>
      </details>
    </div>
  </aside>`;
}

function renderShell(view) {
  shellView = view;
  const list = applyFilters();
  main().innerHTML = `${sampleBanner()}
    <div class="wrap">
      <section class="hero" aria-labelledby="hero-h">
        <div class="hero__intro">
          <h1 id="hero-h">UC San Diego money that isn’t on Handshake.</h1>
          <div class="hero__text">
            <p class="hero__lede">Fellowships, grants, scholarships, travel funds, paid research, and stipended student roles, each checked against its official page.</p>
            <p class="pool__hint">The creatures in this pool are real listings closing soonest. Hover over one or tap it to read its label, then pick it to find it in the list below.</p>
          </div>
        </div>
        <div id="pool-slot">${poolHtml()}</div>
        <div id="tide-slot">${tideChart(list, true)}</div>
      </section>
      <div class="browse">
        ${filtersPanel()}
        <section aria-labelledby="results-count">
          <div class="toolbar">
            <p class="toolbar__count" id="results-count" tabindex="-1"></p>
            <div class="toolbar__right">
              <nav class="viewswitch" aria-label="View">
                <a href="#/"${view === 'list' ? ' aria-current="page"' : ''}>List</a>
                <a href="#/calendar"${view === 'calendar' ? ' aria-current="page"' : ''}>Calendar</a>
              </nav>
              ${view === 'list' ? `<div><label for="f-sort">Sort</label><select id="f-sort">${Object.entries(SORTS).map(([k, v]) => `<option value="${k}"${k === state.sort ? ' selected' : ''}>${v}</option>`).join('')}</select></div>` : ''}
            </div>
          </div>
          <div id="results-slot"></div>
        </section>
      </div>
    </div>`;
  bindPool();
  bindFilters();
  updateResults(list, false);
}

function updateResults(list = applyFilters(), redrawTide = true) {
  const n = list.length;
  $('#results-count').textContent = `${n} ${n === 1 ? 'opportunity' : 'opportunities'}`;
  if (redrawTide) $('#tide-slot').innerHTML = tideChart(list, false);
  const slot = $('#results-slot');
  if (!n) {
    slot.innerHTML = `<div class="empty"><h2>Nothing in the pool matches.</h2><p>Remove a filter or shorten your search. If you know of money that belongs here, <a href="#/submit">submit it</a>.</p><button type="button" class="btn btn--ghost" data-clear>Clear all filters</button></div>`;
  } else if (shellView === 'calendar') {
    slot.innerHTML = calendarBody(list);
  } else {
    slot.innerHTML = `<ul class="results">${list.map(card).join('')}</ul>`;
  }
  const sum = $('#f-details summary'); const c = activeFilterCount();
  if (sum) sum.textContent = `Filters${c ? ` (${c} on)` : ''}`;
}

function calendarBody(list) {
  const { buckets, undated } = monthBuckets(list);
  const months = buckets.map((b) => {
    const label = `${MONTHS[b.date.getMonth()]} ${b.date.getFullYear()}`;
    const items = b.items.map((r) => `<li class="cal-item">
        <span class="cal-day${r._next.projected ? ' cal-day--projected' : ''}">${r._next.date.getDate()}</span>
        ${glyph(r.category)}
        <div><a href="#/o/${encodeURIComponent(r.id)}">${esc(r.title)}</a>${r._next.projected ? '<span class="badge-projected">expected</span>' : ''}
        <p>${esc(r.sponsor)}${r.amount_text ? `. ${esc(r.amount_text)}` : ''}</p></div></li>`).join('');
    return `<section class="cal-month" id="m-${b.key}" aria-labelledby="mh-${b.key}">
      <h2 id="mh-${b.key}">${label} <small>${b.items.length} ${b.items.length === 1 ? 'deadline' : 'deadlines'}</small></h2>
      ${items ? `<ul class="cal-list">${items}</ul>` : '<p class="cal-empty">No known deadlines.</p>'}
    </section>`;
  }).join('');
  const und = undated.length ? `<section class="cal-month" aria-labelledby="mh-undated">
      <h2 id="mh-undated">Rolling or no fixed date <small>${undated.length}</small></h2>
      <ul class="cal-list">${undated.map((r) => `<li class="cal-item"><span class="cal-day cal-day--projected" aria-hidden="true"></span>${glyph(r.category)}<div><a href="#/o/${encodeURIComponent(r.id)}">${esc(r.title)}</a><p>${esc(r.deadline_text || 'Check the official page for timing')}</p></div></li>`).join('')}</ul>
    </section>` : '';
  return `<p class="hint cal-note">Dates marked “expected” repeat last year’s deadline. Confirm on the official page before planning around them.</p>${months}${und}`;
}

let qTimer = null;
function bindSearch() {
  $('#f-q').addEventListener('input', (e) => {
    clearTimeout(qTimer);
    qTimer = setTimeout(() => { state.q = e.target.value; writeState(); updateResults(); announce($('#results-count').textContent); }, 120);
  });
}
function bindFilters() {
  const onChange = () => { writeState(); updateResults(); };
  bindSearch();
  document.querySelectorAll('input[name="cat"]').forEach((el) => el.addEventListener('change', (e) => { state.cat = e.target.value; onChange(); }));
  $('#f-status').addEventListener('change', (e) => { state.status = e.target.value; onChange(); });
  $('#f-spon').addEventListener('change', (e) => { state.spon = e.target.value; onChange(); });
  $('#f-within').addEventListener('change', (e) => { state.within = e.target.value; onChange(); });
  $('#f-intl').addEventListener('change', (e) => { state.intl = e.target.checked; onChange(); });
  $('#f-min').addEventListener('input', (e) => { const v = e.target.value.replace(/\D/g, ''); state.min = v; onChange(); });
  document.querySelectorAll('input[name="aud"]').forEach((el) => el.addEventListener('change', () => {
    state.aud = [...document.querySelectorAll('input[name="aud"]:checked')].map((x) => x.value); onChange();
  }));
  const sort = $('#f-sort');
  if (sort) sort.addEventListener('change', (e) => { state.sort = e.target.value; onChange(); });
  const clear = () => {
    state = Object.assign({}, DEFAULT_STATE, { aud: [], sort: state.sort });
    writeState(); renderShell(shellView); announce('Filters cleared');
  };
  $('#f-clear').addEventListener('click', clear);
  $('#results-slot').addEventListener('click', (e) => { if (e.target.closest('[data-clear]')) clear(); });
}

/* ---------- Detail ---------- */
function factRow(label, value) {
  const v = value === null || value === undefined || value === '' ? '<span class="unknown">Not stated on the source page</span>' : value;
  return `<dt>${esc(label)}</dt><dd>${v}</dd>`;
}
const yesNo = (b, yes = 'Yes', no = 'No') => (b === true ? yes : b === false ? no : null);

function renderDetail(id) {
  shellView = null;
  const r = INDEX.get(id);
  if (!r) return renderNotFound();
  document.title = `${plainTitle(r.title)} · ${CONFIG.SITE_NAME}`;
  const d = r._deadline;
  const dl = d
    ? `${esc(fmtDate(d, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }))}${d >= TODAY ? ` <span class="${daysUntil(d) <= 7 ? 'req' : ''}">(closes in ${daysUntil(d)} ${daysUntil(d) === 1 ? 'day' : 'days'})</span>` : ' (passed)'}`
    : null;
  const amount = [r.amount_text && esc(r.amount_text),
    (r.amount_min !== null && r.amount_min !== undefined) || (r.amount_max !== null && r.amount_max !== undefined)
      ? `<span class="hint">Range: ${r.amount_min != null ? fmtMoney(r.amount_min) : '?'} to ${r.amount_max != null ? fmtMoney(r.amount_max) : '?'}</span>` : ''].filter(Boolean).join('<br>');
  const verified = parseISO(r.last_verified);
  const contact = r.contact ? (/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(r.contact) ? `<a href="mailto:${esc(r.contact)}">${esc(r.contact)}</a>` : esc(r.contact)) : null;
  const nextLabel = d && d >= TODAY ? fmtDate(d) : r._next ? `${fmtDate(r._next.date, { month: 'long', year: 'numeric' })} (expected)` : (r.cycle === 'rolling' ? 'Rolling' : 'No fixed date');

  main().innerHTML = `${sampleBanner()}<div class="wrap"><article class="detail">
    <a class="back" href="#/">Back to all opportunities</a>
    <div class="detail__head">
      ${glyph(r.category)}
      <div>
        <p class="detail__kind">${esc(kindLine(r))}</p>
        <h1 tabindex="-1" id="page-h">${esc(r.title)}</h1>
        <p class="detail__sponsor">${esc(r.sponsor)}</p>
      </div>
    </div>
    <dl class="detail__band">
      <div><dt>Amount</dt><dd>${esc(r.amount_text || (r._amount !== null ? fmtMoney(r._amount) : 'Not published'))}</dd></div>
      <div><dt>Next deadline</dt><dd>${esc(nextLabel)}</dd>${d && d >= TODAY ? `<dd>${tideMark(r)}</dd>` : ''}</div>
      <div><dt>Status</dt><dd>${esc(STATUS[r.status] || 'Status unknown')}</dd></div>
    </dl>
    ${r.description ? `<p class="detail__desc">${esc(r.description)}</p>` : ''}
    <div class="links">
      ${r.apply_url ? `<a class="btn" href="${safeHref(r.apply_url)}" target="_blank" rel="noopener">Apply on the official site<span class="sr-only"> (opens in a new tab)</span></a>` : ''}
      <a class="btn ${r.apply_url ? 'btn--ghost' : ''}" href="${safeHref(r.source_url)}" target="_blank" rel="noopener">Read the official page<span class="sr-only"> (opens in a new tab)</span></a>
    </div>
    <dl class="facts">
      ${factRow('Type', esc(CATEGORY[r.category] || r.category))}
      ${factRow('Who can apply', (r.audience || []).length ? audienceChips(r) : null)}
      ${factRow('Eligibility', r.eligibility ? esc(r.eligibility) : null)}
      ${factRow('Open to international students', yesNo(r.citizenship_restricted, 'No. US citizens and permanent residents only', 'Yes'))}
      ${factRow('Amount', amount || null)}
      ${factRow('How it is paid', PAY_TYPE[r.pay_type] ? esc(PAY_TYPE[r.pay_type]) : null)}
      ${factRow('Deadline', dl)}
      ${factRow('Deadline pattern', r.deadline_text ? esc(r.deadline_text) : null)}
      ${factRow('Recurs', CYCLE[r.cycle] ? esc(CYCLE[r.cycle]) : null)}
      ${factRow('How to apply', r.application_method ? esc(r.application_method) : null)}
      ${factRow('Nomination required', yesNo(r.nomination_required))}
      ${factRow('Offered by', esc(SPONSOR_TYPE[r.sponsor_type] || r.sponsor_type || '') || null)}
      ${factRow('Contact', contact)}
      ${factRow('Tags', (r.tags || []).length ? (r.tags || []).map((t) => `<span class="pill">${esc(t)}</span>`).join(' ') : null)}
      ${factRow('Official source', `<a href="${safeHref(r.source_url)}" target="_blank" rel="noopener">${esc(r.source_url)}</a>`)}
      ${factRow('Last verified', verified ? esc(fmtDate(verified, { month: 'long', day: 'numeric', year: 'numeric' })) : null)}
      ${factRow('Notes', r.notes ? esc(r.notes) : null)}
    </dl>
    <section class="moderate" aria-labelledby="mod-h">
      <h2 id="mod-h">See something wrong?</h2>
      <p>Changes go to a public review queue on GitHub. A maintainer checks them against the official page before the listing changes.</p>
      <div class="moderate__actions">
        <a class="btn btn--ghost" href="#/o/${encodeURIComponent(r.id)}/edit">Suggest an edit</a>
        <button type="button" class="btn btn--ghost" id="report-toggle" aria-expanded="false" aria-controls="report-form">Report closed or broken</button>
      </div>
      <form id="report-form" class="form" hidden novalidate></form>
    </section>
  </article></div>`;
  const toggle = $('#report-toggle'), form = $('#report-form');
  toggle.addEventListener('click', () => {
    const open = form.hidden;
    form.hidden = !open; toggle.setAttribute('aria-expanded', String(open));
    if (open) { renderReportForm(form, r); form.querySelector('input').focus(); }
  });
}

function renderReportForm(form, r) {
  const reasons = ['Program is closed or discontinued', 'Official link is broken', 'Deadline or amount has changed', 'Something else'];
  form.innerHTML = `
    <fieldset class="field"><legend>What is wrong? <span class="req" aria-hidden="true">*</span><span class="sr-only">(required)</span></legend>
      <div class="radio-row" style="flex-direction:column">${reasons.map((x, i) => `<label><input type="radio" name="reason" value="${esc(x)}"${i === 0 ? '' : ''}> ${esc(x)}</label>`).join('')}</div>
      <p class="err" id="err-reason" hidden>Choose what is wrong.</p>
    </fieldset>
    <div class="field"><label for="rep-details">Details</label>
      <p class="hint" id="rep-hint">Paste the new link or the corrected date if you have it. Required for “Something else”.</p>
      <textarea id="rep-details" aria-describedby="rep-hint"></textarea>
      <p class="err" id="err-details" hidden>Describe what is wrong.</p>
    </div>
    <div><button class="btn" type="submit">Prepare the report</button></div>
    <div id="report-out"></div>`;
  form.onsubmit = (e) => {
    e.preventDefault();
    const reason = form.querySelector('input[name="reason"]:checked');
    const details = $('#rep-details').value.trim();
    let ok = true;
    $('#err-reason').hidden = !!reason;
    if (!reason) ok = false;
    const needDetails = reason && reason.value === 'Something else' && !details;
    $('#err-details').hidden = !needDetails;
    $('#rep-details').setAttribute('aria-invalid', needDetails ? 'true' : 'false');
    if (needDetails) ok = false;
    if (!ok) { (reason ? $('#rep-details') : form.querySelector('input[name="reason"]')).focus(); return; }
    const body = [
      `**Report:** ${reason.value}`,
      `**Listing:** ${plainTitle(r.title)} (\`${r.id}\`)`,
      `**Official page:** ${r.source_url}`,
      '', details ? `**Details from reporter:**\n${details}` : '_No extra details given._',
      '', '<details><summary>Current record</summary>', '', '```json', JSON.stringify(cleanRecord(r), null, 2), '```', '</details>',
      '', `---\nSent from the ${CONFIG.SITE_NAME} "Report closed or broken" button.`,
    ].join('\n');
    showIssue($('#report-out'), `Report: ${plainTitle(r.title)} [${r.id}]`, body, ['report']);
  };
}

/* ---------- Submit / Edit form ---------- */
const FIELDS = [
  { name: 'title', label: 'Name of the opportunity', type: 'text', required: true },
  { name: 'sponsor', label: 'Office or group that offers it', type: 'text', required: true, hint: 'For example, Graduate Division or a department name.' },
  { row: [
    { name: 'category', label: 'Type', type: 'select', required: true, options: CATEGORY },
    { name: 'sponsor_type', label: 'Kind of office', type: 'select', options: SPONSOR_TYPE },
  ] },
  { name: 'audience', label: 'Who can apply', type: 'checks', required: true, options: AUDIENCE },
  { name: 'source_url', label: 'Official page link', type: 'url', required: true, hint: 'A page run by UC San Diego or the sponsor. We verify every listing against it.' },
  { name: 'apply_url', label: 'Application link', type: 'url' },
  { name: 'amount_text', label: 'Amount, as the official page states it', type: 'text', hint: 'For example, “$2,000 per quarter plus fee remission”.' },
  { row: [
    { name: 'amount_min', label: 'Lowest amount (USD)', type: 'number' },
    { name: 'amount_max', label: 'Highest amount (USD)', type: 'number' },
  ] },
  { row: [
    { name: 'pay_type', label: 'How it is paid', type: 'select', options: PAY_TYPE },
    { name: 'cycle', label: 'How often it runs', type: 'select', options: CYCLE },
  ] },
  { row: [
    { name: 'deadline', label: 'Next deadline', type: 'date' },
    { name: 'status', label: 'Status', type: 'select', options: STATUS },
  ] },
  { name: 'deadline_text', label: 'Deadline pattern', type: 'text', hint: 'For example, “Annually in early February”.' },
  { name: 'citizenship_restricted', label: 'Limited to US citizens and permanent residents?', type: 'tri' },
  { name: 'nomination_required', label: 'Does a department or office have to nominate you?', type: 'tri' },
  { name: 'eligibility', label: 'Eligibility in plain words', type: 'textarea' },
  { name: 'application_method', label: 'How to apply', type: 'text' },
  { name: 'contact', label: 'Public office contact', type: 'text', hint: 'An office name or public office email. No personal emails.' },
  { name: 'description', label: 'Short description', type: 'textarea', hint: 'One to three factual sentences.' },
  { name: 'tags', label: 'Tags', type: 'text', hint: 'Separate with commas.' },
  { name: 'notes', label: 'Anything uncertain', type: 'textarea' },
];
const flatFields = () => FIELDS.flatMap((f) => f.row || [f]);

function fieldHtml(f, rec) {
  const v = rec ? rec[f.name] : undefined;
  const id = `fld-${f.name}`;
  const req = f.required ? ' <span class="req" aria-hidden="true">*</span><span class="sr-only">(required)</span>' : '';
  const hint = f.hint ? `<p class="hint" id="${id}-hint">${esc(f.hint)}</p>` : '';
  const err = `<p class="err" id="${id}-err" hidden></p>`;
  const desc = `aria-describedby="${f.hint ? id + '-hint ' : ''}${id}-err"`;
  if (f.type === 'checks') {
    const vals = Array.isArray(v) ? v : [];
    return `<fieldset class="field" id="${id}" ${desc}><legend>${esc(f.label)}${req}</legend>${hint}
      <div class="pebbles">${Object.entries(f.options).map(([k, l]) => `<label class="pebble"><input type="checkbox" name="${f.name}" value="${k}"${vals.includes(k) ? ' checked' : ''}><span>${esc(l)}</span></label>`).join('')}</div>${err}</fieldset>`;
  }
  if (f.type === 'tri') {
    const cur = v === true ? 'true' : v === false ? 'false' : '';
    return `<fieldset class="field"><legend>${esc(f.label)}</legend>
      <div class="radio-row">${[['true', 'Yes'], ['false', 'No'], ['', 'Not stated']].map(([k, l]) => `<label><input type="radio" name="${f.name}" value="${k}"${k === cur ? ' checked' : ''}> ${l}</label>`).join('')}</div></fieldset>`;
  }
  let control;
  const val = v === null || v === undefined ? '' : Array.isArray(v) ? v.join(', ') : String(v);
  if (f.type === 'select') {
    control = `<select id="${id}" name="${f.name}" ${desc}${f.required ? ' required' : ''}><option value="">Choose one</option>${Object.entries(f.options).map(([k, l]) => `<option value="${k}"${k === val ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
  } else if (f.type === 'textarea') {
    control = `<textarea id="${id}" name="${f.name}" ${desc}>${esc(val)}</textarea>`;
  } else {
    const extra = f.type === 'number' ? ' min="0" step="1" inputmode="numeric"' : '';
    control = `<input id="${id}" name="${f.name}" type="${f.type}" value="${esc(val)}" ${desc}${f.required ? ' required' : ''}${extra}>`;
  }
  return `<div class="field"><label for="${id}">${esc(f.label)}${req}</label>${hint}${control}${err}</div>`;
}

function renderForm(editId) {
  shellView = null;
  const orig = editId ? INDEX.get(editId) : null;
  if (editId && !orig) return renderNotFound();
  const rec = orig ? cleanRecord(orig) : null;
  document.title = `${orig ? 'Suggest an edit' : 'Submit an opportunity'} · ${CONFIG.SITE_NAME}`;
  const body = FIELDS.map((f) => (f.row ? `<div class="form-row">${f.row.map((x) => fieldHtml(x, rec)).join('')}</div>` : fieldHtml(f, rec))).join('');
  main().innerHTML = `<div class="wrap"><section class="formpage">
    ${orig ? `<a class="back" href="#/o/${encodeURIComponent(orig.id)}">Back to the listing</a>` : ''}
    <h1 tabindex="-1" id="page-h">${orig ? 'Suggest an edit' : 'Submit an opportunity'}</h1>
    ${orig
      ? `<p>Change any field below for <strong>${esc(plainTitle(orig.title))}</strong>. We show the maintainer exactly which fields you changed.</p>`
      : `<p>Know about money at UC San Diego that students miss? Add it here. Scholarships, fellowships, grants, awards, travel funds, paid research programs, and stipended roles all count. Regular hourly jobs belong on Handshake.</p>`}
    <p>Fields marked <span class="req">*</span> are required. Sending creates a public GitHub issue for review. Nothing changes on the site until a maintainer checks it against the official page.</p>
    <div id="form-errors" tabindex="-1"></div>
    <form class="form" id="opp-form" novalidate>
      ${body}
      ${orig ? '<div class="field"><label for="fld-reason">Why the change? Where did you see it?</label><textarea id="fld-reason" name="_reason"></textarea></div>' : ''}
      <div><button class="btn" type="submit">${orig ? 'Prepare the edit' : 'Prepare the submission'}</button></div>
    </form>
    <div id="form-out"></div>
  </section></div>`;
  $('#opp-form').addEventListener('submit', (e) => { e.preventDefault(); handleForm(e.target, orig); });
}

function readForm(form) {
  const rec = {};
  for (const f of flatFields()) {
    if (f.type === 'checks') rec[f.name] = [...form.querySelectorAll(`input[name="${f.name}"]:checked`)].map((x) => x.value);
    else if (f.type === 'tri') { const c = form.querySelector(`input[name="${f.name}"]:checked`); rec[f.name] = c && c.value ? c.value === 'true' : null; }
    else {
      const raw = (form.elements[f.name].value || '').trim();
      if (f.type === 'number') rec[f.name] = raw === '' ? null : Number(raw);
      else if (f.name === 'tags') rec[f.name] = raw ? raw.split(',').map((t) => t.trim()).filter(Boolean) : [];
      else rec[f.name] = raw === '' ? null : raw;
    }
  }
  return rec;
}

function validate(rec) {
  const errs = [];
  for (const f of flatFields()) {
    const v = rec[f.name];
    if (f.required && (v === null || v === '' || (Array.isArray(v) && !v.length))) {
      errs.push([f.name, f.type === 'checks' ? `Choose at least one option for “${f.label}”.` : f.type === 'select' ? `Choose a value for “${f.label}”.` : `Enter “${f.label}”.`]);
      continue;
    }
    if (f.type === 'url' && v && !isUrl(v)) errs.push([f.name, `“${f.label}” must be a full web address starting with https://`]);
    if (f.type === 'number' && v !== null && (!isFinite(v) || v < 0)) errs.push([f.name, `“${f.label}” must be zero or more.`]);
    if (f.type === 'date' && v && !parseISO(v)) errs.push([f.name, `“${f.label}” must be a date.`]);
  }
  if (rec.amount_min != null && rec.amount_max != null && rec.amount_min > rec.amount_max) errs.push(['amount_max', 'Highest amount must be at least the lowest amount.']);
  if (rec.title && rec.title.length > 200) errs.push(['title', 'Keep the name under 200 characters.']);
  return errs;
}

function handleForm(form, orig) {
  const rec = readForm(form);
  form.querySelectorAll('.err').forEach((e) => { e.hidden = true; e.textContent = ''; });
  form.querySelectorAll('[aria-invalid]').forEach((e) => e.removeAttribute('aria-invalid'));
  const errs = validate(rec);
  const box = $('#form-errors');
  if (errs.length) {
    for (const [name, msg] of errs) {
      const el = $(`#fld-${name}-err`); if (el && el.hidden) { el.hidden = false; el.textContent = msg; }
      const ctl = $(`#fld-${name}`); if (ctl) ctl.setAttribute('aria-invalid', 'true');
    }
    box.innerHTML = `<div class="error-summary" role="alert"><h2>Fix ${errs.length} ${errs.length === 1 ? 'problem' : 'problems'} before sending</h2><ul>${errs.map(([n, m]) => `<li><a href="#fld-${n}" data-focus="fld-${n}">${esc(m)}</a></li>`).join('')}</ul></div>`;
    box.querySelectorAll('[data-focus]').forEach((a) => a.addEventListener('click', (e) => {
      e.preventDefault(); const t = document.getElementById(a.dataset.focus); if (t) { (t.matches('fieldset') ? t.querySelector('input') : t).focus(); }
    }));
    box.focus();
    return;
  }
  box.innerHTML = '';
  let title, body;
  if (orig) {
    const before = cleanRecord(orig);
    const after = Object.assign({}, before, rec);
    const changed = Object.keys(rec).filter((k) => JSON.stringify(before[k] ?? null) !== JSON.stringify(rec[k] ?? null));
    const reason = (form.elements._reason?.value || '').trim();
    if (!changed.length) {
      box.innerHTML = '<div class="error-summary" role="alert"><h2>No fields changed</h2><p>Edit at least one field, or use “Report closed or broken” on the listing.</p></div>';
      box.focus(); return;
    }
    title = `Edit: ${plainTitle(orig.title)} [${orig.id}]`;
    body = [
      `**Suggested edit** to \`${orig.id}\``,
      `**Changed fields:** ${changed.map((c) => '`' + c + '`').join(', ')}`,
      '', reason ? `**Reason and source:**\n${reason}` : '_No reason given._',
      '', '| Field | Current | Suggested |', '| --- | --- | --- |',
      ...changed.map((k) => `| ${k} | ${mdCell(before[k])} | ${mdCell(rec[k])} |`),
      '', '**Full record with the edit applied:**', '', '```json', JSON.stringify(after, null, 2), '```',
      '', `---\nSent from the ${CONFIG.SITE_NAME} "Suggest an edit" form. Maintainer: verify against the official page, then update \`last_verified\`.`,
    ].join('\n');
  } else {
    const id = slugify(rec.title) || 'new-opportunity';
    const full = Object.assign({ id }, rec, { last_verified: null });
    title = `Submit: ${rec.title}`;
    body = [
      `**New opportunity submitted:** ${rec.title}`,
      `**Official page:** ${rec.source_url}`,
      '', '```json', JSON.stringify(full, null, 2), '```',
      '', `---\nSent from the ${CONFIG.SITE_NAME} "Submit an opportunity" form. Maintainer: verify against the official page, set \`last_verified\`, and check the \`id\` is unique.`,
    ].join('\n');
  }
  showIssue($('#form-out'), title, body, [orig ? 'edit' : 'submission']);
}

const mdCell = (v) => (v === null || v === undefined || v === '' ? '_empty_' : String(Array.isArray(v) ? v.join(', ') : v).replace(/\|/g, '\\|').replace(/\n/g, ' ').slice(0, 300));

function cleanRecord(r) {
  const out = {};
  for (const [k, v] of Object.entries(r)) if (!k.startsWith('_')) out[k] = v;
  return out;
}

/* ---------- Moderated CRUD: GitHub issue links ---------- */
function issueUrl(title, body, labels) {
  const p = new URLSearchParams({ title, body });
  if (labels && labels.length) p.set('labels', labels.join(','));
  return `https://github.com/${CONFIG.GITHUB_REPO}/issues/new?${p.toString()}`;
}

function showIssue(slot, title, body, labels) {
  const configured = CONFIG.GITHUB_REPO && CONFIG.GITHUB_REPO !== 'OWNER/REPO' && /^[\w.-]+\/[\w.-]+$/.test(CONFIG.GITHUB_REPO);
  let url = issueUrl(title, body, labels);
  const tooLong = url.length > CONFIG.MAX_ISSUE_URL;
  if (tooLong) url = issueUrl(title, 'The full text was too long for a link. Paste it from the Tidepool page here.', labels);
  slot.innerHTML = `<div class="result-panel" role="status" tabindex="-1">
    <h2>Ready for review</h2>
    ${configured
      ? `<p>${tooLong ? 'This one is long, so copy the text first, then open GitHub and paste it into the issue body.' : 'Open GitHub to send it. You will need a free GitHub account. The issue text is already filled in.'}</p>
         <div class="moderate__actions"><a class="btn" href="${esc(url)}" target="_blank" rel="noopener">Open the GitHub issue<span class="sr-only"> (opens in a new tab)</span></a>
         <button type="button" class="btn btn--ghost" data-copy>Copy the issue text</button></div>`
      : `<p>The review queue is not connected yet, so this cannot be sent. Copy the text below if you want to keep it.</p>
         <div class="moderate__actions"><button type="button" class="btn btn--ghost" data-copy>Copy the issue text</button></div>`}
    <details><summary>Preview the issue text</summary><pre>${esc(`# ${title}\n\n${body}`)}</pre></details>
  </div>`;
  slot.querySelector('[data-copy]').addEventListener('click', async (e) => {
    const text = `${title}\n\n${body}`;
    try { await navigator.clipboard.writeText(text); e.target.textContent = 'Copied'; }
    catch { e.target.textContent = 'Copy failed. Select the preview text instead.'; slot.querySelector('details').open = true; }
  });
  slot.firstElementChild.focus();
  slot.dataset.issueUrl = url; // exposed for tests
}

/* ---------- About ---------- */
function renderAbout() {
  shellView = null;
  document.title = `About · ${CONFIG.SITE_NAME}`;
  main().innerHTML = `<div class="wrap"><article class="prose">
    <h1 tabindex="-1" id="page-h">About Tidepool</h1>
    <p>At low tide, the pools along the La Jolla shore are full of life most visitors walk past. Campus money works the same way. Hundreds of small awards, stipends, and grants sit on department pages, college newsletters, and office PDFs, and many go to whoever happens to hear about them. Tidepool gathers them in one place.</p>
    <h2>What is listed</h2>
    <ul>
      <li>Fellowships, grants, scholarships, and awards run by UC San Diego offices, schools, departments, colleges, and research centers.</li>
      <li>Outside awards that require a campus nomination or go through a campus office.</li>
      <li>Travel and conference funding.</li>
      <li>Paid research programs, such as stipended summer research.</li>
      <li>Stipended service roles: student government seats, peer mentors, ambassadors, orientation leaders, and paid committee seats.</li>
    </ul>
    <h2>What is not listed</h2>
    <p>Regular hourly jobs, TA, reader, and tutor hiring, staff positions, and unpaid volunteering. Handshake already covers campus and outside jobs well, so Tidepool does not copy it.</p>
    <h2>What the creatures mean</h2>
    <p>Each kind of money has its own creature, so you can tell them apart at a glance in the pool, the list, and the filters.</p>
    <ul class="legend">${Object.keys(CATEGORY).map((k) => `<li>${glyph(k)}<span><strong>${esc(CATEGORY[k])}</strong><br>${esc(CREATURE[k][0].toUpperCase() + CREATURE[k].slice(1))}</span></li>`).join('')}</ul>
    <p>The small round pool next to each deadline shows how much time is left. It is full when the date is far off and nearly empty in the last week.</p>
    <h2>How each listing is checked</h2>
    <p>Every listing links to an official page from the university or the sponsor, and shows the date someone last checked it against that page. Amounts and deadlines come straight from that page. When the page does not say, the listing says so instead of guessing.</p>
    <p>Deadlines change from year to year. The calendar places recurring awards on last year’s date and marks them “expected”. Always confirm on the official page before you plan around a date.</p>
    <h2>How to add or fix a listing</h2>
    <p>Anyone can <a href="#/submit">submit an opportunity</a>, and every listing has “Suggest an edit” and “Report closed or broken” buttons. These open a public issue on GitHub. A maintainer checks the change against the official page before it goes live. There are no accounts on this site and it stores nothing about you.</p>
    <div class="callout"><p><strong>Independent and student-run.</strong> Tidepool is not an official UC San Diego website. It is not affiliated with, sponsored by, or endorsed by the University of California. University names appear only to describe where each opportunity comes from.</p></div>
  </article></div>`;
}

function renderNotFound() {
  shellView = null;
  main().innerHTML = `<div class="wrap"><section class="prose"><h1 tabindex="-1" id="page-h">That listing is not here.</h1><p>It may have been removed after it closed, or the link may be mistyped. <a href="#/">Browse all opportunities</a> or <a href="#/submit">submit one we are missing</a>.</p></section></div>`;
}

/* ---------- Router ---------- */
function route() {
  const hash = location.hash.replace(/^#/, '') || '/';
  const [path, hq] = hash.split('?');
  const parts = path.split('/').filter(Boolean);
  let nav = 'list';
  const prevShell = shellView;
  if (parts[0] === 'o' && parts[1]) {
    nav = '';
    if (parts[2] === 'edit') renderForm(decodeURIComponent(parts[1]));
    else renderDetail(decodeURIComponent(parts[1]));
  } else if (parts[0] === 'calendar') {
    nav = 'calendar'; document.title = `Deadline calendar · ${CONFIG.SITE_NAME}`;
    renderShell('calendar');
    const m = new URLSearchParams(hq || '').get('m');
    const target = m && document.getElementById(`m-${m}`);
    if (target) { target.scrollIntoView({ block: 'start' }); target.querySelector('h2').setAttribute('tabindex', '-1'); target.querySelector('h2').focus({ preventScroll: true }); return setNav(nav); }
  } else if (parts[0] === 'submit') { nav = 'submit'; renderForm(null); }
  else if (parts[0] === 'about') { nav = 'about'; renderAbout(); }
  else { document.title = `${CONFIG.SITE_NAME}: UC San Diego money beyond Handshake`; renderShell('list'); }
  setNav(nav);
  const h = $('#page-h');
  if (h) { window.scrollTo(0, 0); h.focus({ preventScroll: true }); }
  else if (prevShell !== null && prevShell !== shellView) { /* switched list/calendar: keep position */ }
  else if (prevShell === null && shellView) window.scrollTo(0, 0);
}

function setNav(nav) {
  document.querySelectorAll('[data-nav]').forEach((a) => {
    if (a.dataset.nav === nav) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
}

/* ---------- Ripples: a soft ring wherever you touch the water ---------- */
function bindRipples() {
  document.addEventListener('pointerdown', (e) => {
    if (reduceMotion.matches || (e.button && e.button !== 0)) return;
    const s = document.createElement('span');
    s.className = 'ripple'; s.setAttribute('aria-hidden', 'true');
    s.style.left = `${e.clientX}px`; s.style.top = `${e.clientY}px`;
    document.body.appendChild(s);
    const done = () => s.remove();
    s.addEventListener('animationend', (ev) => { if (ev.target === s) done(); });
    setTimeout(done, 1400);
  }, { passive: true });
}

/* ---------- Wave sounds: filtered noise that swells and recedes. Off until asked for. ---------- */
const waves = { ctx: null, master: null, swell: null, lp: null, timer: null, on: false };
function wavesSwell() {
  const { ctx, swell, lp } = waves;
  const t = ctx.currentTime, period = 7 + Math.random() * 5;
  swell.gain.cancelScheduledValues(t); lp.frequency.cancelScheduledValues(t);
  swell.gain.setTargetAtTime(0.95, t, period * 0.16);
  lp.frequency.setTargetAtTime(1300 + Math.random() * 500, t, period * 0.18);
  swell.gain.setTargetAtTime(0.14, t + period * 0.42, period * 0.2);
  lp.frequency.setTargetAtTime(340, t + period * 0.42, period * 0.22);
  waves.timer = setTimeout(wavesSwell, period * 1000);
}
function wavesStart() {
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return false;
  if (!waves.ctx) {
    const ctx = new AC();
    const len = ctx.sampleRate * 6, buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const data = buf.getChannelData(ch); let last = 0;
      for (let i = 0; i < len; i++) { last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02; data[i] = last * 3.2; }
      const fade = ctx.sampleRate * 0.5; // smooth the loop seam
      for (let i = 0; i < fade; i++) { const k = i / fade; data[i] *= k; data[len - 1 - i] *= k; }
    }
    const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 400; lp.Q.value = 0.4;
    const swell = ctx.createGain(); swell.gain.value = 0.15;
    const master = ctx.createGain(); master.gain.value = 0;
    src.connect(lp); lp.connect(swell); swell.connect(master); master.connect(ctx.destination);
    src.start();
    Object.assign(waves, { ctx, lp, swell, master });
  }
  waves.ctx.resume();
  waves.master.gain.cancelScheduledValues(waves.ctx.currentTime);
  waves.master.gain.setTargetAtTime(0.45, waves.ctx.currentTime, 1.2);
  clearTimeout(waves.timer); wavesSwell();
  return true;
}
function wavesStop() {
  if (!waves.ctx) return;
  clearTimeout(waves.timer);
  waves.master.gain.setTargetAtTime(0, waves.ctx.currentTime, 0.5);
  const ctx = waves.ctx;
  setTimeout(() => { if (!waves.on) ctx.suspend(); }, 2500);
}
function bindWaves() {
  const btn = $('#waves');
  if (!btn) return;
  if (!(window.AudioContext || window.webkitAudioContext)) { btn.hidden = true; return; }
  btn.addEventListener('click', () => {
    waves.on = !waves.on;
    if (waves.on && !wavesStart()) waves.on = false;
    if (!waves.on) wavesStop();
    btn.setAttribute('aria-pressed', String(waves.on));
    announce(waves.on ? 'Wave sounds on' : 'Wave sounds off');
  });
}

/* Redraw the pool when the screen switches between wide and tall shapes. */
function bindResize() {
  const onChange = () => {
    const slot = $('#pool-slot');
    if (!slot) return;
    const cur = slot.querySelector('.pool');
    if (cur && cur.dataset.mode === poolMode()) return;
    const q = $('#f-q'), focused = document.activeElement === q, val = q ? q.value : state.q, pos = q ? q.selectionStart : null;
    slot.innerHTML = poolHtml();
    bindPool();
    const nq = $('#f-q'); nq.value = val;
    bindSearch();
    if (focused) { nq.focus(); if (pos !== null) nq.setSelectionRange(pos, pos); }
  };
  if (narrowMQ.addEventListener) narrowMQ.addEventListener('change', onChange);
  else if (narrowMQ.addListener) narrowMQ.addListener(onChange);
}

/* ---------- Boot ---------- */
async function boot() {
  makeCaustics();
  bindRipples();
  bindWaves();
  bindResize();
  try {
    let records;
    if (Array.isArray(window.__TIDEPOOL_DATA__)) records = window.__TIDEPOOL_DATA__;
    else {
      const res = await fetch(CONFIG.DATA_URL, { cache: 'no-cache' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      records = await res.json();
    }
    if (!Array.isArray(records)) throw new Error('Data file is not a list');
    prepare(records);
  } catch (err) {
    console.warn('Tidepool: could not load data', err);
    main().innerHTML = `<div class="wrap"><section class="prose"><h1>The listings did not load.</h1><p>Reload the page. If it still fails, the data file may be missing or malformed (${esc(err.message)}).</p></section></div>`;
    return;
  }
  window.addEventListener('hashchange', route);
  route();
}

boot();
