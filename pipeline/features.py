import pandas as pd
import numpy as np

def engineer_features(df: pd.DataFrame) -> pd.DataFrame:
    """
    Computes features from preprocessed solar X-ray data:
    - Rolling means and standard deviations (5, 15, 30 min)
    - Rate of change (gradients) over 2, 5, and 10 minutes
    - Soft/Hard X-ray Ratio (SoLEXS / HEL1OS)
    - Lag features (5, 10, 15 minutes ago)
    """
    df = df.copy()
    
    # Ensure index is datetime for rolling operations if needed, but we can do index-based since it's resampled to 1min
    df['timestamp'] = pd.to_datetime(df['timestamp'])
    
    # Sort just in case
    df = df.sort_values('timestamp')
    
    # Core signals
    solexs = df['solexs_clean']
    hel1os = df['hel1os_clean']
    
    # 1. Rolling statistics
    for w in [5, 15, 30]:
        df[f'solexs_roll_mean_{w}'] = solexs.rolling(window=w, min_periods=1).mean()
        df[f'solexs_roll_std_{w}'] = solexs.rolling(window=w, min_periods=1).std().fillna(0)
        df[f'hel1os_roll_mean_{w}'] = hel1os.rolling(window=w, min_periods=1).mean()
        df[f'hel1os_roll_std_{w}'] = hel1os.rolling(window=w, min_periods=1).std().fillna(0)
        
    # 2. Rate of change (1-minute, 3-minute, 5-minute derivatives)
    for diff_len in [1, 3, 5]:
        df[f'solexs_diff_{diff_len}'] = solexs.diff(periods=diff_len).fillna(0)
        df[f'hel1os_diff_{diff_len}'] = hel1os.diff(periods=diff_len).fillna(0)
        
        # Percentage rate of change (avoid division by zero)
        df[f'solexs_pct_change_{diff_len}'] = (df[f'solexs_diff_{diff_len}'] / (solexs.shift(diff_len) + 1e-9)).fillna(0)
        df[f'hel1os_pct_change_{diff_len}'] = (df[f'hel1os_diff_{diff_len}'] / (hel1os.shift(diff_len) + 1e-5)).fillna(0)

    # 3. Soft/Hard X-ray ratio (SoLEXS flux / HEL1OS cps)
    # A precursor indicator: during the initial phase of a flare, the hard X-ray counts spike 
    # rapidly before soft X-rays, making the ratio shift.
    # Add a small epsilon to avoid division by zero
    df['solexs_hel1os_ratio'] = df['solexs_clean'] / (df['hel1os_clean'] + 1e-6)
    
    # Smooth ratio
    df['solexs_hel1os_ratio_smooth'] = df['solexs_hel1os_ratio'].rolling(window=5, min_periods=1).mean()
    
    # 4. Lag features (to predict the future using past values)
    for lag in [5, 10, 15, 30]:
        df[f'solexs_lag_{lag}'] = solexs.shift(periods=lag).fillna(0)
        df[f'hel1os_lag_{lag}'] = hel1os.shift(periods=lag).fillna(0)
        df[f'ratio_lag_{lag}'] = df['solexs_hel1os_ratio_smooth'].shift(periods=lag).fillna(0)

    # Convert timestamps back to string for consistency
    df['timestamp'] = df['timestamp'].dt.strftime('%Y-%m-%d %H:%M:%S')

    return df

if __name__ == '__main__':
    # Test script locally
    import os
    from pipeline.preprocessing import preprocess_solar_data
    sample_path = 'data/sample_solar_data.csv'
    if os.path.exists(sample_path):
        df_raw = pd.read_csv(sample_path)
        df_clean = preprocess_solar_data(df_raw)
        df_feat = engineer_features(df_clean)
        print(f"Engineered features dataset. Shape: {df_feat.shape}")
        print(f"First few columns: {list(df_feat.columns)[:15]}")
        print(f"Ratio metrics head:\n{df_feat[['timestamp', 'solexs_clean', 'hel1os_clean', 'solexs_hel1os_ratio']].head()}")
    else:
        print("Please generate sample data first.")
