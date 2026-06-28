# StockPulse — Real-Time Stock Market Dashboard

A full-stack real-time stock market dashboard with **live price streaming via WebSockets**, **professional candlestick charts**, **technical indicators**, a **portfolio tracker with P&L**, **price alerts**, and a **watchlist** — all inside a sleek dark-themed UI.

---

## Demo

![StockPulse Dashboard](https://i.imgur.com/placeholder.png)

> Fetches live data from Yahoo Finance via `yfinance`. Falls back to a realistic random-walk simulation if the API is unavailable.

---

## Features

### Live Market Data
- **WebSocket price stream** — prices update every 3 seconds without page refresh
- **Scrolling ticker tape** — all tracked stocks streaming across the top of the screen
- **Quote cards** — price, change, % change, day high/low, volume, market cap

### Candlestick Charting
- **Interactive OHLCV candlestick chart** using [Lightweight Charts](https://github.com/tradingview/lightweight-charts)
- **SMA 20 and SMA 50** overlaid on price chart
- **RSI (14)** panel below the main chart
- **MACD computation** available via API
- Period selector: 1M · 3M · 6M · 1Y
- Crosshair sync between price and RSI panels

### Portfolio Tracker
- **Buy / Sell** at market or custom price
- **Average cost basis** tracking per symbol
- **Unrealised P&L** in dollars and percentage, updating live
- Full transaction history log

### Watchlist
- Persistent watchlist in the sidebar
- Live price and % change updating in real time

### Price Alerts
- Set **ABOVE** or **BELOW** target price alerts per symbol
- Alert fires in real time via WebSocket and shows a toast notification on screen

### Dashboard
- Top gainer and top loser at a glance
- Most active stock by volume
- Market movers table
- Portfolio snapshot

---

## Tech Stack

| Layer | Technology |
|---|---|
| Backend | Python 3.10+, Flask 3.0 |
| Real-Time | Flask-SocketIO, WebSockets |
| Market Data | yfinance (Yahoo Finance) |
| Database | SQLite (portfolio persistence) |
| Frontend | Vanilla JS, HTML5, CSS3 |
| Charts | Lightweight Charts v4 (TradingView) |
| Indicators | NumPy (SMA, EMA, MACD, RSI — computed server-side) |

---

## Project Structure

```
stock-market-dashboard/
├── backend/
│   ├── app.py             # Flask + SocketIO server, REST endpoints, WS broadcaster
│   ├── market_data.py     # yfinance data fetching, simulation fallback, indicator computation
│   └── portfolio.py       # SQLite portfolio — buy/sell/holdings/alerts/watchlist
├── frontend/
│   ├── templates/
│   │   └── index.html     # Single-page app shell (5 views)
│   └── static/
│       ├── css/style.css  # Full dark theme (CSS variables, responsive)
│       └── js/app.js      # WebSocket client, chart rendering, all UI logic
├── data/                  # SQLite database lives here (auto-created)
├── run.py                 # Entry point
└── requirements.txt
```

---

## Setup and Running

### 1. Clone and install

```bash
git clone https://github.com/rajasuleman7/stock-market-dashboard.git
cd stock-market-dashboard
python3 -m venv venv
source venv/bin/activate    # Windows: venv\Scripts\activate
pip install -r requirements.txt
```

### 2. Run

```bash
python run.py
```

Open **http://localhost:5000**

---

## API Endpoints

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/market-summary` | Live quotes for all 10 tracked stocks |
| `GET` | `/api/quote/:symbol` | Single stock quote |
| `GET` | `/api/history/:symbol?period=3mo` | OHLCV candles + computed indicators |
| `GET` | `/api/search?q=AAPL` | Symbol/name search |
| `GET` | `/api/portfolio` | Holdings with live P&L |
| `POST` | `/api/portfolio/buy` | Execute a buy trade |
| `POST` | `/api/portfolio/sell` | Execute a sell trade |
| `GET` | `/api/portfolio/transactions` | Full transaction history |
| `GET` | `/api/watchlist` | Watchlist with live quotes |
| `POST` | `/api/watchlist` | Add symbol to watchlist |
| `POST` | `/api/alerts` | Set a price alert |

### WebSocket Events

| Event | Direction | Payload |
|---|---|---|
| `subscribe` | Client → Server | `{symbols: ["AAPL", "TSLA"]}` |
| `price_update` | Server → Client | Array of quote objects |
| `alerts_triggered` | Server → Client | Array of triggered alert objects |

---

## Technical Highlights

- **Server-side indicator computation** — SMA, EMA, MACD, RSI-14 all computed in NumPy for accuracy and speed
- **Realistic simulation fallback** — Geometric Brownian Motion-style random walk with per-symbol volatility when Yahoo Finance is unavailable
- **Background broadcaster thread** — a daemon thread runs independently, fetches prices, checks alerts, and emits WebSocket events to all connected clients
- **Per-client subscriptions** — clients can subscribe to specific symbols; the server tracks subscriptions per session ID and only sends relevant data
- **CSS variable design system** — entire dark theme controlled via 20 CSS variables; trivial to re-theme
- **Zero build step** — no React, no webpack, no bundler; pure HTML/CSS/JS loads in under 100ms

---

## Future Improvements

- Authentication so multiple users can have separate portfolios
- Historical P&L chart showing portfolio value over time
- Options chain viewer
- News feed per symbol via NewsAPI
- Deployed version on Railway or Render
