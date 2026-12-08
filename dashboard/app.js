// Token Launch Radar dashboard: renders window.RADAR (written by main.ts
// from the sealed snapshot), with search, category/chain filters, a
// watchlist toggle, four sorts and a detail view per protocol.
// URL views for screenshots: ?view=detail&slug=<slug> and ?view=filtered
// (watchlist only, Risk Curators). No network: data comes from data.js.
(function () {
  var D = window.RADAR || { model: { counts: {} }, rows: [] };
  var rows = D.rows, model = D.model;
  var $ = function (id) { return document.getElementById(id); };
  function money(n) {
    if (n >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (n >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    return '$' + Math.round(n / 1e3) + 'k';
  }
  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;'); }
  function pct(v) {
    if (v === null || v === undefined) return '<span>—</span>';
    var c = v >= 0 ? 'up' : 'down';
    return '<span class="' + c + '">' + (v >= 0 ? '+' : '') + v.toFixed(1) + '%</span>';
  }
  // Header stats and model line, straight from the program's model object.
  var c = model.counts || {};
  $('stats').innerHTML =
    '<div class="stat"><b>' + rows.length + '</b><span>pre-token ranked</span></div>' +
    '<div class="stat"><b>' + (c.watchlist || 0) + '</b><span>watchlist covered</span></div>' +
    '<div class="stat"><b>' + (c.token_already_trades || 0) + '</b><span>token trades — set aside</span></div>' +
    '<div class="stat"><b>' + (model.anchor_ratio || 0) + '×</b><span>anchor mcap / TVL</span></div>';
  $('model').innerHTML = '<b>Value model:</b> <code>' + esc(model.formula || '') + '</code> — anchor ' +
    (model.anchor_ratio || 0) + '× is the median mcap/TVL of protocols whose token already trades, ' +
    'computed from this snapshot. Age, 7-day growth, chain breadth and category adjust it. ' +
    'Rank 1 is the most valuable launch on the board.';
  $('asof').textContent = model.as_of || '';
  // Filter option lists, built from the data itself.
  var cats = {}, chains = {};
  rows.forEach(function (r) { if (r.category) cats[r.category] = 1; r.chains.forEach(function (x) { chains[x] = 1; }); });
  Object.keys(cats).sort().forEach(function (x) { $('cat').appendChild(new Option(x, x)); });
  Object.keys(chains).sort().forEach(function (x) { $('chain').appendChild(new Option(x, x)); });
  var sel = null;
  function showDetail(r) {
    sel = r.slug;
    var f = r.factors || {};
    $('detail').innerHTML =
      '<h2>' + esc(r.name) + (r.watchlist ? '<span class="tag">WATCHLIST</span>' : '') + '</h2>' +
      '<p>' + esc(r.category || 'Uncategorised') + ' · ' + esc(r.chains.slice(0, 4).join(', ')) + (r.chains.length > 4 ? ' +' + (r.chains.length - 4) + ' chains' : '') + ' · tracked ' + r.age_years + ' yrs · records no token</p>' +
      '<div class="big">' + money(r.implied_value_usd) + '</div><p>Implied launch value if its record stays as it is — the entry’s claim, not a launch prediction.</p>' +
      '<div class="kv"><div>TVL<b>' + money(r.tvl_usd) + '</b></div><div>7-day change<b>' + (r.change_7d === null ? '—' : r.change_7d.toFixed(1) + '%') + '</b></div>' +
      '<div>Age factor<b>' + f.age + '</b></div><div>Growth factor<b>' + f.growth + '</b></div>' +
      '<div>Breadth factor<b>' + f.breadth + '</b></div><div>Category factor<b>' + f.category + '</b></div></div>' +
      '<h3>Farm plan — 8–12 weeks</h3><ol>' + r.farm_steps.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('') + '</ol>';
    document.querySelectorAll('#rows tr').forEach(function (tr) { tr.classList.toggle('sel', tr.dataset.slug === r.slug); });
  }
  function render() {
    var q = $('q').value.trim().toLowerCase();
    var cat = $('cat').value, ch = $('chain').value, wl = $('wl').checked, sort = $('sort').value;
    var list = rows.filter(function (r) {
      if (wl && !r.watchlist) return false;
      if (cat && r.category !== cat) return false;
      if (ch && r.chains.indexOf(ch) < 0) return false;
      if (q && (r.name + ' ' + r.slug + ' ' + r.chains.join(' ')).toLowerCase().indexOf(q) < 0) return false;
      return true;
    });
    var key = sort === 'tvl' ? 'tvl_usd' : sort === 'growth' ? 'change_7d' : sort === 'age' ? 'age_years' : 'implied_value_usd';
    list.sort(function (a, b) { return (b[key] === null ? -999 : b[key]) - (a[key] === null ? -999 : a[key]); });
    $('count').textContent = list.length + ' of ' + rows.length + ' shown';
    $('rows').innerHTML = list.map(function (r) {
      return '<tr data-slug="' + esc(r.slug) + '"><td>' + r.rank + '</td><td><b>' + esc(r.name) + '</b>' +
        (r.watchlist ? '<span class="tag">WATCHLIST</span>' : '') + '</td><td>' + esc(r.category || '—') + '</td>' +
        '<td>' + esc(r.chains.slice(0, 2).join(', ')) + (r.chains.length > 2 ? ' +' + (r.chains.length - 2) : '') + '</td>' +
        '<td class="num">' + money(r.tvl_usd) + '</td><td class="num">' + pct(r.change_7d) + '</td>' +
        '<td class="num val">' + money(r.implied_value_usd) + '</td><td>' + esc(r.farm_steps[1] || '').slice(0, 90) + '…</td></tr>';
    }).join('');
    document.querySelectorAll('#rows tr').forEach(function (tr) {
      tr.addEventListener('click', function () {
        var r = rows.find(function (x) { return x.slug === tr.dataset.slug; });
        if (r) showDetail(r);
      });
    });
    if (sel) document.querySelectorAll('#rows tr').forEach(function (tr) { tr.classList.toggle('sel', tr.dataset.slug === sel); });
  }
  ['q', 'cat', 'chain', 'sort', 'wl'].forEach(function (id) {
    $(id).addEventListener(id === 'q' ? 'input' : 'change', render);
  });
  // URL views: detail and filtered, used for the three screenshots.
  var params = new URLSearchParams(location.search);
  if (params.get('view') === 'filtered') { $('wl').checked = true; $('cat').value = 'Risk Curators'; }
  render();
  var slug = params.get('slug');
  var target = slug ? rows.find(function (r) { return r.slug === slug; }) : null;
  if (params.get('view') === 'detail') showDetail(target || rows[0]);
  else if (!target && rows[0]) { /* board view: leave detail hint visible */ }
})();
