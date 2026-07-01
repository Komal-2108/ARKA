import os
import argparse
import numpy as np
import pandas as pd
from datetime import datetime, timedelta

class SolarDataGenerator:
    def __init__(self, seed=None):
        if seed is not None:
            np.random.seed(seed)
        
        # Physical baselines
        # SoLEXS (Soft X-ray flux in W/m^2)
        self.solexs_bg = 1.0e-7  # Base background level
        self.solexs_noise_std = 1.0e-8
        
        # HEL1OS (Hard X-ray counts per second - cps)
        self.hel1os_bg = 25.0
        self.hel1os_noise_std = 2.0
        
        # Flare class thresholds (Soft X-ray flux peak in W/m^2)
        self.flare_classes = {
            'A': (1.0e-8, 1.0e-7),
            'B': (1.0e-7, 1.0e-6),
            'C': (1.0e-6, 1.0e-5),
            'M': (1.0e-5, 1.0e-4),
            'X': (1.0e-4, 1.0e-3)
        }

    def generate_history(self, duration_hours=24, resolution_minutes=1, num_flares=3):
        """
        Generates historical time-series data containing background noise and realistic solar flares.
        """
        end_time = datetime.utcnow()
        start_time = end_time - timedelta(hours=duration_hours)
        total_steps = int((duration_hours * 60) / resolution_minutes)
        
        timestamps = [start_time + timedelta(minutes=i * resolution_minutes) for i in range(total_steps)]
        
        # Initialize background signals
        solexs_flux = self.solexs_bg + np.abs(np.random.normal(0, self.solexs_noise_std, total_steps))
        hel1os_cps = self.hel1os_bg + np.random.normal(0, self.hel1os_noise_std, total_steps)
        hel1os_cps = np.clip(hel1os_cps, 0, None)  # CPS cannot be negative
        
        # Keep track of events
        events = []
        
        # Generate random flare events
        if num_flares > 0:
            # Distribute flares across the time series
            flare_start_indices = sorted(np.random.choice(range(50, total_steps - 100), num_flares, replace=False))
            
            for i, start_idx in enumerate(flare_start_indices):
                # Choose a flare class randomly with weights (smaller flares are more common)
                flare_class = np.random.choice(['B', 'C', 'M', 'X'], p=[0.5, 0.35, 0.12, 0.03])
                min_peak, max_peak = self.flare_classes[flare_class]
                peak_flux = np.exp(np.random.uniform(np.log(min_peak), np.log(max_peak)))
                
                # Rise phase duration (minutes)
                rise_time = np.random.randint(5, 15)
                # Decay phase duration (minutes)
                decay_time = np.random.randint(15, 60)
                
                # Indexes
                peak_idx = start_idx + rise_time
                end_idx = peak_idx + decay_time
                
                if end_idx >= total_steps:
                    end_idx = total_steps - 1
                
                # Event log metadata
                events.append({
                    "event_id": f"EV-{timestamps[start_idx].strftime('%Y%m%d')}-{i:03d}",
                    "start_time": timestamps[start_idx].isoformat(),
                    "peak_time": timestamps[peak_idx].isoformat(),
                    "end_time": timestamps[end_idx].isoformat(),
                    "class": flare_class,
                    "peak_flux": peak_flux
                })
                
                # Model the rise phase: linear/exponential rise
                for j in range(start_idx, peak_idx + 1):
                    t_frac = (j - start_idx) / rise_time
                    # Soft X-ray rise
                    rise_val = self.solexs_bg + (peak_flux - self.solexs_bg) * (t_frac ** 2)
                    solexs_flux[j] = rise_val + np.random.normal(0, self.solexs_noise_std)
                    
                    # Hard X-ray counts rise (hard X-rays spike and peak slightly faster)
                    # HEL1OS peak is proportional to flare class magnitude
                    hel1os_peak = self.hel1os_bg + (peak_flux / 1e-6) * 15.0 * np.random.uniform(0.8, 1.2)
                    hel_rise_val = self.hel1os_bg + (hel1os_peak - self.hel1os_bg) * (t_frac ** 1.5)
                    hel1os_cps[j] = hel_rise_val + np.random.normal(0, self.hel1os_noise_std)
                
                # Model the decay phase: exponential decay
                decay_factor_solexs = np.log(100) / decay_time  # Decay to 1% after decay_time
                decay_factor_hel1os = np.log(200) / (decay_time * 0.7)  # Hard X-rays decay faster
                
                for j in range(peak_idx + 1, end_idx + 1):
                    t_decay = j - peak_idx
                    # Soft X-ray decay
                    decay_val = self.solexs_bg + (solexs_flux[peak_idx] - self.solexs_bg) * np.exp(-decay_factor_solexs * t_decay)
                    solexs_flux[j] = decay_val + np.random.normal(0, self.solexs_noise_std)
                    
                    # Hard X-ray decay
                    hel_decay_val = self.hel1os_bg + (hel1os_cps[peak_idx] - self.hel1os_bg) * np.exp(-decay_factor_hel1os * t_decay)
                    hel1os_cps[j] = hel_decay_val + np.random.normal(0, self.hel1os_noise_std)
                    
        # Construct DataFrame
        df = pd.DataFrame({
            'timestamp': [t.strftime('%Y-%m-%d %H:%M:%S') for t in timestamps],
            'solexs_flux': solexs_flux,
            'hel1os_cps': np.clip(hel1os_cps, 0, None)
        })
        
        # Ensure correct datatypes
        df['solexs_flux'] = df['solexs_flux'].astype(float)
        df['hel1os_cps'] = df['hel1os_cps'].astype(float)
        
        return df, events

if __name__ == '__main__':
    parser = argparse.ArgumentParser(description="Aditya-L1 Solar Flare Synthetic Data Generator")
    parser.add_argument('--hours', type=int, default=24, help="Duration of generated history in hours")
    parser.add_argument('--flares', type=int, default=3, help="Number of simulated flares")
    parser.add_argument('--output', type=str, default='data/sample_solar_data.csv', help="Output CSV path")
    args = parser.parse_args()
    
    # Ensure data directory exists
    os.makedirs(os.path.dirname(args.output), exist_ok=True)
    
    generator = SolarDataGenerator(seed=42)
    print(f"Generating {args.hours} hours of synthetic solar telemetry with {args.flares} flares...")
    df, events = generator.generate_history(duration_hours=args.hours, num_flares=args.flares)
    
    df.to_csv(args.output, index=False)
    print(f"Saved synthetic dataset to: {args.output}")
    print(f"Total records: {len(df)}")
    print(f"Simulated events: {len(events)}")
    for ev in events:
        print(f"  - {ev['event_id']}: Class {ev['class']} (Start: {ev['start_time']} | Peak: {ev['peak_time']})")
