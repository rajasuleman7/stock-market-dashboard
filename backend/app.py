"""
Flask + Flask-SocketIO backend
Serves REST endpoints and streams live price updates via WebSocket.
"""

import threading, time
from flask import Flask, jsonify, request, send_from_directory
from flask_socketio import SocketIO, emit
from flask_cors import CORS

from backend.market_data import get_quote, get_history, compute_indicators, market_summary, STOCKS
from backend.portfolio import (init_db, buy, sell, get_holdings, get_transactions,
                        add_to_watchlist, get_watchlist, set_alert, check_alerts)

app    = Flask(__name__, static_folder='../frontend/static',
                         template_folder='../frontend/templates')
CORS(app)
socketio = SocketIO(app, cors_allowed_origins='*', async_mode='threading')

init_db()

# ─── REST: Market Data ───────────────────────────────────────

@app.route('/api/stocks')
def api_stocks():
    return jsonify(list(STOCKS.keys()))

@app.route('/api/quote/<symbol>')
def api_quote(symbol):
    return jsonify(get_quote(symbol))

@app.route('/api/quotes')
def api_quotes():
    symbols = request.args.get('symbols', ','.join(STOCKS.keys())).split(',')
    return jsonify([get_quote(s.strip()) for s in symbols])

@app.route('/api/history/<symbol>')
def api_history(symbol):
    period  = request.args.get('period', '3mo')
    candles = get_history(symbol, period)
    indicators = compute_indicators(candles)
    return jsonify({'candles': candles, 'indicators': indicators})

@app.route('/api/market-summary')
def api_market_summary():
    return jsonify(market_summary())

@app.route('/api/search')
def api_search():
    q = request.args.get('q', '').upper()
    matches = [{'symbol': s, 'name': n}
               for s, n in STOCKS.items() if q in s or q in n.upper()]
    return jsonify(matches)

# ─── REST: Portfolio ─────────────────────────────────────────

@app.route('/api/portfolio', methods=['GET'])
def api_portfolio():
    prices = {s: get_quote(s)['price'] for s in STOCKS}
    return jsonify(get_holdings(prices))

@app.route('/api/portfolio/buy', methods=['POST'])
def api_buy():
    d = request.get_json() or {}
    symbol = d.get('symbol','').upper()
    shares = float(d.get('shares', 0))
    price  = d.get('price') or get_quote(symbol)['price']
    if not symbol or shares <= 0:
        return jsonify({'error': 'symbol and shares > 0 required'}), 400
    return jsonify(buy(symbol, shares, price))

@app.route('/api/portfolio/sell', methods=['POST'])
def api_sell():
    d = request.get_json() or {}
    symbol = d.get('symbol','').upper()
    shares = float(d.get('shares', 0))
    price  = d.get('price') or get_quote(symbol)['price']
    result = sell(symbol, shares, price)
    status = 400 if result.get('status') == 'error' else 200
    return jsonify(result), status

@app.route('/api/portfolio/transactions')
def api_transactions():
    return jsonify(get_transactions())

# ─── REST: Watchlist & Alerts ────────────────────────────────

@app.route('/api/watchlist', methods=['GET'])
def api_watchlist():
    wl = get_watchlist()
    return jsonify([get_quote(s) for s in wl])

@app.route('/api/watchlist', methods=['POST'])
def api_watchlist_add():
    d = request.get_json() or {}
    return jsonify(add_to_watchlist(d.get('symbol','')))

@app.route('/api/alerts', methods=['POST'])
def api_set_alert():
    d = request.get_json() or {}
    return jsonify(set_alert(d.get('symbol',''), d.get('type','ABOVE'), float(d.get('target',0))))

# ─── Serve Frontend ──────────────────────────────────────────

@app.route('/')
def index():
    return send_from_directory('../frontend/templates', 'index.html')

# ─── WebSocket: Live Price Stream ────────────────────────────

_subscribers = {}     # sid -> list of symbols
_lock = threading.Lock()

@socketio.on('connect')
def on_connect():
    with _lock:
        _subscribers[request.sid] = list(STOCKS.keys())
    print(f'Client connected: {request.sid}')

@socketio.on('disconnect')
def on_disconnect():
    with _lock:
        _subscribers.pop(request.sid, None)

@socketio.on('subscribe')
def on_subscribe(data):
    symbols = data.get('symbols', list(STOCKS.keys()))
    with _lock:
        _subscribers[request.sid] = [s.upper() for s in symbols]

def _price_broadcaster():
    """Background thread — emits price updates every 3 seconds."""
    while True:
        time.sleep(3)
        with _lock:
            if not _subscribers:
                continue
            all_syms = set(s for syms in _subscribers.values() for s in syms)

        prices = {s: get_quote(s) for s in all_syms}

        # Check alerts
        price_map = {s: q['price'] for s, q in prices.items()}
        triggered = check_alerts(price_map)
        if triggered:
            socketio.emit('alerts_triggered', triggered)

        with _lock:
            for sid, syms in list(_subscribers.items()):
                updates = [prices[s] for s in syms if s in prices]
                socketio.emit('price_update', updates, to=sid)

def start_broadcaster():
    t = threading.Thread(target=_price_broadcaster, daemon=True)
    t.start()

if __name__ == '__main__':
    start_broadcaster()
    socketio.run(app, host='0.0.0.0', port=5000, debug=False, allow_unsafe_werkzeug=True)
