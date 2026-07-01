import argparse
import requests
import json
import pandas as pd
import numpy as np
import time
from datetime import datetime

NOAA_XRAY_URL = "https://services.swpc.noaa.gov/json/goes/primary/xrays-6-hour.json"

_NOAA_CACHE = {}
CACHE_TTL = 60  # 60 seconds

def fetch_and_align_noaa_data(url=None, duration_hours: int = 168, bypass_cache: bool = False):
    """
    Fetches real-time GOES X-ray data from NOAA SWPC, aligns the soft and hard X-ray channels,
    and returns a clean, aligned pandas DataFrame, limited to duration_hours.
    """
    global _NOAA_CACHE
    if url is None:
        if duration_hours > 6:
            url = "https://services.swpc.noaa.gov/json/goes/primary/xrays-7-day.json"
        else:
            url = NOAA_XRAY_URL

    now = time.time()
    if not bypass_cache and url in _NOAA_CACHE:
        cache_time, cached_df = _NOAA_CACHE[url]
        if now - cache_time < CACHE_TTL:
            print(f"Returning cached NOAA data for {url} (age: {now - cache_time:.1f}s)")
            return cached_df.copy()

    print(f"Fetching real-time NOAA GOES XRS data from: {url}")
    try:
        res = requests.get(url, headers={'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)'}, timeout=10)
        res.raise_for_status()
        raw_data = res.json()
    except Exception as e:
        print(f"Error fetching NOAA data: {e}")
        return None

    df_raw = pd.DataFrame(raw_data)
    if df_raw.empty:
        print("Received empty dataset from NOAA.")
        return None

    # Filter out columns we need and convert types
    df_raw['time_tag'] = pd.to_datetime(df_raw['time_tag'])
    df_raw['flux'] = df_raw['flux'].astype(float)

    # Separate channels
    # 0.1-0.8nm is the long channel (Soft X-rays) -> SoLEXS analog
    # 0.05-0.4nm is the short channel (Hard X-rays) -> HEL1OS analog
    df_soft = df_raw[df_raw['energy'] == '0.1-0.8nm'][['time_tag', 'flux']].rename(columns={'flux': 'solexs_flux'})
    df_hard = df_raw[df_raw['energy'] == '0.05-0.4nm'][['time_tag', 'flux']].rename(columns={'flux': 'hard_flux'})

    # Merge on timestamp
    df_aligned = pd.merge(df_soft, df_hard, on='time_tag', how='outer').sort_values('time_tag')

    # Interpolate missing values in case of misaligned times
    df_aligned['solexs_flux'] = df_aligned['solexs_flux'].interpolate(method='linear').ffill().bfill()
    df_aligned['hard_flux'] = df_aligned['hard_flux'].interpolate(method='linear').ffill().bfill()

    # Rename timestamp column
    df_aligned = df_aligned.rename(columns={'time_tag': 'timestamp'})
    df_aligned['timestamp'] = df_aligned['timestamp'].dt.strftime('%Y-%m-%d %H:%M:%S')

    # Scale hard_flux (W/m^2) to HEL1OS cps (counts per second) analog
    # Background for HEL1OS is ~25 cps. Standard background hard_flux is ~1e-8 W/m^2.
    # We can multiply hard_flux by 2.5e9 to get cps analog, adding base background.
    df_aligned['hel1os_cps'] = 25.0 + (df_aligned['hard_flux'] * 2.5e9)
    
    # Drop intermediate hard_flux column
    df_aligned = df_aligned.drop(columns=['hard_flux'])

    # Crop to requested duration (cadence is 1-minute, so 60 rows per hour)
    total_rows_needed = duration_hours * 60
    if len(df_aligned) > total_rows_needed:
        df_aligned = df_aligned.iloc[-total_rows_needed:]

    _NOAA_CACHE[url] = (now, df_aligned.copy())
    return df_aligned

if __name__ == '__main__':
    parser = argparse.ArgumentParser(description="NOAA GOES XRS Ingestion & Alignment Script")
    parser.add_argument('--output', type=str, default='data/sample_solar_data.csv', help="Output CSV path")
    args = parser.parse_args()

    df = fetch_and_align_noaa_data()
    if df is not None:
        df.to_csv(args.output, index=False)
        print(f"Successfully ingested and aligned real NOAA GOES data.")
        print(f"Saved to: {args.output}")
        print(f"Total rows: {len(df)}")
        print(f"Time range: {df['timestamp'].iloc[0]} to {df['timestamp'].iloc[-1]}")
        print(f"Current SoLEXS flux analog: {df['solexs_flux'].iloc[-1]:.3e} W/m^2")
        print(f"Current HEL1OS cps analog: {df['hel1os_cps'].iloc[-1]:.2f} cps")
    else:
        print("Ingestion failed. Please check internet connection or API endpoint.")
