import pandas as pd
import numpy as np

def preprocess_solar_data(df: pd.DataFrame) -> pd.DataFrame:
    """
    Cleans and prepares the raw time-series dataframe:
    - Converts timestamp to datetime and sets as index
    - Resamples to a uniform 1-minute frequency
    - Interpolates missing values
    - Smooths noise using a rolling median/mean filter
    """
    df = df.copy()
    
    # Ensure datetime format and sorting
    df['timestamp'] = pd.to_datetime(df['timestamp'])
    df = df.sort_values('timestamp')
    df = df.set_index('timestamp')
    
    # Resample to strict 1-minute intervals to handle gaps
    df_resampled = df.resample('1min').mean()
    
    # Interpolate gaps
    df_resampled['solexs_flux'] = df_resampled['solexs_flux'].interpolate(method='linear')
    df_resampled['hel1os_cps'] = df_resampled['hel1os_cps'].interpolate(method='linear')
    
    # Forward-fill / backward-fill any remaining NaNs
    df_resampled = df_resampled.ffill().bfill()
    
    # Smooth signals to eliminate instrument noise/transient spikes
    # Using window size 5 (5 minutes)
    df_resampled['solexs_smooth'] = df_resampled['solexs_flux'].rolling(window=5, min_periods=1, center=True).mean()
    df_resampled['hel1os_smooth'] = df_resampled['hel1os_cps'].rolling(window=5, min_periods=1, center=True).mean()
    
    # Subtract background (estimate using a long rolling minimum - e.g., 2 hours)
    df_resampled['solexs_bg'] = df_resampled['solexs_smooth'].rolling(window=120, min_periods=1, center=False).min()
    df_resampled['hel1os_bg'] = df_resampled['hel1os_smooth'].rolling(window=120, min_periods=1, center=False).min()
    
    # Background-subtracted signals
    df_resampled['solexs_clean'] = np.clip(df_resampled['solexs_smooth'] - df_resampled['solexs_bg'], 1e-9, None)
    df_resampled['hel1os_clean'] = np.clip(df_resampled['hel1os_smooth'] - df_resampled['hel1os_bg'], 0, None)
    
    return df_resampled.reset_index()

if __name__ == '__main__':
    # Test script locally
    import os
    sample_path = 'data/sample_solar_data.csv'
    if os.path.exists(sample_path):
        df_raw = pd.read_csv(sample_path)
        df_clean = preprocess_solar_data(df_raw)
        print(f"Preprocessed dataset. Shape: {df_clean.shape}")
        print(f"Columns: {list(df_clean.columns)}")
        print(f"Head:\n{df_clean[['timestamp', 'solexs_flux', 'solexs_clean', 'hel1os_cps', 'hel1os_clean']].head()}")
    else:
        print("Please run data/synthetic.py or data/ingest.py first to generate sample data.")
