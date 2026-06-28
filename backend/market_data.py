"""
Market Data Engine — fetches real stock data via yfinance.
Falls back to realistic random-walk simulation if API unavailable.
"""

import yfinance as yf
import numpy as np
from datetime import datetime, timedelta
import random

STOCKS = {
    'AAPL': 'Apple Inc.',        'GOOGL': 'Alphabet Inc.',
    'MSFT': 'Microsoft Corp.',   'AMZN':  'Amazon.com Inc.',
    'TSLA': 'Tesla Inc.',        'NVDA':  'NVIDIA Corp.',
    'META': 'Meta Platforms',    'NFLX':  'Netflix Inc.',
    'AMD':  'AMD Inc.',          'INTC':  'Intel Corp.',
}

BASE_PRICES = {
    'AAPL': 189.5, 'GOOGL': 175.2, 'MSFT': 415.8, 'AMZN': 198.4,
    'TSLA': 245.1, 'NVDA': 875.3,  'META': 527.6,  'NFLX': 642.1,
    'AMD':  168.9, 'INTC': 31.4,
}
_sim = dict(BASE_PRICES)


def get_quote(symbol: str) -> dict:
    symbol = symbol.upper()
    try:
        t    = yf.Ticker(symbol)
        info = t.fast_info
        px   = float(info.last_price)
        prev = float(info.previous_close)
        chg  = round(px - prev, 2)
        return {
            'symbol': symbol, 'name': STOCKS.get(symbol, symbol),
            'price': round(px, 2), 'change': chg,
            'change_pct': round(chg / prev * 100, 2) if prev else 0,
            'high': round(float(info.day_high or px), 2),
            'low':  round(float(info.day_low  or px), 2),
            'volume': int(info.three_month_average_volume or 0),
            'market_cap': int(info.market_cap or 0),
            'timestamp': datetime.now().isoformat(), 'source': 'live',
        }
    except Exception:
        return _sim_quote(symbol)


def _sim_quote(symbol: str) -> dict:
    base  = _sim.get(symbol, 100.0)
    price = round(max(base + base * random.uniform(-0.008, 0.008), 1.0), 2)
    _sim[symbol] = price
    prev  = BASE_PRICES.get(symbol, 100.0)
    chg   = round(price - prev, 2)
    return {
        'symbol': symbol, 'name': STOCKS.get(symbol, symbol),
        'price': price, 'change': chg,
        'change_pct': round(chg / prev * 100, 2) if prev else 0,
        'high': round(price * 1.012, 2), 'low': round(price * 0.988, 2),
        'volume': random.randint(5_000_000, 80_000_000),
        'market_cap': int(price * random.randint(1_000_000_000, 3_000_000_000_000)),
        'timestamp': datetime.now().isoformat(), 'source': 'simulated',
    }


def get_history(symbol: str, period: str = '3mo') -> list:
    symbol = symbol.upper()
    try:
        import yfinance as yf, pandas as pd
        df = yf.download(symbol, period=period, interval='1d',
                         auto_adjust=True, progress=False)
        if df.empty:
            raise ValueError("empty")
        out = []
        for ts, row in df.iterrows():
            out.append({
                'time':   int(ts.timestamp()),
                'open':   round(float(row['Open']),  2),
                'high':   round(float(row['High']),  2),
                'low':    round(float(row['Low']),   2),
                'close':  round(float(row['Close']), 2),
                'volume': int(row['Volume']),
            })
        return out
    except Exception:
        return _sim_history(symbol, period)


def _sim_history(symbol: str, period: str = '3mo') -> list:
    days  = {'1mo': 30, '3mo': 90, '6mo': 180, '1y': 365}.get(period, 90)
    price = BASE_PRICES.get(symbol, 150.0)
    out, now = [], datetime.now()
    for i in range(days, 0, -1):
        dt = now - timedelta(days=i)
        if dt.weekday() >= 5:
            continue
        o = round(price, 2)
        c = round(max(price + price * random.uniform(-0.025, 0.025), 1.0), 2)
        h = round(max(o, c) * random.uniform(1.001, 1.02), 2)
        l = round(min(o, c) * random.uniform(0.98, 0.999), 2)
        out.append({'time': int(dt.timestamp()), 'open': o,
                    'high': h, 'low': l, 'close': c,
                    'volume': random.randint(10_000_000, 100_000_000)})
        price = c
    return out


def compute_indicators(candles: list) -> dict:
    if len(candles) < 26:
        return {}
    closes = np.array([c['close'] for c in candles], dtype=float)
    times  = [c['time'] for c in candles]

    def sma(arr, n):
        return [None]*(n-1) + [round(float(np.mean(arr[i-n:i])), 2)
                                for i in range(n, len(arr)+1)]

    def ema(arr, n):
        k = 2/(n+1)
        e = float(np.mean(arr[:n]))
        res = [None]*(n-1) + [round(e, 2)]
        for v in arr[n:]:
            e = v*k + e*(1-k)
            res.append(round(e, 2))
        return res

    e12 = ema(closes, 12)
    e26 = ema(closes, 26)
    macd = [round(a-b, 4) if a and b else None for a, b in zip(e12, e26)]

    # RSI-14
    rsi = [None]*14
    d   = np.diff(closes)
    ag  = float(np.mean(d[:14].clip(min=0)))
    al  = float(np.mean((-d[:14]).clip(min=0)))
    for g, l in zip(d[:14].clip(min=0), (-d[:14]).clip(min=0)):
        pass
    for i in range(14, len(d)):
        ag = (ag*13 + d[i].clip(min=0)) / 14
        al = (al*13 + (-d[i]).clip(min=0)) / 14
        rs  = ag/al if al else 100
        rsi.append(round(100 - 100/(1+rs), 2))

    return {'times': times, 'sma20': sma(closes,20),
            'sma50': sma(closes,50), 'macd': macd, 'rsi': rsi}


def market_summary() -> list:
    return [get_quote(s) for s in STOCKS]
