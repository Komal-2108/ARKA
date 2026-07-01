import os
import pickle
import pandas as pd
import numpy as np
from sklearn.model_selection import train_test_split
from sklearn.ensemble import RandomForestClassifier
from sklearn.metrics import classification_report, roc_auc_score

MODEL_PATH = os.path.join(os.path.dirname(__file__), 'flare_forecast_model.pkl')

def prepare_training_data(df: pd.DataFrame, horizon_minutes: int = 15, threshold_flux: float = 1.0e-6):
    """
    Creates target labels for forecasting:
    - Target is 1 if the maximum flux in the next `horizon_minutes` is >= `threshold_flux`
    - Returns features X and targets y
    """
    df = df.copy()
    df['timestamp'] = pd.to_datetime(df['timestamp'])
    df = df.sort_values('timestamp')
    
    # Calculate future max flux using a rolling window shifted backwards
    # e.g., for index i, look at flux from i+1 to i+horizon_minutes
    future_max_flux = df['solexs_flux'].shift(-horizon_minutes).rolling(window=horizon_minutes, min_periods=1).max()
    
    # Target: 1 if future max flux >= threshold, 0 otherwise
    df['target'] = (future_max_flux >= threshold_flux).astype(int)
    
    # Features list: exclude timestamps, index columns, and targets
    exclude_cols = ['timestamp', 'target', 'above_threshold', 'rapid_rise', 'is_flare', 'flare_class', 'solexs_flux', 'hel1os_cps']
    feature_cols = [col for col in df.columns if col not in exclude_cols and not col.endswith('_bg')]
    
    # Drop rows at the end where we cannot compute the target (NaNs from shifting)
    df_clean = df.dropna(subset=['target'])
    df_clean = df_clean.iloc[:-horizon_minutes]
    
    X = df_clean[feature_cols]
    y = df_clean['target']
    
    return X, y, feature_cols

def train_forecaster(df: pd.DataFrame, horizon_minutes: int = 15, threshold_flux: float = 1.0e-6) -> dict:
    """
    Trains a Random Forest classifier to forecast flares in the next `horizon_minutes`.
    Saves the model to disk.
    """
    print(f"Preparing data for forecasting training (horizon={horizon_minutes}m, threshold={threshold_flux:.1e})...")
    X, y, feature_cols = prepare_training_data(df, horizon_minutes, threshold_flux)
    
    # Verify we have enough classes to train
    if len(np.unique(y)) < 2:
        print("Warning: Only one class found in target labels. Flare events might be too rare or too frequent.")
        # Let's adjust threshold automatically to get some samples
        median_flux = df['solexs_flux'].median()
        print(f"Adjusting threshold automatically to median flux: {median_flux:.2e}")
        X, y, feature_cols = prepare_training_data(df, horizon_minutes, median_flux * 1.5)
        
        if len(np.unique(y)) < 2:
            raise ValueError("Cannot train model: insufficient target variation.")

    # Split into train and test
    X_train, X_test, y_train, y_test = train_test_split(X, y, test_size=0.3, shuffle=False)
    
    print(f"Training Random Forest on {len(X_train)} samples with {len(feature_cols)} features...")
    # Train model
    model = RandomForestClassifier(n_estimators=100, max_depth=8, random_state=42, class_weight='balanced')
    model.fit(X_train, y_train)
    
    # Evaluate
    preds = model.predict(X_test)
    probs = model.predict_proba(X_test)[:, 1]
    
    report = classification_report(y_test, preds, output_dict=True)
    try:
        auc = roc_auc_score(y_test, probs)
    except:
        auc = 0.5
        
    print(f"Training complete. Evaluation on test set:")
    print(f"  Precision (Class 1): {report.get('1', {}).get('precision', 0.0):.2f}")
    print(f"  Recall (Class 1): {report.get('1', {}).get('recall', 0.0):.2f}")
    print(f"  F1-Score (Class 1): {report.get('1', {}).get('f1-score', 0.0):.2f}")
    print(f"  ROC AUC Score: {auc:.2f}")
    
    # Save model and metadata
    model_data = {
        'model': model,
        'features': feature_cols,
        'horizon_minutes': horizon_minutes,
        'threshold_flux': threshold_flux,
        'metrics': {
            'precision': report.get('1', {}).get('precision', 0.0),
            'recall': report.get('1', {}).get('recall', 0.0),
            'f1': report.get('1', {}).get('f1-score', 0.0),
            'auc': auc
        }
    }
    
    with open(MODEL_PATH, 'wb') as f:
        pickle.dump(model_data, f)
        
    print(f"Model saved to {MODEL_PATH}")
    return model_data['metrics']

_LOADED_MODEL_DATA = None

def predict_flare_probability(df: pd.DataFrame) -> float:
    """
    Predicts the probability of a flare occurring in the next 15 minutes.
    If no trained model exists, falls back to a rule-based forecast using rate of change.
    """
    global _LOADED_MODEL_DATA
    
    if _LOADED_MODEL_DATA is None and os.path.exists(MODEL_PATH):
        try:
            with open(MODEL_PATH, 'rb') as f:
                _LOADED_MODEL_DATA = pickle.load(f)
        except Exception as e:
            print(f"Error loading model: {e}")
            
    if _LOADED_MODEL_DATA is not None:
        try:
            model = _LOADED_MODEL_DATA['model']
            feature_cols = _LOADED_MODEL_DATA['features']
            
            # Extract last row as features
            latest_row = df[feature_cols].iloc[-1:]
            
            # Predict probability
            prob = float(model.predict_proba(latest_row)[0][1])
            return prob
        except Exception as e:
            print(f"Error running model prediction, using rule-based fallback: {e}")
            
    # Rule-based fallback:
    # Look at recent rate of change and current flux levels
    latest = df.iloc[-1]
    solexs = latest['solexs_clean']
    
    # Rate of change over last 3 minutes
    diff = latest.get('solexs_diff_3', 0)
    pct_change = latest.get('solexs_pct_change_3', 0)
    
    # Baseline probability
    prob = 0.05
    
    # Increase probability if flux is rising or high
    if solexs > 5e-7:
        prob += 0.20
    if solexs > 1e-6:
        prob += 0.30
    if diff > 1e-7:
        prob += 0.25
    if pct_change > 0.5:
        prob += 0.15
        
    return min(prob, 0.99)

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
        
        # Train model
        metrics = train_forecaster(df_feat, horizon_minutes=15, threshold_flux=1.0e-6)
        
        # Test prediction
        prob = predict_flare_probability(df_feat)
        print(f"Test prediction probability for latest step: {prob * 100:.1f}%")
    else:
        print("Please generate sample data first.")
