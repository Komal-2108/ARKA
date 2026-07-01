import sqlite3
import os

DB_PATH = os.path.join(os.path.dirname(os.path.dirname(__file__)), 'solar_monitor.db')

def get_db_connection():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn

def init_db():
    """
    Initializes the SQLite database tables.
    """
    conn = get_db_connection()
    cursor = conn.cursor()
    
    # Check if 'source' column exists in telemetry, if not drop both tables to reset schema
    try:
        cursor.execute("SELECT source FROM telemetry LIMIT 1")
    except sqlite3.OperationalError:
        print("Schema update: Dropping old tables to add source column...")
        cursor.execute("DROP TABLE IF EXISTS telemetry")
        cursor.execute("DROP TABLE IF EXISTS events")

    # Telemetry table: stores resampled and cleaned time-series data
    cursor.execute('''
        CREATE TABLE IF NOT EXISTS telemetry (
            timestamp TEXT,
            source TEXT NOT NULL DEFAULT 'real',
            solexs_flux REAL NOT NULL,
            hel1os_cps REAL NOT NULL,
            solexs_clean REAL,
            hel1os_clean REAL,
            is_flare INTEGER DEFAULT 0,
            flare_class TEXT DEFAULT 'A',
            forecast_prob REAL DEFAULT 0.0,
            PRIMARY KEY (timestamp, source)
        )
    ''')
    
    # Events table: stores detected flare events/alerts
    cursor.execute('''
        CREATE TABLE IF NOT EXISTS events (
            event_id TEXT,
            source TEXT NOT NULL DEFAULT 'real',
            start_time TEXT NOT NULL,
            peak_time TEXT,
            end_time TEXT,
            peak_solexs REAL,
            peak_hel1os REAL,
            class TEXT,
            status TEXT,
            PRIMARY KEY (event_id, source)
        )
    ''')
    
    conn.commit()
    conn.close()
    print(f"Database initialized at: {DB_PATH}")

def save_telemetry(records: list, source: str = 'real'):
    """
    Saves a list of telemetry dicts into the database.
    """
    conn = get_db_connection()
    cursor = conn.cursor()
    
    for r in records:
        cursor.execute('''
            INSERT OR REPLACE INTO telemetry 
            (timestamp, source, solexs_flux, hel1os_cps, solexs_clean, hel1os_clean, is_flare, flare_class, forecast_prob)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        ''', (
            r['timestamp'],
            source,
            r['solexs_flux'], 
            r['hel1os_cps'],
            r.get('solexs_clean'),
            r.get('hel1os_clean'),
            1 if r.get('is_flare') else 0,
            r.get('flare_class', 'A'),
            r.get('forecast_prob', 0.0)
        ))
        
    conn.commit()
    conn.close()

def save_events(events: list, source: str = 'real'):
    """
    Saves a list of flare event dicts into the database.
    """
    conn = get_db_connection()
    cursor = conn.cursor()
    
    for ev in events:
        cursor.execute('''
            INSERT OR REPLACE INTO events
            (event_id, source, start_time, peak_time, end_time, peak_solexs, peak_hel1os, class, status)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        ''', (
            ev['event_id'],
            source,
            ev['start_time'],
            ev['peak_time'],
            ev['end_time'],
            ev['peak_solexs'],
            ev['peak_hel1os'],
            ev['class'],
            ev['status']
        ))
        
    conn.commit()
    conn.close()

def get_latest_telemetry(limit: int = 100, source: str = 'real'):
    """
    Retrieves the latest telemetry points.
    """
    conn = get_db_connection()
    cursor = conn.cursor()
    cursor.execute('''
        SELECT * FROM telemetry 
        WHERE source = ?
        ORDER BY timestamp DESC 
        LIMIT ?
    ''', (source, limit))
    rows = cursor.fetchall()
    conn.close()
    # Reverse so they are in chronological order
    return [dict(r) for r in reversed(rows)]

def get_all_events(source: str = 'real'):
    """
    Retrieves all recorded events.
    """
    conn = get_db_connection()
    cursor = conn.cursor()
    cursor.execute('SELECT * FROM events WHERE source = ? ORDER BY start_time DESC', (source,))
    rows = cursor.fetchall()
    conn.close()
    return [dict(r) for r in rows]

if __name__ == '__main__':
    init_db()
