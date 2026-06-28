"""
Portfolio Manager — tracks holdings, calculates P&L, cost basis.
Stores data in a simple SQLite database.
"""

import sqlite3, os
from datetime import datetime

DB_PATH = os.environ.get('DATABASE_URL', 'data/portfolio.db')


def _conn():
    os.makedirs(os.path.dirname(DB_PATH), exist_ok=True)
    c = sqlite3.connect(DB_PATH)
    c.row_factory = sqlite3.Row
    c.execute("PRAGMA foreign_keys = ON")
    return c


def init_db():
    with _conn() as c:
        c.executescript("""
            CREATE TABLE IF NOT EXISTS holdings (
                id          INTEGER PRIMARY KEY AUTOINCREMENT,
                symbol      TEXT NOT NULL,
                shares      REAL NOT NULL,
                avg_cost    REAL NOT NULL,
                added_at    TEXT DEFAULT (datetime('now'))
            );
            CREATE TABLE IF NOT EXISTS transactions (
                id          INTEGER PRIMARY KEY AUTOINCREMENT,
                symbol      TEXT NOT NULL,
                action      TEXT NOT NULL CHECK(action IN ('BUY','SELL')),
                shares      REAL NOT NULL,
                price       REAL NOT NULL,
                total       REAL NOT NULL,
                executed_at TEXT DEFAULT (datetime('now'))
            );
            CREATE TABLE IF NOT EXISTS watchlist (
                id          INTEGER PRIMARY KEY AUTOINCREMENT,
                symbol      TEXT NOT NULL UNIQUE,
                added_at    TEXT DEFAULT (datetime('now'))
            );
            CREATE TABLE IF NOT EXISTS alerts (
                id          INTEGER PRIMARY KEY AUTOINCREMENT,
                symbol      TEXT NOT NULL,
                alert_type  TEXT NOT NULL CHECK(alert_type IN ('ABOVE','BELOW')),
                target      REAL NOT NULL,
                triggered   INTEGER DEFAULT 0,
                created_at  TEXT DEFAULT (datetime('now'))
            );
        """)


def buy(symbol: str, shares: float, price: float) -> dict:
    symbol = symbol.upper()
    with _conn() as c:
        existing = c.execute(
            'SELECT * FROM holdings WHERE symbol = ?', (symbol,)
        ).fetchone()
        if existing:
            total_shares = existing['shares'] + shares
            avg_cost = (existing['shares']*existing['avg_cost'] + shares*price) / total_shares
            c.execute('UPDATE holdings SET shares=?, avg_cost=? WHERE symbol=?',
                      (total_shares, round(avg_cost,4), symbol))
        else:
            c.execute('INSERT INTO holdings (symbol, shares, avg_cost) VALUES (?,?,?)',
                      (symbol, shares, price))
        c.execute('INSERT INTO transactions (symbol, action, shares, price, total) VALUES (?,?,?,?,?)',
                  (symbol, 'BUY', shares, price, round(shares*price, 2)))
        c.commit()
    return {'status': 'ok', 'action': 'BUY', 'symbol': symbol,
            'shares': shares, 'price': price, 'total': round(shares*price, 2)}


def sell(symbol: str, shares: float, price: float) -> dict:
    symbol = symbol.upper()
    with _conn() as c:
        existing = c.execute(
            'SELECT * FROM holdings WHERE symbol = ?', (symbol,)
        ).fetchone()
        if not existing or existing['shares'] < shares:
            return {'status': 'error', 'message': 'Insufficient shares'}
        new_shares = round(existing['shares'] - shares, 6)
        if new_shares < 0.0001:
            c.execute('DELETE FROM holdings WHERE symbol=?', (symbol,))
        else:
            c.execute('UPDATE holdings SET shares=? WHERE symbol=?', (new_shares, symbol))
        c.execute('INSERT INTO transactions (symbol, action, shares, price, total) VALUES (?,?,?,?,?)',
                  (symbol, 'SELL', shares, price, round(shares*price, 2)))
        c.commit()
    return {'status': 'ok', 'action': 'SELL', 'symbol': symbol,
            'shares': shares, 'price': price, 'total': round(shares*price, 2)}


def get_holdings(current_prices: dict) -> dict:
    with _conn() as c:
        rows = c.execute('SELECT * FROM holdings').fetchall()
    holdings, total_value, total_cost = [], 0.0, 0.0
    for r in rows:
        price  = current_prices.get(r['symbol'], r['avg_cost'])
        value  = round(r['shares'] * price, 2)
        cost   = round(r['shares'] * r['avg_cost'], 2)
        pnl    = round(value - cost, 2)
        pnl_pct = round((pnl / cost) * 100, 2) if cost else 0
        holdings.append({
            'symbol': r['symbol'], 'shares': r['shares'],
            'avg_cost': r['avg_cost'], 'current_price': price,
            'value': value, 'cost': cost,
            'pnl': pnl, 'pnl_pct': pnl_pct,
        })
        total_value += value
        total_cost  += cost

    total_pnl = round(total_value - total_cost, 2)
    return {
        'holdings':    holdings,
        'total_value': round(total_value, 2),
        'total_cost':  round(total_cost, 2),
        'total_pnl':   total_pnl,
        'total_pnl_pct': round((total_pnl/total_cost)*100, 2) if total_cost else 0,
    }


def get_transactions(limit: int = 50) -> list:
    with _conn() as c:
        rows = c.execute(
            'SELECT * FROM transactions ORDER BY executed_at DESC LIMIT ?', (limit,)
        ).fetchall()
    return [dict(r) for r in rows]


def add_to_watchlist(symbol: str) -> dict:
    try:
        with _conn() as c:
            c.execute('INSERT OR IGNORE INTO watchlist (symbol) VALUES (?)', (symbol.upper(),))
            c.commit()
        return {'status': 'ok', 'symbol': symbol.upper()}
    except Exception as e:
        return {'status': 'error', 'message': str(e)}


def get_watchlist() -> list:
    with _conn() as c:
        rows = c.execute('SELECT symbol FROM watchlist ORDER BY added_at DESC').fetchall()
    return [r['symbol'] for r in rows]


def set_alert(symbol: str, alert_type: str, target: float) -> dict:
    with _conn() as c:
        c.execute('INSERT INTO alerts (symbol, alert_type, target) VALUES (?,?,?)',
                  (symbol.upper(), alert_type.upper(), target))
        c.commit()
    return {'status': 'ok', 'symbol': symbol, 'alert_type': alert_type, 'target': target}


def check_alerts(current_prices: dict) -> list:
    triggered = []
    with _conn() as c:
        alerts = c.execute(
            'SELECT * FROM alerts WHERE triggered = 0'
        ).fetchall()
        for a in alerts:
            price = current_prices.get(a['symbol'])
            if price is None:
                continue
            hit = (a['alert_type'] == 'ABOVE' and price >= a['target']) or \
                  (a['alert_type'] == 'BELOW' and price <= a['target'])
            if hit:
                c.execute('UPDATE alerts SET triggered=1 WHERE id=?', (a['id'],))
                triggered.append({'symbol': a['symbol'], 'type': a['alert_type'],
                                   'target': a['target'], 'current': price})
        c.commit()
    return triggered
