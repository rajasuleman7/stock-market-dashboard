"""Entry point — run from the project root."""
import sys, os
sys.path.insert(0, os.path.join(os.path.dirname(__file__), 'backend'))

from backend.app import app, socketio, start_broadcaster

if __name__ == '__main__':
    start_broadcaster()
    print("\n  StockPulse is running at http://localhost:5000\n")
    socketio.run(app, host='0.0.0.0', port=5000,
                 debug=False, allow_unsafe_werkzeug=True)
