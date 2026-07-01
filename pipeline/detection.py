import pandas as pd
import numpy as np

def classify_flux(flux: float) -> str:
    """
    Classifies a soft X-ray flux value according to standard GOES classes:
    - X-Class (Severe): >= 1.0e-4 W/m^2
    - M-Class (Moderate): 1.0e-5 to < 1.0e-4 W/m^2
    - C-Class (Minor): 1.0e-6 to < 1.0e-5 W/m^2
    - B-Class (Micro): 1.0e-7 to < 1.0e-6 W/m^2
    - A-Class (Background): < 1.0e-7 W/m^2
    """
    if flux >= 1.0e-4:
        return 'X'
    elif flux >= 1.0e-5:
        return 'M'
    elif flux >= 1.0e-6:
        return 'C'
    elif flux >= 1.0e-7:
        return 'B'
    else:
        return 'A'

def detect_ongoing_flares(df: pd.DataFrame, threshold_class: str = 'C') -> tuple:
    """
    Annotates the dataframe with nowcast detection states:
    - is_flare: True if flux is above the threshold and rising or peaking
    - flare_class: Current GOES class (A, B, C, M, X)
    
    Also identifies discrete event periods and returns a list of dictionaries.
    """
    df = df.copy()
    
    # Classify every timestamp
    df['flare_class'] = df['solexs_flux'].apply(classify_flux)
    
    # We define a flare event window if the class is >= threshold_class
    # For nowcasting, a threshold of C-class (1e-6 W/m^2) or B-class (1e-7 W/m^2) is typical
    class_order = {'A': 0, 'B': 1, 'C': 2, 'M': 3, 'X': 4}
    threshold_val = class_order.get(threshold_class, 2)
    
    df['above_threshold'] = df['flare_class'].apply(lambda x: class_order.get(x, 0) >= threshold_val)
    
    # Dynamic detection: also flag based on rapid rate-of-change (delta > 2e-7 W/m^2 in 3 mins)
    df['rapid_rise'] = df['solexs_clean'].diff(3).fillna(0) > 3e-7
    
    df['is_flare'] = df['above_threshold'] | df['rapid_rise']
    
    # Extract discrete events
    events = []
    in_event = False
    event_start = None
    event_peak_flux = 0.0
    event_peak_time = None
    event_peak_hel1os = 0.0
    
    for idx, row in df.iterrows():
        is_active = row['is_flare']
        
        if is_active and not in_event:
            # Event starts
            in_event = True
            event_start = row['timestamp']
            event_peak_flux = row['solexs_flux']
            event_peak_time = row['timestamp']
            event_peak_hel1os = row['hel1os_cps']
        elif is_active and in_event:
            # Event continues, update peak if current flux is higher
            if row['solexs_flux'] > event_peak_flux:
                event_peak_flux = row['solexs_flux']
                event_peak_time = row['timestamp']
            if row['hel1os_cps'] > event_peak_hel1os:
                event_peak_hel1os = row['hel1os_cps']
        elif not is_active and in_event:
            # Event ends
            in_event = False
            event_end = row['timestamp']
            final_class = classify_flux(event_peak_flux)
            
            # Save event if it reached at least the target class
            if class_order.get(final_class, 0) >= threshold_val:
                events.append({
                    "event_id": f"EV-{pd.to_datetime(event_start).strftime('%Y%m%d')}-{len(events)+1:03d}",
                    "start_time": event_start,
                    "peak_time": event_peak_time,
                    "end_time": event_end,
                    "peak_solexs": float(event_peak_flux),
                    "peak_hel1os": float(event_peak_hel1os),
                    "class": final_class,
                    "status": "Confirmed"
                })
                
    # If a flare is ongoing at the end of the dataframe
    if in_event:
        final_class = classify_flux(event_peak_flux)
        events.append({
            "event_id": f"EV-{pd.to_datetime(event_start).strftime('%Y%m%d')}-{len(events)+1:03d}",
            "start_time": event_start,
            "peak_time": event_peak_time,
            "end_time": df['timestamp'].iloc[-1],
            "peak_solexs": float(event_peak_flux),
            "peak_hel1os": float(event_peak_hel1os),
            "class": final_class,
            "status": "Ongoing"
        })
        
    return df, events

if __name__ == '__main__':
    # Test script locally
    import os
    from pipeline.preprocessing import preprocess_solar_data
    from pipeline.features import engineer_features
    
    sample_path = 'data/sample_solar_data.csv'
    if os.path.exists(sample_path):
        df_raw = pd.read_csv(sample_path)
        df_clean = preprocess_solar_data(df_raw)
        df_feat = engineer_features(df_clean)
        df_detect, events = detect_ongoing_flares(df_feat, threshold_class='B')
        
        print(f"Executed detection. Found {len(events)} events.")
        for ev in events:
            print(f"  Event {ev['event_id']}: Class {ev['class']} (Start: {ev['start_time']} | Peak: {ev['peak_time']} | Status: {ev['status']})")
    else:
        print("Please generate sample data first.")
