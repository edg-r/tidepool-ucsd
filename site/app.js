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
const AUDIENCE = {
  'undergraduate': 'Undergrad', 'masters': "Master's", 'phd': 'PhD', 'professional': 'Professional', 'all-students': 'All students',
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
    return Object.assign({}, r, { _deadline: deadline, _hay: hay, _amount: amountValue(r), _next: nextOccurrence(r, deadline) });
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
  return (r.audience || []).map((a) => `<span class="tag">${esc(AUDIENCE[a] || a)}</span>`).join('');
}

function gauge(r) {
  const d = r._deadline;
  if (d && d >= TODAY) {
    const n = daysUntil(d);
    const cls = n <= 7 ? 'gauge--hot' : n <= 30 ? 'gauge--soon' : '';
    const big = n === 0 ? 'Today' : String(n);
    const small = n === 0 ? `closes ${fmtDate(d, { month: 'short', day: 'numeric' })}` : `${n === 1 ? 'day' : 'days'} left, ${fmtDate(d, { month: 'short', day: 'numeric' })}`;
    return `<div class="gauge ${cls}" aria-label="${n === 0 ? 'Closes today' : `Closes in ${n} ${n === 1 ? 'day' : 'days'}`}, ${esc(fmtDate(d))}"><span class="gauge__big" aria-hidden="true">${big}</span><span class="gauge__small" aria-hidden="true">${esc(small)}</span></div>`;
  }
  if (r._next && r._next.projected) {
    return `<div class="gauge gauge--none"><span class="gauge__big">${esc(fmtDate(r._next.date, { month: 'short' }))}</span><span class="gauge__small">expected next, based on last cycle</span></div>`;
  }
  const label = r.cycle === 'rolling' ? 'Rolling' : 'No fixed date';
  return `<div class="gauge gauge--none"><span class="gauge__big">${label}</span><span class="gauge__small">see details</span></div>`;
}

function intlTag(r) {
  if (r.citizenship_restricted === false) return '<span class="tag tag--intl">Open to international students</span>';
  if (r.citizenship_restricted === true) return '<span class="tag tag--intl">US citizens and residents only</span>';
  return '';
}

function card(r) {
  const amount = r.amount_text || (r._amount !== null ? fmtMoney(r._amount) : 'Amount not published');
  const verified = parseISO(r.last_verified);
  return `<li class="opp">
    ${gauge(r)}
    <div>
      <h3><a href="#/o/${encodeURIComponent(r.id)}">${esc(r.title)}</a></h3>
      <p class="opp__sponsor">${esc(r.sponsor)}</p>
      <p class="opp__amount">${esc(amount)}</p>
      <div class="opp__meta">
        <span class="tag tag--cat">${esc(CATEGORY[r.category] || r.category)}</span>
        ${audienceChips(r)}
        ${intlTag(r)}
        <span class="verified">${verified ? 'Verified ' + esc(fmtDate(verified)) : 'Not yet verified'}</span>
      </div>
    </div>
  </li>`;
}

/* ---------- Tide chart (deadlines per month, next 12 months) ---------- */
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

function tidePath(counts, W, H) {
  const max = Math.max(1, ...counts);
  const pad = 10;
  const pts = counts.map((c, i) => [((i + 0.5) / counts.length) * W, H - pad - (c / max) * (H - pad * 2.4)]);
  const ext = [[0, pts[0][1]], ...pts, [W, pts[pts.length - 1][1]]];
  let d = `M${ext[0][0]},${ext[0][1]}`;
  for (let i = 0; i < ext.length - 1; i++) {
    const p0 = ext[i - 1] || ext[i], p1 = ext[i], p2 = ext[i + 1], p3 = ext[i + 2] || p2;
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += ` C${c1[0].toFixed(1)},${Math.min(H, c1[1]).toFixed(1)} ${c2[0].toFixed(1)},${Math.min(H, c2[1]).toFixed(1)} ${p2[0].toFixed(1)},${p2[1].toFixed(1)}`;
  }
  return { line: d, area: `${d} L${W},${H} L0,${H} Z` };
}

function tideChart(list, animate) {
  const { buckets } = monthBuckets(list);
  const counts = buckets.map((b) => b.items.length);
  const total = counts.reduce((a, b) => a + b, 0);
  const W = 1200, H = 132;
  const { line, area } = tidePath(counts, W, H);
  const dayFrac = (TODAY.getDate() - 1) / new Date(TODAY.getFullYear(), TODAY.getMonth() + 1, 0).getDate();
  const nowX = (dayFrac / 12) * W;
  const months = buckets.map((b) => {
    const n = b.items.length;
    const label = `${MONTHS[b.date.getMonth()]} ${b.date.getFullYear()}: ${n} ${n === 1 ? 'deadline' : 'deadlines'}`;
    return `<li><a href="#/calendar?m=${b.key}" aria-label="${esc(label)}"><span class="n${n ? '' : ' zero'}">${n}</span>${esc(MONTHS[b.date.getMonth()].slice(0, 3))}</a></li>`;
  }).join('');
  return `<figure class="tide" aria-labelledby="tide-cap">
    <figcaption class="tide__caption" id="tide-cap"><span><strong>${total} ${total === 1 ? 'deadline' : 'deadlines'}</strong> in the next 12 months</span><span>Recurring awards are placed on last cycle's date</span></figcaption>
    <div class="tide__plot" aria-hidden="true">
      <svg class="tide__svg${animate ? ' rise' : ''}" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" focusable="false">
        <path class="tide__area" d="${area}"/>
        <path class="tide__line" d="${line}"/>
        <line class="tide__now" x1="${nowX.toFixed(1)}" x2="${nowX.toFixed(1)}" y1="0" y2="${H}"/>
      </svg>
    </div>
    <ol class="tide__months">${months}</ol>
  </figure>`;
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
  return `<aside class="filters" aria-label="Filters">
    <div class="filters__panel">
      <div class="search">
        <label for="f-q">Search</label>
        <input id="f-q" type="search" placeholder="Try “travel”, “PhD”, “first-gen”" value="${esc(state.q)}" autocomplete="off">
      </div>
      <details id="f-details"${wide || n ? ' open' : ''}>
        <summary>Filters${n ? ` (${n} on)` : ''}</summary>
        <div class="filters__body">
          <div class="field"><label for="f-cat">Type of money</label><select id="f-cat">${opt(CATEGORY, state.cat, 'All types')}</select></div>
          <fieldset class="field"><legend>Who can apply</legend>
            <div class="chips">${AUDIENCE_FILTERS.map((a) => `<label class="chip-toggle"><input type="checkbox" name="aud" value="${a}"${state.aud.includes(a) ? ' checked' : ''}><span>${esc(AUDIENCE[a])}</span></label>`).join('')}</div>
          </fieldset>
          <label class="check"><input type="checkbox" id="f-intl"${state.intl ? ' checked' : ''}><span><strong>Open to international students</strong>Hides awards limited to US citizens and residents, and ones that do not say.</span></label>
          <div class="field"><label for="f-status">Status</label><select id="f-status">${opt(STATUS, state.status, 'Any status')}</select></div>
          <div class="field"><label for="f-within">Deadline within</label><select id="f-within">${Object.entries(WITHIN).map(([k, v]) => `<option value="${k}"${k === state.within ? ' selected' : ''}>${v}</option>`).join('')}</select></div>
          <div class="field"><label for="f-min">Minimum amount (USD)</label><input id="f-min" type="number" inputmode="numeric" min="0" step="100" placeholder="e.g. 1000" value="${esc(state.min)}"></div>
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
      <section class="hero">
        <h1>UC San Diego money that isn’t on Handshake.</h1>
        <p class="hero__lede">Fellowships, grants, scholarships, travel funds, paid research, and stipended student roles. Each listing links to the official page it was checked against.</p>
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
  bindFilters();
  updateResults(list, false);
}

function updateResults(list = applyFilters(), redrawTide = true) {
  const n = list.length;
  $('#results-count').textContent = `${n} ${n === 1 ? 'opportunity' : 'opportunities'}`;
  if (redrawTide) $('#tide-slot').innerHTML = tideChart(list, false);
  const slot = $('#results-slot');
  if (!n) {
    slot.innerHTML = `<div class="empty"><h2>Nothing matches these filters.</h2><p>Remove a filter or shorten your search. If you know of money that belongs here, <a href="#/submit">submit it</a>.</p><button type="button" class="btn btn--ghost" data-clear>Clear all filters</button></div>`;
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
        <div><a href="#/o/${encodeURIComponent(r.id)}">${esc(r.title)}</a>${r._next.projected ? '<span class="badge-projected">expected</span>' : ''}
        <p>${esc(r.sponsor)}${r.amount_text ? `. ${esc(r.amount_text)}` : ''}</p></div></li>`).join('');
    return `<section class="cal-month" id="m-${b.key}" aria-labelledby="mh-${b.key}">
      <h2 id="mh-${b.key}">${label} <small>${b.items.length} ${b.items.length === 1 ? 'deadline' : 'deadlines'}</small></h2>
      ${items ? `<ul class="cal-list">${items}</ul>` : '<p class="cal-empty">No known deadlines.</p>'}
    </section>`;
  }).join('');
  const und = undated.length ? `<section class="cal-month" aria-labelledby="mh-undated">
      <h2 id="mh-undated">Rolling or no fixed date <small>${undated.length}</small></h2>
      <ul class="cal-list">${undated.map((r) => `<li class="cal-item"><span class="cal-day cal-day--projected" aria-hidden="true">·</span><div><a href="#/o/${encodeURIComponent(r.id)}">${esc(r.title)}</a><p>${esc(r.deadline_text || 'Check the official page for timing')}</p></div></li>`).join('')}</ul>
    </section>` : '';
  return `<p class="hint" style="margin-top:12px">Dates marked “expected” repeat last year’s deadline. Confirm on the official page before planning around them.</p>${months}${und}`;
}

let qTimer = null;
function bindFilters() {
  const onChange = () => { writeState(); updateResults(); };
  $('#f-q').addEventListener('input', (e) => {
    clearTimeout(qTimer);
    qTimer = setTimeout(() => { state.q = e.target.value; onChange(); announce($('#results-count').textContent); }, 120);
  });
  $('#f-cat').addEventListener('change', (e) => { state.cat = e.target.value; onChange(); });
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
    <h1 tabindex="-1" id="page-h">${esc(r.title)}</h1>
    <p class="detail__sponsor">${esc(r.sponsor)}</p>
    <dl class="detail__band">
      <div><dt>Amount</dt><dd>${esc(r.amount_text || (r._amount !== null ? fmtMoney(r._amount) : 'Not published'))}</dd></div>
      <div><dt>Next deadline</dt><dd>${esc(nextLabel)}</dd></div>
      <div><dt>Status</dt><dd>${esc(STATUS[r.status] || 'Status unknown')}</dd></div>
    </dl>
    ${r.description ? `<p class="detail__desc">${esc(r.description)}</p>` : ''}
    <div class="links">
      ${r.apply_url ? `<a class="btn" href="${safeHref(r.apply_url)}" target="_blank" rel="noopener">Apply on the official site<span class="sr-only"> (opens in a new tab)</span></a>` : ''}
      <a class="btn ${r.apply_url ? 'btn--ghost' : ''}" href="${safeHref(r.source_url)}" target="_blank" rel="noopener">Read the official page<span class="sr-only"> (opens in a new tab)</span></a>
    </div>
    <dl class="facts">
      ${factRow('Type', esc(CATEGORY[r.category] || r.category))}
      ${factRow('Who can apply', (r.audience || []).length ? `<span class="opp__meta">${audienceChips(r)}</span>` : null)}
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
      ${factRow('Tags', (r.tags || []).length ? (r.tags || []).map((t) => `<span class="tag">${esc(t)}</span>`).join(' ') : null)}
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
      <div class="chips">${Object.entries(f.options).map(([k, l]) => `<label class="chip-toggle"><input type="checkbox" name="${f.name}" value="${k}"${vals.includes(k) ? ' checked' : ''}><span>${esc(l)}</span></label>`).join('')}</div>${err}</fieldset>`;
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

/* ---------- Boot ---------- */
async function boot() {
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
