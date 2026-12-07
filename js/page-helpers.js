// Small helpers shared by the report, dashboard and equipment pages (tests/audit-pages234.test.mjs).
// Added 2026-12-01 after the Codex inspection of the pages2, pages3 and pages4 areas.

// Every row of a query, page by page. PostgREST answers at most 1,000 rows per request, so a total built from one
// answer is silently wrong once a company has more. makeQuery() must return a NEW query each time (without .range());
// the id is the last sort key, so rows with the same date never move between pages. Returns { data, error }: on any
// failure there is no data at all, so a report is never built from half of the rows.
async function sgpFetchAll(makeQuery, pageSize = 1000) {
  const rows = [];
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await makeQuery().order('id').range(from, from + pageSize - 1);
    if (error) return { data: null, error };
    rows.push(...(data || []));
    if (!data || data.length < pageSize) return { data: rows, error: null };
  }
}

// `iso` + `months`, as a calendar date. The day is kept when the target month has it and otherwise becomes that month's
// last day (31 August + 6 months is 28 February, not 3 March, which is what Date.UTC(y, m + 6, 31) gives).
function sgpAddMonthsIso(iso, months) {
  const [y, m, d] = String(iso).slice(0, 10).split('-').map(Number);
  const total = (m - 1) + months;
  const ty = y + Math.floor(total / 12), tm = ((total % 12) + 12) % 12;
  const last = new Date(Date.UTC(ty, tm + 1, 0)).getUTCDate();
  return new Date(Date.UTC(ty, tm, Math.min(d, last))).toISOString().slice(0, 10);
}

// A copy of the client whose queries write the message of every failed answer into `failed`, so that a page can say
// "part of this could not be loaded" instead of showing an empty result as if there was nothing to show.
function sgpTrackFailures(client, failed) {
  const wrap = builder => new Proxy(builder, {
    get(target, prop) {
      if (prop === 'then') {
        return (resolve, reject) => target.then(answer => {
          if (answer && answer.error) failed.push(answer.error.message || String(answer.error));
          return resolve ? resolve(answer) : answer;
        }, reject);
      }
      const value = target[prop];
      if (typeof value !== 'function') return value;
      return (...args) => {
        const out = value.apply(target, args);
        return out && typeof out.then === 'function' ? wrap(out) : out;
      };
    },
  });
  return { from: (...args) => wrap(client.from(...args)) };
}

// With several sites in one file, every row says which site it belongs to (two sites can have a record with the same
// date, supplier and place). One site: nothing changes.
function sgpWithSiteColumn(columns, rows, siteIds, siteNameOf) {
  if (!siteIds || siteIds.length < 2 || columns.some(c => c.key === '_site_name')) return { columns, rows };
  return {
    columns: [{ key: '_site_name', label: 'אתר', type: 'text' }, ...columns],
    rows: rows.map(r => ({ ...r, _site_name: siteNameOf(r.site_id) })),
  };
}

// ===== The home page's numbers on glass (2026-12-07) =====
const HERO_TILES = [
  { key: 'attention', label: 'דורש תשומת לב', href: '#attentionList' },
  { key: 'tasks', label: 'משימות פתוחות', href: 'tasks.html' },
  { key: 'concrete', label: 'יציקות בטון', href: 'concrete.html' },
  { key: 'rebar', label: 'משלוחי ברזל', href: 'rebar.html' },
];

// A number that could not be loaded is "—", never 0. `failed` = how many checks behind it did not load:
// what was found is then "at least this many".
function heroTileText(count, failed) {
  if (count == null || (failed && !count)) return '—';
  return failed ? count + '+' : String(count);
}

function heroTilesHtml() {
  return HERO_TILES.map(t =>
    `<a class="hero-tile" href="${t.href}" data-hero="${t.key}"><b dir="ltr">…</b><span>${t.label}</span></a>`).join('');
}

function setHeroTile(key, count, failed) {
  const value = document.querySelector(`[data-hero="${key}"] b`);
  if (value) value.textContent = heroTileText(count, failed);
}
