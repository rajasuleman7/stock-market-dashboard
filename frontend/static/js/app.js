/* ════════════════════════════════════════════════════════════
   Stock Market Dashboard — Frontend Application
   WebSocket live prices + LightweightCharts candlesticks
════════════════════════════════════════════════════════════ */

const API  = '';               // same origin
let socket = null;
let chart  = null;
let candleSeries = null;
let sma20Series  = null;
let sma50Series  = null;
let rsiChart     = null;
let rsiSeries    = null;
let currentSymbol = 'AAPL';
let currentPeriod = '3mo';
let allQuotes = {};

// ── Init ─────────────────────────────────────────────────────

document.addEventListener('DOMContentLoaded', () => {
  initChart();
  initSocket();
  loadMarketSummary();
  loadPortfolio();
  loadWatchlist();
  showView('dashboard');

  // Search
  const searchEl = document.getElementById('search-input');
  searchEl.addEventListener('input', debounce(handleSearch, 250));
  searchEl.addEventListener('blur', () => setTimeout(() => {
    document.getElementById('search-results').classList.remove('open');
  }, 200));

  // Period buttons
  document.querySelectorAll('.period-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.period-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      currentPeriod = btn.dataset.period;
      loadChart(currentSymbol, currentPeriod);
    });
  });

  // Nav
  document.querySelectorAll('.nav-item').forEach(item => {
    item.addEventListener('click', () => showView(item.dataset.view));
  });

  // Modal close
  document.getElementById('modal-overlay').addEventListener('click', e => {
    if (e.target === e.currentTarget) closeModal();
  });
  document.getElementById('modal-cancel').addEventListener('click', closeModal);
  document.getElementById('modal-confirm').addEventListener('click', executeTrade);

  // Trade buttons
  document.getElementById('btn-buy').addEventListener('click', () => openTradeModal('BUY'));
  document.getElementById('btn-sell').addEventListener('click', () => openTradeModal('SELL'));

  // Alert form
  document.getElementById('btn-set-alert').addEventListener('click', () => {
    const sym    = document.getElementById('alert-symbol').value.trim().toUpperCase();
    const type   = document.getElementById('alert-type').value;
    const target = parseFloat(document.getElementById('alert-target').value);
    if (!sym || !target) return toast('Fill in all alert fields', 'error');
    fetch(`${API}/api/alerts`, {
      method: 'POST', headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({symbol: sym, type, target})
    }).then(() => toast(`Alert set: ${sym} ${type} $${target}`, 'green'));
  });
});

// ── Views ────────────────────────────────────────────────────

function showView(name) {
  document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
  document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));
  document.getElementById(`view-${name}`)?.classList.add('active');
  document.querySelector(`.nav-item[data-view="${name}"]`)?.classList.add('active');
  if (name === 'chart') loadChart(currentSymbol, currentPeriod);
  if (name === 'portfolio') loadPortfolio();
}

// ── WebSocket ────────────────────────────────────────────────

function initSocket() {
  socket = io('/', {transports: ['websocket', 'polling']});

  socket.on('connect', () => {
    console.log('WebSocket connected');
    document.getElementById('ws-status').textContent = 'LIVE';
    document.getElementById('ws-status').style.color = 'var(--green)';
  });

  socket.on('disconnect', () => {
    document.getElementById('ws-status').textContent = 'RECONNECTING';
    document.getElementById('ws-status').style.color = 'var(--yellow)';
  });

  socket.on('price_update', quotes => {
    quotes.forEach(q => {
      allQuotes[q.symbol] = q;
      updateTickerItem(q);
      updateMarketRow(q);
      updateWatchItem(q);
      if (q.symbol === currentSymbol) updateChartHeader(q);
    });
    updatePortfolioLive(quotes);
    document.getElementById('last-update').textContent =
      'Updated ' + new Date().toLocaleTimeString();
  });

  socket.on('alerts_triggered', alerts => {
    alerts.forEach(a => {
      toast(`🔔 ${a.symbol} ${a.type} $${a.target} — now at $${a.current}`,
            a.type === 'ABOVE' ? 'green' : 'red');
    });
  });
}

// ── Market Summary ───────────────────────────────────────────

async function loadMarketSummary() {
  const data = await fetchJSON('/api/market-summary');
  if (!data) return;
  data.forEach(q => { allQuotes[q.symbol] = q; });

  renderTicker(data);
  renderMarketTable(data);
}

function renderTicker(quotes) {
  const tape = document.getElementById('ticker-tape');
  const items = [...quotes, ...quotes]   // doubled for seamless loop
    .map(q => `
      <div class="ticker-item" onclick="selectSymbol('${q.symbol}')">
        <span class="ticker-sym">${q.symbol}</span>
        <span class="ticker-px">$${q.price.toFixed(2)}</span>
        <span class="${q.change >= 0 ? 'pos' : 'neg'}">
          ${q.change >= 0 ? '▲' : '▼'}${Math.abs(q.change_pct).toFixed(2)}%
        </span>
      </div>`).join('');
  tape.innerHTML = items;
}

function updateTickerItem(q) {
  document.querySelectorAll(`.ticker-item`).forEach(el => {
    if (el.querySelector('.ticker-sym')?.textContent === q.symbol) {
      el.querySelector('.ticker-px').textContent = `$${q.price.toFixed(2)}`;
      const chgEl = el.querySelector('.pos, .neg');
      if (chgEl) {
        chgEl.textContent = `${q.change >= 0 ? '▲' : '▼'}${Math.abs(q.change_pct).toFixed(2)}%`;
        chgEl.className = q.change >= 0 ? 'pos' : 'neg';
      }
    }
  });
}

function renderMarketTable(quotes) {
  const tbody = document.getElementById('market-tbody');
  tbody.innerHTML = quotes.map(q => `
    <tr onclick="selectSymbol('${q.symbol}')">
      <td><span class="sym-cell">${q.symbol}</span></td>
      <td class="name-cell">${q.name}</td>
      <td id="row-price-${q.symbol}">$${q.price.toFixed(2)}</td>
      <td id="row-chg-${q.symbol}" class="${q.change >= 0 ? 'pos' : 'neg'}">
        ${q.change >= 0 ? '+' : ''}${q.change.toFixed(2)}
      </td>
      <td id="row-pct-${q.symbol}" class="${q.change_pct >= 0 ? 'pos' : 'neg'}">
        ${q.change_pct >= 0 ? '+' : ''}${q.change_pct.toFixed(2)}%
      </td>
      <td>${formatVolume(q.volume)}</td>
      <td>${formatMktCap(q.market_cap)}</td>
    </tr>`).join('');
}

function updateMarketRow(q) {
  const px  = document.getElementById(`row-price-${q.symbol}`);
  const chg = document.getElementById(`row-chg-${q.symbol}`);
  const pct = document.getElementById(`row-pct-${q.symbol}`);
  if (px)  px.textContent  = `$${q.price.toFixed(2)}`;
  if (chg) { chg.textContent = `${q.change >= 0?'+':''}${q.change.toFixed(2)}`; chg.className = q.change >= 0 ? 'pos' : 'neg'; }
  if (pct) { pct.textContent = `${q.change_pct >= 0?'+':''}${q.change_pct.toFixed(2)}%`; pct.className = q.change_pct >= 0 ? 'pos' : 'neg'; }
  // Flash
  if (px) flashEl(px, q.change >= 0 ? 'var(--green-dim)' : 'var(--red-dim)');
}

// ── Chart ─────────────────────────────────────────────────────

function initChart() {
  const container = document.getElementById('main-chart');
  chart = LightweightCharts.createChart(container, {
    layout: { background: { color: 'transparent' }, textColor: '#8b949e' },
    grid: { vertLines: { color: '#21262d' }, horzLines: { color: '#21262d' } },
    crosshair: { mode: LightweightCharts.CrosshairMode.Normal },
    rightPriceScale: { borderColor: '#30363d' },
    timeScale: { borderColor: '#30363d', timeVisible: true },
  });

  candleSeries = chart.addCandlestickSeries({
    upColor: '#3fb950', downColor: '#f85149',
    borderUpColor: '#3fb950', borderDownColor: '#f85149',
    wickUpColor: '#3fb950', wickDownColor: '#f85149',
  });
  sma20Series = chart.addLineSeries({ color: '#58a6ff', lineWidth: 1, priceLineVisible: false });
  sma50Series = chart.addLineSeries({ color: '#d29922', lineWidth: 1, priceLineVisible: false });

  // RSI chart
  const rsiContainer = document.getElementById('rsi-chart');
  rsiChart  = LightweightCharts.createChart(rsiContainer, {
    layout: { background: { color: 'transparent' }, textColor: '#8b949e' },
    grid: { vertLines: { color: '#21262d' }, horzLines: { color: '#21262d' } },
    rightPriceScale: { borderColor: '#30363d', scaleMargins: { top: 0.1, bottom: 0.1 } },
    timeScale: { borderColor: '#30363d', timeVisible: true },
    height: 120,
  });
  rsiSeries = rsiChart.addLineSeries({ color: '#bc8cff', lineWidth: 1.5, priceLineVisible: false });

  // Sync crosshairs
  chart.timeScale().subscribeVisibleLogicalRangeChange(range => {
    rsiChart.timeScale().setVisibleLogicalRange(range);
  });

  window.addEventListener('resize', () => {
    chart.applyOptions({ width: container.clientWidth });
    rsiChart.applyOptions({ width: rsiContainer.clientWidth });
  });

  loadChart('AAPL', '3mo');
}

async function loadChart(symbol, period) {
  currentSymbol = symbol;
  const data = await fetchJSON(`/api/history/${symbol}?period=${period}`);
  if (!data) return;

  const { candles, indicators } = data;

  candleSeries.setData(candles.map(c => ({
    time: c.time, open: c.open, high: c.high, low: c.low, close: c.close
  })));

  if (indicators.sma20) {
    sma20Series.setData(indicators.times
      .map((t,i) => indicators.sma20[i] != null ? {time: t, value: indicators.sma20[i]} : null)
      .filter(Boolean));
  }
  if (indicators.sma50) {
    sma50Series.setData(indicators.times
      .map((t,i) => indicators.sma50[i] != null ? {time: t, value: indicators.sma50[i]} : null)
      .filter(Boolean));
  }
  if (indicators.rsi) {
    rsiSeries.setData(indicators.times
      .map((t,i) => indicators.rsi[i] != null ? {time: t, value: indicators.rsi[i]} : null)
      .filter(Boolean));
  }

  chart.timeScale().fitContent();
  rsiChart.timeScale().fitContent();

  // Header
  const q = allQuotes[symbol] || await fetchJSON(`/api/quote/${symbol}`);
  if (q) updateChartHeader(q);

  // Subscribe to live updates for this symbol
  socket?.emit('subscribe', { symbols: [symbol] });
}

function updateChartHeader(q) {
  document.getElementById('chart-symbol').textContent = q.symbol;
  document.getElementById('chart-name').textContent   = q.name;
  document.getElementById('chart-price').textContent  = `$${q.price.toFixed(2)}`;
  const chgEl = document.getElementById('chart-change');
  chgEl.textContent = `${q.change >= 0 ? '+' : ''}${q.change.toFixed(2)} (${q.change_pct.toFixed(2)}%)`;
  chgEl.className   = `chart-change ${q.change >= 0 ? 'pos' : 'neg'}`;

  document.getElementById('stat-high').textContent  = `$${q.high.toFixed(2)}`;
  document.getElementById('stat-low').textContent   = `$${q.low.toFixed(2)}`;
  document.getElementById('stat-vol').textContent   = formatVolume(q.volume);
  document.getElementById('stat-mcap').textContent  = formatMktCap(q.market_cap);

  document.getElementById('trade-symbol').textContent = q.symbol;
}

function selectSymbol(symbol) {
  showView('chart');
  loadChart(symbol, currentPeriod);
}

// ── Portfolio ─────────────────────────────────────────────────

async function loadPortfolio() {
  const data = await fetchJSON('/api/portfolio');
  if (!data) return;
  renderPortfolio(data);
}

function renderPortfolio(data) {
  const pnlClass = data.total_pnl >= 0 ? 'pos' : 'neg';
  document.getElementById('port-value').textContent = `$${data.total_value.toLocaleString('en-US', {minimumFractionDigits:2})}`;
  document.getElementById('port-cost').textContent  = `$${data.total_cost.toLocaleString('en-US', {minimumFractionDigits:2})}`;
  document.getElementById('port-pnl').textContent   = `${data.total_pnl >= 0 ? '+' : ''}$${data.total_pnl.toFixed(2)}`;
  document.getElementById('port-pnl').className     = `p-val ${pnlClass}`;
  document.getElementById('port-pct').textContent   = `${data.total_pnl_pct >= 0 ? '+' : ''}${data.total_pnl_pct.toFixed(2)}%`;
  document.getElementById('port-pct').className     = `p-val ${pnlClass}`;

  const container = document.getElementById('holdings-list');
  if (!data.holdings.length) {
    container.innerHTML = '<div style="padding:24px;color:var(--text-muted);text-align:center">No holdings yet. Buy some stocks!</div>';
    return;
  }
  container.innerHTML = `
    <div class="holding-row header">
      <div>Symbol</div><div>Name</div>
      <div class="h-cost">Avg Cost</div><div>Current</div>
      <div class="h-val">Value</div><div>P&amp;L</div>
    </div>` +
    data.holdings.map(h => `
      <div class="holding-row" onclick="selectSymbol('${h.symbol}')">
        <div class="sym-cell">${h.symbol}</div>
        <div style="color:var(--text-muted)">${h.shares} shares</div>
        <div class="h-cost">$${h.avg_cost.toFixed(2)}</div>
        <div id="hold-px-${h.symbol}">$${h.current_price.toFixed(2)}</div>
        <div class="h-val">$${h.value.toFixed(2)}</div>
        <div class="${h.pnl >= 0 ? 'pos' : 'neg'}" id="hold-pnl-${h.symbol}">
          ${h.pnl >= 0 ? '+' : ''}$${h.pnl.toFixed(2)} (${h.pnl_pct.toFixed(2)}%)
        </div>
      </div>`).join('');
}

function updatePortfolioLive(quotes) {
  quotes.forEach(q => {
    const pxEl  = document.getElementById(`hold-px-${q.symbol}`);
    if (pxEl) pxEl.textContent = `$${q.price.toFixed(2)}`;
  });
}

// ── Watchlist ─────────────────────────────────────────────────

async function loadWatchlist() {
  const data = await fetchJSON('/api/watchlist');
  if (!data) return;
  renderWatchlist(data);
}

function renderWatchlist(quotes) {
  const el = document.getElementById('sidebar-watchlist');
  el.innerHTML = quotes.map(q => `
    <div class="watch-item" data-sym="${q.symbol}" onclick="selectSymbol('${q.symbol}')">
      <div>
        <div class="watch-sym">${q.symbol}</div>
        <div class="watch-price" id="wl-name-${q.symbol}">${q.name}</div>
      </div>
      <div style="text-align:right">
        <div id="wl-px-${q.symbol}">$${q.price.toFixed(2)}</div>
        <div class="watch-chg ${q.change_pct >= 0 ? 'pos' : 'neg'}" id="wl-chg-${q.symbol}">
          ${q.change_pct >= 0 ? '+' : ''}${q.change_pct.toFixed(2)}%
        </div>
      </div>
    </div>`).join('');
}

function updateWatchItem(q) {
  const px  = document.getElementById(`wl-px-${q.symbol}`);
  const chg = document.getElementById(`wl-chg-${q.symbol}`);
  if (px)  { px.textContent = `$${q.price.toFixed(2)}`; flashEl(px, q.change >= 0 ? 'var(--green-dim)' : 'var(--red-dim)'); }
  if (chg) { chg.textContent = `${q.change_pct >= 0?'+':''}${q.change_pct.toFixed(2)}%`; chg.className = `watch-chg ${q.change_pct >= 0 ? 'pos' : 'neg'}`; }
}

// ── Trade Modal ───────────────────────────────────────────────

let tradeAction = 'BUY';

function openTradeModal(action) {
  tradeAction = action;
  document.getElementById('modal-title').textContent  = `${action} ${currentSymbol}`;
  document.getElementById('modal-confirm').textContent = action;
  document.getElementById('modal-confirm').className  = `btn ${action === 'BUY' ? 'btn-green' : 'btn-red'}`;
  document.getElementById('trade-sym-input').value = currentSymbol;
  document.getElementById('trade-shares').value = '';
  document.getElementById('trade-price').value  = allQuotes[currentSymbol]?.price?.toFixed(2) || '';
  document.getElementById('modal-overlay').classList.add('open');
}

function closeModal() {
  document.getElementById('modal-overlay').classList.remove('open');
}

async function executeTrade() {
  const symbol = document.getElementById('trade-sym-input').value.trim().toUpperCase();
  const shares = parseFloat(document.getElementById('trade-shares').value);
  const price  = parseFloat(document.getElementById('trade-price').value);
  if (!symbol || !shares || shares <= 0) return toast('Enter valid symbol and shares', 'error');

  const res = await fetch(`${API}/api/portfolio/${tradeAction.toLowerCase()}`, {
    method: 'POST', headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({symbol, shares, price}),
  });
  const data = await res.json();

  if (data.status === 'error') {
    toast(data.message, 'error');
  } else {
    toast(`${tradeAction} ${shares} × ${symbol} @ $${price.toFixed(2)}`, tradeAction === 'BUY' ? 'green' : 'red');
    closeModal();
    loadPortfolio();
  }
}

// ── Search ────────────────────────────────────────────────────

async function handleSearch(e) {
  const q = e.target.value.trim();
  const results = document.getElementById('search-results');
  if (!q) { results.classList.remove('open'); return; }
  const data = await fetchJSON(`/api/search?q=${encodeURIComponent(q)}`);
  if (!data || !data.length) { results.classList.remove('open'); return; }
  results.innerHTML = data.slice(0,6).map(r => `
    <div class="search-result" onclick="selectSymbol('${r.symbol}');document.getElementById('search-input').value='';document.getElementById('search-results').classList.remove('open')">
      <span class="sr-sym">${r.symbol}</span>
      <span class="sr-name">${r.name}</span>
    </div>`).join('');
  results.classList.add('open');
}

// ── Toast Notifications ───────────────────────────────────────

function toast(msg, type = 'info') {
  const container = document.getElementById('toast-container');
  const el = document.createElement('div');
  el.className = `toast ${type === 'green' ? 'alert-above' : type === 'red' ? 'alert-below' : ''}`;
  el.textContent = msg;
  container.appendChild(el);
  setTimeout(() => el.remove(), 4000);
}

// ── Utilities ─────────────────────────────────────────────────

async function fetchJSON(url) {
  try {
    const res = await fetch(API + url);
    return await res.json();
  } catch (e) {
    console.error('Fetch error:', url, e);
    return null;
  }
}

function formatVolume(n) {
  if (!n) return '—';
  if (n >= 1e9) return (n/1e9).toFixed(1) + 'B';
  if (n >= 1e6) return (n/1e6).toFixed(1) + 'M';
  return n.toLocaleString();
}

function formatMktCap(n) {
  if (!n) return '—';
  if (n >= 1e12) return '$' + (n/1e12).toFixed(2) + 'T';
  if (n >= 1e9)  return '$' + (n/1e9).toFixed(1) + 'B';
  return '$' + (n/1e6).toFixed(0) + 'M';
}

function flashEl(el, color) {
  el.style.transition = 'background 0s';
  el.style.background = color;
  setTimeout(() => {
    el.style.transition = 'background 1s';
    el.style.background = '';
  }, 50);
}

function debounce(fn, ms) {
  let t;
  return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), ms); };
}
