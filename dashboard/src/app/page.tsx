"use client";

import React, { useState, useEffect, useRef } from 'react';
import {
  Activity,
  Flame,
  Clock,
  ShieldAlert,
  ShieldCheck,
  Cpu,
  Zap,
  BarChart3,
  List,
  LayoutDashboard,
  Download,
  Search,
  AlertTriangle,
  CheckSquare,
  Volume2,
  VolumeX,
  ChevronLeft,
  ChevronRight,
  TrendingUp,
  TrendingDown,
  Minus,
  Calendar,
  Globe,
  ArrowUpRight,
  CheckCircle2
} from 'lucide-react';
import {
  Chart,
  LineController,
  LineElement,
  PointElement,
  LinearScale,
  CategoryScale,
  Title,
  Tooltip,
  Legend,
  Filler,
  BarController,
  BarElement,
  DoughnutController,
  ArcElement,
} from 'chart.js';

// Register Chart.js components
Chart.register(
  LineController,
  LineElement,
  PointElement,
  LinearScale,
  CategoryScale,
  Title,
  Tooltip,
  Legend,
  Filler,
  BarController,
  BarElement,
  DoughnutController,
  ArcElement
);

// Constants
const TELEMETRY_LENGTH = 20;

export default function Home() {
  // App state
  const [loading, setLoading] = useState(true);
  const [loadingProgress, setLoadingProgress] = useState(0);
  const [loadingStatus, setLoadingStatus] = useState('Establishing L1 telemetry stream...');
  const [activeTab, setActiveTab] = useState('dashboard');
  const [simulationActive, setSimulationActive] = useState(true);
  const [apiMode, setApiMode] = useState(false); // false = simulation, true = live API
  const [apiStatus, setApiStatus] = useState<'idle' | 'connected' | 'error'>('idle');
  const [alertOpen, setAlertOpen] = useState(false);
  const [soundMuted, setSoundMuted] = useState(false);
  const [refetchTrigger, setRefetchTrigger] = useState(0);
  const [isIngesting, setIsIngesting] = useState(false);
  const [lastSyncedTime, setLastSyncedTime] = useState<string>('N/A');

  // Deterministic statistics helper to vary mock and API stats based on event ID
  const getDeterministicStats = (eventId: string, flareClass: string) => {
    let hash = 0;
    const cleanId = eventId || "EV-MOCK-000";
    for (let i = 0; i < cleanId.length; i++) {
      hash = cleanId.charCodeAt(i) + ((hash << 5) - hash);
    }
    hash = Math.abs(hash);

    let probabilityVal = "68%";
    let leadTime = "12 min";
    let confidence = "89%";

    if (flareClass.startsWith('X')) {
      probabilityVal = `${92 + (hash % 8)}%`;
      leadTime = `${20 + (hash % 10)} min`;
      confidence = `${95 + (hash % 5)}%`;
    } else if (flareClass.startsWith('M')) {
      probabilityVal = `${80 + (hash % 10)}%`;
      leadTime = `${14 + (hash % 7)} min`;
      confidence = `${90 + (hash % 6)}%`;
    } else if (flareClass.startsWith('C')) {
      probabilityVal = `${60 + (hash % 15)}%`;
      leadTime = `${9 + (hash % 6)} min`;
      confidence = `${82 + (hash % 8)}%`;
    } else if (flareClass.startsWith('B')) {
      probabilityVal = `${30 + (hash % 20)}%`;
      leadTime = `${5 + (hash % 4)} min`;
      confidence = `${70 + (hash % 10)}%`;
    } else {
      probabilityVal = `${5 + (hash % 15)}%`;
      leadTime = "--";
      confidence = `${60 + (hash % 10)}%`;
    }

    return { probabilityVal, leadTime, confidence };
  };

  // Date and Time
  const [currentTime, setCurrentTime] = useState('');
  const [currentDate, setCurrentDate] = useState('');
  
  // Live Telemetry states
  const [solexsFlux, setSolexsFlux] = useState(1.45e-6);
  const [hel1osFlux, setHel1osFlux] = useState(42);
  const [solexsTrend, setSolexsTrend] = useState<'RISING' | 'FALLING' | 'STEADY' | 'PEAKING'>('RISING');
  const [hel1osTrend, setHel1osTrend] = useState<'RISING' | 'FALLING' | 'STEADY' | 'BURSTING'>('STEADY');
  
  // Forecast metrics state
  const [forecastProb, setForecastProb] = useState(0.91);
  const [forecastClass, setForecastClass] = useState('M-Class');
  const [forecastLeadTime, setForecastLeadTime] = useState('18 Minutes');
  const [forecastConfidence, setForecastConfidence] = useState('94%');
  const [updateCounter, setUpdateCounter] = useState(0);

  // Catalogue and Analytics state
  const [catalogueData, setCatalogueData] = useState<any[]>([]);
  const [filteredCatalogue, setFilteredCatalogue] = useState<any[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [classFilter, setClassFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');

  // Dynamic metrics state for Analytics & Dashboard
  const [todayForecastsCount, setTodayForecastsCount] = useState(14);
  const [weeklyFlaresCount, setWeeklyFlaresCount] = useState(68);
  const [monthlyFlaresCount, setMonthlyFlaresCount] = useState(284);
  const [successfulAlertsCount, setSuccessfulAlertsCount] = useState(12);

  // Refs
  const audioCtxRef = useRef<AudioContext | null>(null);
  const alarmIntervalRef = useRef<NodeJS.Timeout | null>(null);
  const updateIntervalRef = useRef<NodeJS.Timeout | null>(null);
  const latestTimestampRef = useRef<string | null>(null);
  const lastAcknowledgedTimeRef = useRef<string | null>(null);
  
  // Chart Canvas Refs
  const chartSolexsRef = useRef<HTMLCanvasElement | null>(null);
  const chartHel1osRef = useRef<HTMLCanvasElement | null>(null);
  const chartDailyPredRef = useRef<HTMLCanvasElement | null>(null);
  const chartClassDistRef = useRef<HTMLCanvasElement | null>(null);
  const chartHistTimelineRef = useRef<HTMLCanvasElement | null>(null);

  // Chart Instance Refs
  const solexsChartInstance = useRef<Chart | null>(null);
  const hel1osChartInstance = useRef<Chart | null>(null);
  const dailyPredChartInstance = useRef<Chart | null>(null);
  const classDistChartInstance = useRef<Chart | null>(null);
  const histTimelineChartInstance = useRef<Chart | null>(null);

  // Buffer lists for charts
  const solexsDataBuffer = useRef<number[]>([]);
  const hel1osDataBuffer = useRef<number[]>([]);
  const timeLabelsBuffer = useRef<string[]>([]);

  // 1. Initialize data buffers
  useEffect(() => {
    // Generate initial baseline data
    const initialSolexs = Array.from({ length: TELEMETRY_LENGTH }, (_, i) => {
      const progress = i / TELEMETRY_LENGTH;
      const baseline = 1.2e-6 + Math.random() * 0.2e-6;
      const spike = progress > 0.7 ? (progress - 0.7) * 8.0e-6 : 0;
      return baseline + spike;
    });
    
    const initialHel1os = Array.from({ length: TELEMETRY_LENGTH }, (_, i) => {
      const progress = i / TELEMETRY_LENGTH;
      const baseline = 30 + Math.floor(Math.random() * 15);
      const spike = progress > 0.7 ? Math.floor((progress - 0.7) * 200) : 0;
      return baseline + spike;
    });

    const initialLabels = Array.from({ length: TELEMETRY_LENGTH }, (_, i) => {
      const d = new Date();
      d.setSeconds(d.getSeconds() - (TELEMETRY_LENGTH - i) * 2);
      return d.toTimeString().split(' ')[0].substring(3, 8); // MM:SS
    });

    solexsDataBuffer.current = initialSolexs;
    hel1osDataBuffer.current = initialHel1os;
    timeLabelsBuffer.current = initialLabels;

    // Set initial values
    setSolexsFlux(initialSolexs[initialSolexs.length - 1]);
    setHel1osFlux(initialHel1os[initialHel1os.length - 1]);

    // Initial static catalogue data
    const initialCatalogue = [
      { id: 'EV-2026-442', time: '2026-07-01 11:30', class: 'M-Class', prob: '91%', lead: '18 min', conf: '94%', status: 'Issued', sensors: 'SoLEXS & HEL1OS' },
      { id: 'EV-2026-441', time: '2026-07-01 07:12', class: 'C-Class', prob: '68%', lead: '12 min', conf: '89%', status: 'Confirmed', sensors: 'SoLEXS' },
      { id: 'EV-2026-440', time: '2026-06-30 22:15', class: 'X-Class', prob: '95%', lead: '26 min', conf: '97%', status: 'Confirmed', sensors: 'SoLEXS & HEL1OS' },
      { id: 'EV-2026-439', time: '2026-06-30 14:04', class: 'B-Class', prob: '45%', lead: '8 min', conf: '91%', status: 'Confirmed', sensors: 'SoLEXS' },
      { id: 'EV-2026-438', time: '2026-06-29 19:48', class: 'M-Class', prob: '82%', lead: '15 min', conf: '93%', status: 'Confirmed', sensors: 'SoLEXS & HEL1OS' },
      { id: 'EV-2026-437', time: '2026-06-29 08:33', class: 'C-Class', prob: '71%', lead: '11 min', conf: '84%', status: 'False Alarm', sensors: 'SoLEXS' },
      { id: 'EV-2026-436', time: '2026-06-28 12:56', class: 'M-Class', prob: '88%', lead: '20 min', conf: '95%', status: 'Confirmed', sensors: 'SoLEXS & HEL1OS' },
      { id: 'EV-2026-435', time: '2026-06-27 16:11', class: 'B-Class', prob: '30%', lead: '5 min', conf: '76%', status: 'Candidate', sensors: 'HEL1OS' },
      { id: 'EV-2026-434', time: '2026-06-27 02:40', class: 'X-Class', prob: '98%', lead: '35 min', conf: '99%', status: 'Confirmed', sensors: 'SoLEXS & HEL1OS' },
      { id: 'EV-2026-433', time: '2026-06-26 18:22', class: 'C-Class', prob: '55%', lead: '10 min', conf: '82%', status: 'Confirmed', sensors: 'SoLEXS' },
      { id: 'EV-2026-432', time: '2026-06-25 21:05', class: 'B-Class', prob: '40%', lead: '9 min', conf: '87%', status: 'Confirmed', sensors: 'SoLEXS' },
      { id: 'EV-2026-431', time: '2026-06-25 09:14', class: 'M-Class', prob: '78%', lead: '14 min', conf: '91%', status: 'Confirmed', sensors: 'SoLEXS & HEL1OS' }
    ];
    setCatalogueData(initialCatalogue);
    setFilteredCatalogue(initialCatalogue);
  }, []);

  // 2. Loading screen simulation
  useEffect(() => {
    const loadingSteps = [
      { progress: 10, text: 'Establishing L1 Halo Orbit telemetry link...' },
      { progress: 30, text: 'Connecting to Aditya-L1 SoLEXS sensor grid...' },
      { progress: 55, text: 'Calibrating HEL1OS Hard X-ray spectrometer...' },
      { progress: 78, text: 'Syncing DeepNeural-X solar flare forecast cores...' },
      { progress: 95, text: 'Compiling pre-event telemetry buffers...' },
      { progress: 100, text: 'Telemetry Link Secure. Mission Dashboard Ready.' }
    ];

    let stepIdx = 0;
    const runLoading = () => {
      if (stepIdx < loadingSteps.length) {
        const step = loadingSteps[stepIdx];
        setLoadingProgress(step.progress);
        setLoadingStatus(step.text);
        stepIdx++;
        setTimeout(runLoading, 400 + Math.random() * 400);
      } else {
        setTimeout(() => {
          setLoading(false);
          // Initial trigger warning for showcase effect
          setAlertOpen(true);
        }, 600);
      }
    };

    runLoading();
  }, []);

  // 3. Clock update
  useEffect(() => {
    const updateClock = () => {
      const now = new Date();
      const dateOptions: Intl.DateTimeFormatOptions = { day: '2-digit', month: 'short', year: 'numeric' };
      setCurrentDate(now.toLocaleDateString('en-GB', dateOptions).toUpperCase());
      setCurrentTime(now.toTimeString().split(' ')[0]);
    };
    const timer = setInterval(updateClock, 1000);
    updateClock();
    return () => clearInterval(timer);
  }, []);

  // 4. Alarm sound synthesizer
  const playWarningAlarm = () => {
    if (soundMuted) return;
    try {
      if (!audioCtxRef.current) {
        audioCtxRef.current = new (window.AudioContext || (window as any).webkitAudioContext)();
      }
      const audioCtx = audioCtxRef.current;
      if (audioCtx.state === 'suspended') {
        audioCtx.resume();
      }

      const playTone = (freq: number, duration: number, type: OscillatorType = 'sine', gainVal = 0.08) => {
        const osc = audioCtx.createOscillator();
        const gainNode = audioCtx.createGain();
        
        osc.type = type;
        osc.frequency.setValueAtTime(freq, audioCtx.currentTime);
        
        gainNode.gain.setValueAtTime(gainVal, audioCtx.currentTime);
        gainNode.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + duration - 0.05);
        
        osc.connect(gainNode);
        gainNode.connect(audioCtx.destination);
        
        osc.start();
        osc.stop(audioCtx.currentTime + duration);
      };

      // Play warning sequence: high-low beeps
      playTone(880, 0.25, 'sine', 0.08); // high A
      setTimeout(() => playTone(660, 0.25, 'sine', 0.08), 120); // lower E
      
      setTimeout(() => {
        playTone(880, 0.25, 'sine', 0.08);
        setTimeout(() => playTone(660, 0.25, 'sine', 0.08), 120);
      }, 400);

    } catch (e) {
      console.warn('Audio Context block: ', e);
    }
  };

  // 5. Sound trigger loop when alert modal is open
  useEffect(() => {
    if (alertOpen && !soundMuted && !loading) {
      playWarningAlarm();
      alarmIntervalRef.current = setInterval(playWarningAlarm, 1500);
    } else {
      if (alarmIntervalRef.current) {
        clearInterval(alarmIntervalRef.current);
      }
    }
    return () => {
      if (alarmIntervalRef.current) {
        clearInterval(alarmIntervalRef.current);
      }
    };
  }, [alertOpen, soundMuted, loading]);

  // 6. Live data processing interval
  useEffect(() => {
    if (loading) return;

    const tick = async () => {
      if (activeTab !== 'dashboard') return;
      setUpdateCounter(prev => prev + 1);
      const now = new Date();
      const shortTimeStr = now.toTimeString().split(' ')[0].substring(3, 8); // MM:SS

      let nextSolexs = 1.2e-6;
      let nextHel1os = 30;

      if (apiMode) {
        // --- 6.A FETCH REAL DATA FROM FASTAPI BACKEND ---
        try {
          const telemetryRes = await fetch('http://localhost:8000/telemetry?limit=20&source=real');
          const forecastRes = await fetch('http://localhost:8000/forecast?source=real');
          
          if (telemetryRes.ok && forecastRes.ok) {
            const telemetryResult = await telemetryRes.json();
            const forecastData = await forecastRes.json();
            
            const telemetryData = telemetryResult.data || [];
            if (telemetryData.length > 0) {
              setApiStatus('connected');
              
              const latestRecord = telemetryData[telemetryData.length - 1];
              nextSolexs = latestRecord.solexs_flux;
              nextHel1os = latestRecord.hel1os_cps;
              
              setSolexsFlux(latestRecord.solexs_flux);
              setHel1osFlux(latestRecord.hel1os_cps);
              
              setForecastProb(forecastData.probability);
              setForecastClass(forecastData.predicted_class);
              setForecastLeadTime(forecastData.estimated_lead_time);
              setForecastConfidence(`${forecastData.confidence_score}%`);
              
              // Set last synced timestamp from backend
              setLastSyncedTime(telemetryResult.last_synced);
              latestTimestampRef.current = latestRecord.timestamp;

              const isSignificantFlare = latestRecord.is_flare && 
                (latestRecord.flare_class.startsWith('M') || latestRecord.flare_class.startsWith('X'));
              
              if (isSignificantFlare) {
                if (latestRecord.timestamp !== lastAcknowledgedTimeRef.current && !alertOpen) {
                  setAlertOpen(true);
                }
              } else {
                lastAcknowledgedTimeRef.current = null;
                if (alertOpen) {
                  setAlertOpen(false);
                }
              }

              // Determine trends based on last two points in telemetryData
              if (telemetryData.length >= 2) {
                const prevRecord = telemetryData[telemetryData.length - 2];
                setSolexsTrend(latestRecord.solexs_flux > prevRecord.solexs_flux ? 'RISING' : latestRecord.solexs_flux < prevRecord.solexs_flux ? 'FALLING' : 'STEADY');
                setHel1osTrend(latestRecord.hel1os_cps > prevRecord.hel1os_cps ? 'RISING' : latestRecord.hel1os_cps < prevRecord.hel1os_cps ? 'FALLING' : 'STEADY');
              } else {
                setSolexsTrend('STEADY');
                setHel1osTrend('STEADY');
              }
              
              // Populate chart buffers directly from telemetryData
              solexsDataBuffer.current = telemetryData.map((t: any) => t.solexs_flux);
              hel1osDataBuffer.current = telemetryData.map((t: any) => t.hel1os_cps);
              timeLabelsBuffer.current = telemetryData.map((t: any) => {
                const parts = t.timestamp.split(' ');
                return parts.length > 1 ? parts[1].substring(3, 8) : t.timestamp; // MM:SS format matches original
              });
            }
          } else {
            setApiStatus('error');
          }
        } catch (error) {
          console.error("Failed to connect to backend:", error);
          setApiStatus('error');
          setApiMode(false);
        }
      } else {
        // --- 6.B RUN SIMULATION DATA GENERATION (MOCK MODE) ---
        if (simulationActive) {
          nextSolexs = 9.5e-6 + (Math.random() * 2.5e-6);
          nextHel1os = 250 + Math.floor(Math.random() * 50);
          
          if (updateCounter % 3 === 0) {
            setSolexsTrend('PEAKING');
            setHel1osTrend('BURSTING');
          }
        } else {
          nextSolexs = 1.2e-6 + (Math.random() * 0.3e-6);
          nextHel1os = 30 + Math.floor(Math.random() * 15);
          
          if (updateCounter % 3 === 0) {
            setSolexsTrend(Math.random() > 0.5 ? 'RISING' : 'FALLING');
            setHel1osTrend(Math.random() > 0.6 ? 'STEADY' : 'DRIFTING' as any);
          }
        }
        
        setSolexsFlux(nextSolexs);
        setHel1osFlux(nextHel1os);

        solexsDataBuffer.current.push(nextSolexs);
        solexsDataBuffer.current.shift();
        hel1osDataBuffer.current.push(nextHel1os);
        hel1osDataBuffer.current.shift();
        
        timeLabelsBuffer.current.push(shortTimeStr);
        timeLabelsBuffer.current.shift();
      }

      if (solexsChartInstance.current && hel1osChartInstance.current) {
        solexsChartInstance.current.data.labels = timeLabelsBuffer.current;
        solexsChartInstance.current.data.datasets[0].data = solexsDataBuffer.current;
        solexsChartInstance.current.update('none');

        hel1osChartInstance.current.data.labels = timeLabelsBuffer.current;
        hel1osChartInstance.current.data.datasets[0].data = hel1osDataBuffer.current;
        hel1osChartInstance.current.update('none');
      }
    };

    updateIntervalRef.current = setInterval(tick, 1500);
    return () => {
      if (updateIntervalRef.current) {
        clearInterval(updateIntervalRef.current);
      }
    };
  }, [loading, simulationActive, apiMode, updateCounter, alertOpen, activeTab]);



  // Fetch initial events catalog if API mode is toggled on, or restore mock catalogue on simulation mode
  useEffect(() => {
    if (apiMode) {
      const fetchCatalog = async () => {
        try {
          const res = await fetch('http://localhost:8000/events?source=real');
          if (res.ok) {
            const data = await res.json();
            if (data.events && data.events.length > 0) {
              const mappedEvents = data.events.map((ev: any) => {
                const flareClass = ev.class || 'C';
                return {
                  id: ev.event_id,
                  time: ev.start_time,
                  class: flareClass.endsWith('-Class') ? flareClass : `${flareClass}-Class`,
                  prob: `${ev.probability > 1 ? Math.round(ev.probability) : Math.round(ev.probability * 100)}%`,
                  lead: ev.lead_time,
                  conf: `${ev.confidence_score}%`,
                  status: ev.status,
                  sensors: 'SoLEXS & HEL1OS'
                };
              });
              setCatalogueData(mappedEvents);

              // Dynamically set counters using actual API data
              const todayCount = data.events.filter((ev: any) => ev.start_time.includes('2026-07-01') || ev.start_time.includes('2026-06-30')).length;
              setTodayForecastsCount(Math.max(1, todayCount));
              setWeeklyFlaresCount(data.events.length);
              setMonthlyFlaresCount(data.events.length * 4 + 8);

              const confirmedCount = data.events.filter((ev: any) => ev.status === 'Confirmed' || ev.status === 'Issued').length;
              setSuccessfulAlertsCount(Math.max(1, confirmedCount));
            }
          }
        } catch (e) {
          console.warn("Failed fetching events catalog:", e);
        }
      };
      fetchCatalog();
    } else {
      const initialCatalogue = [
        { id: 'EV-2026-442', time: '2026-07-01 11:30', class: 'M-Class', status: 'Issued', sensors: 'SoLEXS & HEL1OS' },
        { id: 'EV-2026-441', time: '2026-07-01 07:12', class: 'C-Class', status: 'Confirmed', sensors: 'SoLEXS' },
        { id: 'EV-2026-440', time: '2026-06-30 22:15', class: 'X-Class', status: 'Confirmed', sensors: 'SoLEXS & HEL1OS' },
        { id: 'EV-2026-439', time: '2026-06-30 14:04', class: 'B-Class', status: 'Confirmed', sensors: 'SoLEXS' },
        { id: 'EV-2026-438', time: '2026-06-29 19:48', class: 'M-Class', status: 'Confirmed', sensors: 'SoLEXS & HEL1OS' },
        { id: 'EV-2026-437', time: '2026-06-29 08:33', class: 'C-Class', status: 'False Alarm', sensors: 'SoLEXS' },
        { id: 'EV-2026-436', time: '2026-06-28 12:56', class: 'M-Class', status: 'Confirmed', sensors: 'SoLEXS & HEL1OS' },
        { id: 'EV-2026-435', time: '2026-06-27 16:11', class: 'B-Class', status: 'Candidate', sensors: 'HEL1OS' },
        { id: 'EV-2026-434', time: '2026-06-27 02:40', class: 'X-Class', status: 'Confirmed', sensors: 'SoLEXS & HEL1OS' },
        { id: 'EV-2026-433', time: '2026-06-26 18:22', class: 'C-Class', status: 'Confirmed', sensors: 'SoLEXS' },
        { id: 'EV-2026-432', time: '2026-06-25 21:05', class: 'B-Class', status: 'Confirmed', sensors: 'SoLEXS' },
        { id: 'EV-2026-431', time: '2026-06-25 09:14', class: 'M-Class', status: 'Confirmed', sensors: 'SoLEXS & HEL1OS' }
      ];
      const mappedMock = initialCatalogue.map((item) => {
        const stats = getDeterministicStats(item.id, item.class);
        return {
          ...item,
          prob: stats.probabilityVal,
          lead: stats.leadTime,
          conf: stats.confidence
        };
      });
      setCatalogueData(mappedMock);
      setTodayForecastsCount(14);
      setWeeklyFlaresCount(68);
      setMonthlyFlaresCount(284);
      setSuccessfulAlertsCount(12);
    }
  }, [apiMode, refetchTrigger]);

  // 7. Initialize Chart.js instances
  useEffect(() => {
    if (loading) return;
    if (activeTab !== 'dashboard') return;

    const chartOptions = (color: string, gridColor: string, suggestedMax: number) => ({
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: {
          mode: 'index' as const,
          intersect: false,
          backgroundColor: 'rgba(8, 14, 30, 0.9)',
          titleColor: '#f8fafc',
          bodyColor: '#94a3b8',
          borderColor: 'rgba(56, 189, 248, 0.2)',
          borderWidth: 1,
          titleFont: { family: 'Rajdhani', size: 12 },
          bodyFont: { family: 'Inter', size: 11 }
        }
      },
      scales: {
        x: {
          grid: { color: 'rgba(255, 255, 255, 0.015)' },
          ticks: {
            color: '#64748b',
            font: { size: 9, family: 'Orbitron' },
            maxTicksLimit: 6
          }
        },
        y: {
          suggestedMax: suggestedMax,
          grid: { color: gridColor },
          ticks: {
            color: '#64748b',
            font: { size: 9, family: 'Orbitron' }
          }
        }
      },
      elements: {
        point: { radius: 0, hoverRadius: 4, hitRadius: 8 },
        line: { tension: 0.3 }
      }
    });

    if (chartSolexsRef.current) {
      const ctx = chartSolexsRef.current.getContext('2d');
      if (ctx) {
        const gradient = ctx.createLinearGradient(0, 0, 0, 180);
        gradient.addColorStop(0, 'rgba(249, 115, 22, 0.3)');
        gradient.addColorStop(1, 'rgba(249, 115, 22, 0.0)');

        solexsChartInstance.current = new Chart(ctx, {
          type: 'line',
          data: {
            labels: timeLabelsBuffer.current,
            datasets: [{
              data: solexsDataBuffer.current,
              borderColor: '#f97316',
              borderWidth: 2,
              fill: true,
              backgroundColor: gradient
            }]
          },
          options: chartOptions('#f97316', 'rgba(249, 115, 22, 0.05)', 1.5e-5)
        });
      }
    }

    if (chartHel1osRef.current) {
      const ctx = chartHel1osRef.current.getContext('2d');
      if (ctx) {
        const gradient = ctx.createLinearGradient(0, 0, 0, 180);
        gradient.addColorStop(0, 'rgba(251, 191, 36, 0.3)');
        gradient.addColorStop(1, 'rgba(251, 191, 36, 0.0)');

        hel1osChartInstance.current = new Chart(ctx, {
          type: 'line',
          data: {
            labels: timeLabelsBuffer.current,
            datasets: [{
              data: hel1osDataBuffer.current,
              borderColor: '#facc15',
              borderWidth: 2,
              fill: true,
              backgroundColor: gradient
            }]
          },
          options: chartOptions('#facc15', 'rgba(251, 191, 36, 0.05)', 300)
        });
      }
    }

    return () => {
      if (solexsChartInstance.current) solexsChartInstance.current.destroy();
      if (hel1osChartInstance.current) hel1osChartInstance.current.destroy();
    };
  }, [loading, activeTab]);

  // 8. Initialize Analytics charts on tab active
  useEffect(() => {
    if (activeTab !== 'analytics') {
      if (dailyPredChartInstance.current) dailyPredChartInstance.current.destroy();
      if (classDistChartInstance.current) classDistChartInstance.current.destroy();
      if (histTimelineChartInstance.current) histTimelineChartInstance.current.destroy();
      return;
    }

    const loadAndRender = async () => {
      const daysOfWeek = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
      const past7DaysLabels = [];
      const past7Dates = [];
      
      for (let i = 7; i >= 0; i--) {
        const d = new Date();
        d.setDate(d.getDate() - i);
        past7DaysLabels.push(daysOfWeek[d.getDay()]);
        
        const yyyy = d.getFullYear();
        const mm = String(d.getMonth() + 1).padStart(2, '0');
        const dd = String(d.getDate()).padStart(2, '0');
        past7Dates.push(`${yyyy}-${mm}-${dd}`);
      }

      // Convert database UTC string 'YYYY-MM-DD HH:MM:SS' to browser local 'YYYY-MM-DD'
      const getLocalDateString = (utcStr: string) => {
        if (!utcStr) return '';
        const isoStr = utcStr.includes('T') ? utcStr : (utcStr.replace(' ', 'T') + 'Z');
        const d = new Date(isoStr);
        if (isNaN(d.getTime())) return utcStr.split(' ')[0];
        const yyyy = d.getFullYear();
        const mm = String(d.getMonth() + 1).padStart(2, '0');
        const dd = String(d.getDate()).padStart(2, '0');
        return `${yyyy}-${mm}-${dd}`;
      };

      // Map mock events relative to today to make them robust
      const mockEvents = past7Dates.flatMap((dateStr, idx) => {
        if (idx === 7) return [{ time: `${dateStr} 11:30`, class: 'M-Class' }, { time: `${dateStr} 07:12`, class: 'C-Class' }];
        if (idx === 6) return [{ time: `${dateStr} 22:15`, class: 'X-Class' }, { time: `${dateStr} 14:04`, class: 'B-Class' }];
        if (idx === 5) return [{ time: `${dateStr} 19:48`, class: 'M-Class' }, { time: `${dateStr} 08:33`, class: 'C-Class' }];
        if (idx === 4) return [{ time: `${dateStr} 12:56`, class: 'M-Class' }];
        if (idx === 3) return [{ time: `${dateStr} 16:11`, class: 'B-Class' }, { time: `${dateStr} 02:40`, class: 'C-Class' }];
        if (idx === 2) return [{ time: `${dateStr} 18:22`, class: 'C-Class' }];
        if (idx === 1) return [{ time: `${dateStr} 21:05`, class: 'X-Class' }, { time: `${dateStr} 09:14`, class: 'C-Class' }];
        if (idx === 0) return [{ time: `${dateStr} 14:32`, class: 'M-Class' }];
        return [];
      });

      // Generate realistic noisy telemetry for Mock Mode
      const generateNoisyTelemetry = (length: number, isForecast: boolean) => {
        const data = [];
        let base = isForecast ? 15 : 10;
        for (let i = 0; i < length; i++) {
          let noise = Math.sin(i * 0.9) * 4 + Math.cos(i * 1.5) * 2 + (Math.random() * 5 - 2.5);
          let flare = 0;
          if (i >= 4 && i <= 7) {
            flare = isForecast ? (75 - Math.pow(i - 5.5, 2) * 15) : (70 - Math.pow(i - 5.5, 2) * 15);
          }
          if (i >= 9 && i <= 11) {
            flare = isForecast ? (60 - Math.pow(i - 10, 2) * 18) : (50 - Math.pow(i - 10, 2) * 18);
          }
          data.push(Math.max(5, Math.round(base + noise + flare)));
        }
        return data;
      };

      let dailyFlaresData = past7Dates.map(dateStr => {
        return mockEvents.filter(ev => ev.time.startsWith(dateStr)).length;
      });

      let xC = 0, mC = 0, cC = 0, bC = 0;
      mockEvents.forEach(ev => {
        if (ev.class.startsWith('X')) xC++;
        else if (ev.class.startsWith('M')) mC++;
        else if (ev.class.startsWith('C')) cC++;
        else if (ev.class.startsWith('B')) bC++;
      });
      let classDistData = [xC, mC, cC, bC];

      let timelineLabels = ['14:00', '16:00', '18:00', '20:00', '22:00', '00:00', '02:00', '04:00', '06:00', '08:00', '10:00', '12:00'];
      let timelineForecast = generateNoisyTelemetry(12, true);
      let timelineActual = generateNoisyTelemetry(12, false);

      if (apiMode) {
        try {
          const res = await fetch('http://localhost:8000/telemetry?limit=1000');
          if (res.ok) {
            const result = await res.json();
            const telemetry = result.data || [];
            if (telemetry.length > 0) {
              const sliceCount = Math.min(telemetry.length, 12);
              const latestPoints = telemetry.slice(telemetry.length - sliceCount);
              timelineLabels = latestPoints.map((t: any) => {
                const parts = t.timestamp.split(' ');
                return parts.length > 1 ? parts[1].substring(0, 5) : t.timestamp;
              });
              timelineForecast = latestPoints.map((t: any) => Math.floor(t.forecast_prob * 100));
              timelineActual = latestPoints.map((t: any) => Math.floor(t.solexs_flux * 1.5e7));

              const eventsRes = await fetch('http://localhost:8000/events');
              if (eventsRes.ok) {
                const eventsData = await eventsRes.json();
                const eventsList = eventsData.events || [];
                
                dailyFlaresData = past7Dates.map(dateStr => {
                  return eventsList.filter((ev: any) => {
                    const evLocalDate = getLocalDateString(ev.start_time);
                    return evLocalDate === dateStr;
                  }).length;
                });

                let xCount = 0, mCount = 0, cCount = 0, bCount = 0;
                eventsList.forEach((ev: any) => {
                  const cls = ev.class || 'C';
                  if (cls.startsWith('X')) xCount++;
                  else if (cls.startsWith('M')) mCount++;
                  else if (cls.startsWith('C')) cCount++;
                  else if (cls.startsWith('B')) bCount++;
                });
                classDistData = [xCount, mCount, cCount, bCount];
              }
            }
          }
        } catch (e) {
          console.warn("Failed fetching live analytics data:", e);
        }
      }

      if (chartDailyPredRef.current) {
        const ctx = chartDailyPredRef.current.getContext('2d');
        if (ctx) {
          if (dailyPredChartInstance.current) dailyPredChartInstance.current.destroy();
          dailyPredChartInstance.current = new Chart(ctx, {
            type: 'bar',
            data: {
              labels: past7DaysLabels,
              datasets: [{
                label: 'Solar Flares Forecasted',
                data: dailyFlaresData,
                backgroundColor: 'rgba(249, 115, 22, 0.65)',
                borderColor: '#f97316',
                borderWidth: 1,
                borderRadius: 4
              }]
            },
            options: {
              responsive: true,
              maintainAspectRatio: false,
              plugins: { legend: { display: false } },
              scales: {
                x: { ticks: { color: '#94a3b8' }, grid: { display: false } },
                y: { ticks: { color: '#94a3b8' }, grid: { color: 'rgba(255, 255, 255, 0.03)' } }
              }
            }
          });
        }
      }

      if (chartClassDistRef.current) {
        const ctx = chartClassDistRef.current.getContext('2d');
        if (ctx) {
          if (classDistChartInstance.current) classDistChartInstance.current.destroy();
          classDistChartInstance.current = new Chart(ctx, {
            type: 'doughnut',
            data: {
              labels: ['X-Class (Severe)', 'M-Class (Moderate)', 'C-Class (Minor)', 'B-Class (Micro)'],
              datasets: [{
                data: classDistData,
                backgroundColor: [
                  'rgba(239, 68, 68, 0.75)',
                  'rgba(249, 115, 22, 0.75)',
                  'rgba(251, 191, 36, 0.75)',
                  'rgba(56, 189, 248, 0.75)'
                ],
                borderColor: 'rgba(8, 14, 30, 0.8)',
                borderWidth: 2
              }]
            },
            options: {
              responsive: true,
              maintainAspectRatio: false,
              plugins: {
                legend: {
                  position: 'right' as const,
                  labels: {
                    color: '#94a3b8',
                    font: { size: 10 },
                    padding: 15
                  }
                }
              },
              cutout: '65%'
            }
          });
        }
      }

      if (chartHistTimelineRef.current) {
        const ctx = chartHistTimelineRef.current.getContext('2d');
        if (ctx) {
          if (histTimelineChartInstance.current) histTimelineChartInstance.current.destroy();
          const gradForecast = ctx.createLinearGradient(0, 0, 0, 200);
          gradForecast.addColorStop(0, 'rgba(56, 189, 248, 0.15)');
          gradForecast.addColorStop(1, 'rgba(56, 189, 248, 0.0)');
          
          const gradActual = ctx.createLinearGradient(0, 0, 0, 200);
          gradActual.addColorStop(0, 'rgba(249, 115, 22, 0.15)');
          gradActual.addColorStop(1, 'rgba(249, 115, 22, 0.0)');

          histTimelineChartInstance.current = new Chart(ctx, {
            type: 'line',
            data: {
              labels: timelineLabels,
              datasets: [
                {
                  label: 'Forecast Probability (%)',
                  data: timelineForecast,
                  borderColor: '#38bdf8',
                  borderWidth: 2,
                  backgroundColor: gradForecast,
                  fill: true,
                  tension: 0.4
                },
                {
                  label: 'Observed Solar Flux Index (x10)',
                  data: timelineActual,
                  borderColor: '#f97316',
                  borderWidth: 2,
                  backgroundColor: gradActual,
                  fill: true,
                  tension: 0.4
                }
              ]
            },
            options: {
              responsive: true,
              maintainAspectRatio: false,
              plugins: {
                legend: {
                  position: 'top' as const,
                  labels: { color: '#94a3b8', font: { size: 11 } }
                }
              },
              scales: {
                x: { ticks: { color: '#94a3b8' }, grid: { color: 'rgba(255, 255, 255, 0.02)' } },
                y: { ticks: { color: '#94a3b8' }, grid: { color: 'rgba(255, 255, 255, 0.03)' } }
              }
            }
          });
        }
      }
    };

    loadAndRender();

    return () => {
      if (dailyPredChartInstance.current) dailyPredChartInstance.current.destroy();
      if (classDistChartInstance.current) classDistChartInstance.current.destroy();
      if (histTimelineChartInstance.current) histTimelineChartInstance.current.destroy();
    };
  }, [activeTab, apiMode]);

  // 9. Filtering catalogue data
  useEffect(() => {
    const query = searchQuery.toLowerCase().trim();
    const filtered = catalogueData.filter(item => {
      const matchesQuery = item.id.toLowerCase().includes(query) || 
                           item.time.toLowerCase().includes(query) ||
                           item.class.toLowerCase().includes(query) ||
                           item.status.toLowerCase().includes(query) ||
                           item.sensors.toLowerCase().includes(query);
      const matchesClass = classFilter === 'ALL' || item.class === classFilter;
      const matchesStatus = statusFilter === 'ALL' || item.status === statusFilter;
      return matchesQuery && matchesClass && matchesStatus;
    });
    setFilteredCatalogue(filtered);
  }, [searchQuery, classFilter, statusFilter, catalogueData]);

  // 10. Simulate flare click action
  const handleSimulateFlare = () => {
    const nextState = !simulationActive;
    setSimulationActive(nextState);
    
    if (nextState) {
      setForecastProb(0.91);
      setForecastClass('M-Class');
      setForecastLeadTime('18 Minutes');
      setForecastConfidence('94%');
      setAlertOpen(true);
    } else {
      setForecastProb(0.12);
      setForecastClass('B-Class');
      setForecastLeadTime('--');
      setForecastConfidence('98%');
      setAlertOpen(false);
    }
  };

  // 11. Trigger ingestion from backend
  const handleBackendIngest = async () => {
    setIsIngesting(true);
    try {
      setLoadingStatus("Triggering API Ingestion...");
      const res = await fetch('http://localhost:8000/ingest?source=real&hours=6', {
        method: 'POST'
      });
      if (res.ok) {
        const data = await res.json();
        alert(`Ingestion Successful! Processed ${data.records_processed} records.`);
        setRefetchTrigger(prev => prev + 1);
      } else {
        alert("Failed to ingest from API backend.");
      }
    } catch (e) {
      alert("Error contacting API endpoint: " + e);
    } finally {
      setIsIngesting(false);
    }
  };

  // 12. Export to CSV
  const handleExportCSV = () => {
    if (filteredCatalogue.length === 0) return;

    let csvContent = "data:text/csv;charset=utf-8,";
    csvContent += "Event ID,Detection Time (UTC),Predicted Class,Flare Probability,Estimated Lead Time,Confidence,Verification Status,Sensors Triggered\n";
    
    filteredCatalogue.forEach(row => {
      const line = `"${row.id}","${row.time}","${row.class}","${row.prob}","${row.lead}","${row.conf}","${row.status}","${row.sensors}"`;
      csvContent += line + "\n";
    });

    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", "isro_arka_solar_flare_forecasts.csv");
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // SVG circle stroke dashoffset mapping
  const radialDashArray = 251.2;
  const radialDashOffset = radialDashArray - (radialDashArray * (apiMode ? forecastProb : (simulationActive ? 0.91 : 0.12)));

  return (
    <>
      {/* 1. LOADING SCREEN */}
      {loading && (
        <div id="loading-screen" className="loading-overlay">
          <div className="loading-content">
            <div className="solar-system">
              <div className="orbit">
                <div className="spacecraft"></div>
              </div>
              <div className="sun-orb"></div>
            </div>
            <h1 className="loading-title">PROJECT ARKA</h1>
            <p className="loading-subtitle">ADITYA-L1 FORECASTING & DEEP MONITORING LINK</p>
            <div className="progress-bar-container">
              <div className="progress-bar" style={{ width: `${loadingProgress}%` }}></div>
            </div>
            <div className="loading-status">{loadingStatus}</div>
          </div>
        </div>
      )}

      {/* 2. MAIN APP CONTAINER */}
      <div className="app-container">
        
        {/* HEADER / NAVIGATION */}
        <header className="main-header">
          <div className="header-left">
            <div className="logo-container">
              <svg viewBox="0 0 100 100" className="project-logo">
                <defs>
                  <radialGradient id="sunGlow" cx="50%" cy="50%" r="50%">
                    <stop offset="0%" stopColor="#f97316" />
                    <stop offset="50%" stopColor="#ea580c" />
                    <stop offset="100%" stopColor="transparent" />
                  </radialGradient>
                  <linearGradient id="orbitGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.8" />
                    <stop offset="100%" stopColor="#0369a1" stopOpacity="0.1" />
                  </linearGradient>
                </defs>
                <circle cx="50%" cy="50%" r="20" fill="url(#sunGlow)" className="glowing-sun-core" />
                <ellipse cx="50%" cy="50%" rx="38" ry="12" fill="none" stroke="url(#orbitGrad)" strokeWidth="1.5" transform="rotate(-30 50 50)" />
                <circle cx="20" cy="33" r="3" fill="#38bdf8" className="satellite-dot" />
                <line x1="50" y1="20" x2="50" y2="10" stroke="#f97316" strokeWidth="1.5" />
                <line x1="50" y1="80" x2="50" y2="90" stroke="#f97316" strokeWidth="1.5" />
                <line x1="20" y1="50" x2="10" y2="50" stroke="#f97316" strokeWidth="1.5" />
                <line x1="80" y1="50" x2="90" y2="50" stroke="#f97316" strokeWidth="1.5" />
              </svg>
            </div>
            <div className="brand-text">
              <span className="agency-tag">ISRO • ADITYA-L1 MISSION CONTROL</span>
              <h1 className="project-name">PROJECT ARKA</h1>
            </div>
          </div>

          <nav className="nav-tabs">
            <button 
              className={`nav-btn ${activeTab === 'dashboard' ? 'active' : ''}`}
              onClick={() => setActiveTab('dashboard')}
            >
              <LayoutDashboard size={16} /> Command Dashboard
            </button>
            <button 
              className={`nav-btn ${activeTab === 'catalogue' ? 'active' : ''}`}
              onClick={() => setActiveTab('catalogue')}
            >
              <List size={16} /> Flare Catalogue
            </button>
            <button 
              className={`nav-btn ${activeTab === 'analytics' ? 'active' : ''}`}
              onClick={() => setActiveTab('analytics')}
            >
              <BarChart3 size={16} /> Solar Analytics
            </button>
          </nav>

          <div className="header-right flex items-center gap-3 bg-slate-950/45 border border-slate-800 p-1.5 rounded-xl">
            {/* Consolidated Data Source and Status Panel */}
            <div className="flex items-center gap-4 px-3.5 py-1.5 bg-slate-900/80 border border-slate-800 rounded-xl text-xs">
              <div className="flex items-center gap-1.5 border-r border-slate-800 pr-3.5">
                <span className="text-slate-400 font-semibold tracking-wider mr-1">FEED:</span>
                <button 
                  onClick={() => {
                    setApiMode(false);
                    setSimulationActive(true);
                  }}
                  className={`px-2 py-0.5 rounded cursor-pointer font-bold transition-all ${!apiMode ? 'bg-orange-600/90 text-white shadow shadow-orange-950/50' : 'text-slate-400 hover:text-slate-200'}`}
                >
                  Simulation
                </button>
                <button 
                  onClick={() => {
                    setApiMode(true);
                    setSimulationActive(false);
                  }}
                  className={`px-2 py-0.5 rounded cursor-pointer font-bold transition-all ${apiMode ? 'bg-cyan-600/90 text-white shadow shadow-cyan-950/50' : 'text-slate-400 hover:text-slate-200'}`}
                >
                  Live API
                </button>
              </div>

              <div className="flex items-center gap-2 font-heading tracking-wider uppercase font-semibold">
                <span className={`w-2.5 h-2.5 rounded-full ${
                  !apiMode 
                    ? 'bg-orange-500 shadow-[0_0_8px_rgba(249,115,22,0.6)] animate-pulse' 
                    : isIngesting 
                      ? 'bg-blue-500 shadow-[0_0_10px_rgba(59,130,246,0.8)] animate-ping' 
                      : apiStatus === 'connected' 
                        ? 'bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.5)]' 
                        : 'bg-red-500 shadow-[0_0_8px_rgba(239,68,68,0.6)] animate-bounce'
                }`}></span>
                <span className={!apiMode ? 'text-orange-400' : apiStatus === 'connected' ? 'text-emerald-400' : 'text-red-400'}>
                  {!apiMode 
                    ? 'SIMULATION MODE' 
                    : isIngesting 
                      ? 'LIVE — NOAA GOES (Syncing...)' 
                      : apiStatus === 'connected' 
                        ? `LIVE — NOAA GOES (last synced: ${lastSyncedTime})` 
                        : 'LIVE — NOAA GOES (API Offline)'}
                </span>
              </div>
            </div>

            {/* Dynamic Contextual Action Trigger */}
            <div className="flex items-center">
              {apiMode ? (
                <button 
                  onClick={handleBackendIngest} 
                  disabled={isIngesting || apiStatus !== 'connected'}
                  className={`simulate-btn flex items-center gap-1.5 text-xs py-1.5 px-3 rounded-lg border font-heading tracking-wider uppercase transition-all duration-200 cursor-pointer ${
                    isIngesting 
                      ? 'bg-blue-950/30 border-blue-800/40 text-blue-500 cursor-not-allowed opacity-60' 
                      : apiStatus !== 'connected'
                        ? 'bg-slate-900/40 border-slate-800 text-slate-500 cursor-not-allowed opacity-40'
                        : 'bg-cyan-950/20 border-cyan-800/60 text-cyan-400 hover:bg-cyan-500 hover:text-slate-950'
                  }`}
                >
                  <Activity size={14} className={isIngesting ? "animate-spin" : ""} /> 
                  {isIngesting ? 'Processing...' : 'Ingest NOAA'}
                </button>
              ) : (
                <button 
                  id="trigger-simulation-btn" 
                  onClick={handleSimulateFlare}
                  className={`simulate-btn flex items-center gap-1.5 text-xs py-1.5 px-3 rounded-lg border font-heading tracking-wider uppercase transition-all duration-200 cursor-pointer ${
                    simulationActive 
                      ? 'bg-red-950/25 border-red-800/50 text-red-400 hover:bg-red-500 hover:text-white shadow-[0_0_12px_rgba(239,68,68,0.15)]' 
                      : 'bg-orange-950/20 border-orange-800/60 text-orange-400 hover:bg-orange-500 hover:text-slate-950'
                  }`}
                >
                  <Zap size={14} className={simulationActive ? "animate-bounce" : ""} /> 
                  {simulationActive ? 'Reset Baseline' : 'Simulate Flare'}
                </button>
              )}
            </div>

            {/* Sound Control */}
            <button 
              className="p-1.5 rounded-lg bg-slate-900 border border-slate-800 text-slate-400 hover:text-slate-200 hover:bg-slate-800 cursor-pointer transition-colors"
              onClick={() => setSoundMuted(!soundMuted)}
              title={soundMuted ? "Unmute alarm sound" : "Mute alarm sound"}
            >
              {soundMuted ? <VolumeX size={16} /> : <Volume2 size={16} className="text-orange-500" />}
            </button>

            <div className="clock-display ml-2">
              <span id="current-date" className="date-part">{currentDate}</span>
              <span id="current-time" className="time-part">{currentTime}</span>
              <span className="tz-part">IST</span>
            </div>
          </div>
        </header>

        {/* MAIN LAYOUT */}
        <main className="content-area">
          
          {/* SCREEN 1: LANDING DASHBOARD */}
          {activeTab === 'dashboard' && (
            <section id="screen-dashboard" className="tab-content active">
              <div className="dashboard-grid">
                
                {/* LEFT PANEL: SoLEXS */}
                <div className="dashboard-panel panel-left glass-card">
                  <div className="panel-header">
                    <div className="instrument-tag">Aditya-L1 Payload</div>
                    <h2 className="panel-title">SoLEXS <span className="sub-title">Soft X-ray Spectrometer (1-22 keV)</span></h2>
                  </div>
                  <div className="chart-container">
                    <canvas ref={chartSolexsRef}></canvas>
                  </div>
                  <div className="panel-footer-stats">
                    <div className="telemetry-card">
                      <span className="stat-label">Current X-ray Flux</span>
                      <div className="stat-value text-orange font-orbitron">
                        {solexsFlux.toExponential(2)} <span className="stat-unit">W/m²</span>
                      </div>
                    </div>
                    <div className="telemetry-card">
                      <span className="stat-label">Telemetry Trend</span>
                      <div className="stat-value font-orbitron">
                        <span className={`trend-indicator ${solexsTrend === 'PEAKING' || solexsTrend === 'RISING' ? 'up' : 'down'}`}>
                          {solexsTrend === 'PEAKING' ? <TrendingUp className="text-red-500" /> : solexsTrend === 'RISING' ? <TrendingUp className="text-red-500" /> : <TrendingDown className="text-green-500" />} 
                          {solexsTrend}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* CENTER PANEL: MAIN HIGHLIGHT PREDICTION CARD */}
                <div className="dashboard-panel panel-center flex-column">
                  <div 
                    className="forecast-status-banner"
                    style={(simulationActive || alertOpen) ? {
                      backgroundColor: 'rgba(239, 68, 68, 0.12)',
                      borderColor: 'rgba(239, 68, 68, 0.35)',
                      color: '#ef4444'
                    } : undefined}
                  >
                    <span 
                      className="alert-pulse" 
                      style={(simulationActive || alertOpen) ? {
                        backgroundColor: '#ef4444',
                        boxShadow: '0 0 10px #ef4444'
                      } : undefined}
                    ></span>
                    <span className="banner-text">
                      {(simulationActive || alertOpen) ? 'WARNING: FLARE IMPENDING' : 'REAL-TIME FORECAST ACTIVE'}
                    </span>
                  </div>
                  
                  <div 
                    id="main-prediction-card"
                    className={`center-main-card glass-card ${simulationActive || alertOpen ? 'glow-card-orange' : ''}`}
                    style={!(simulationActive || alertOpen) ? { borderColor: 'var(--border-color)', boxShadow: 'none' } : undefined}
                  >
                    <div className="glowing-orb-background"></div>
                    
                    <div className="prediction-header">
                      <div className="system-id">ARKA AI-PREDICT v2.1</div>
                      <h3 className="card-title-main">SOLAR FLARE FORECAST</h3>
                    </div>

                    <div className="probability-section">
                      <div className="radial-progress-container">
                        <svg viewBox="0 0 100 100" className="radial-svg">
                          <circle cx="50" cy="50" r="40" className="radial-bg" />
                          <circle 
                            cx="50" 
                            cy="50" 
                            r="40" 
                            className="radial-bar" 
                            strokeDasharray={radialDashArray} 
                            strokeDashoffset={radialDashOffset} 
                          />
                        </svg>
                        <div className="probability-value-overlay">
                          <span className="percentage font-orbitron">
                            {apiMode ? Math.floor(forecastProb * 100) : (simulationActive ? 91 : 12)}%
                          </span>
                          <span className="percentage-label">PROBABILITY</span>
                        </div>
                      </div>
                    </div>

                    <div className="prediction-metrics-grid">
                      <div className="metric-item">
                        <span className="metric-label"><Flame size={11} className="mr-1 inline" /> Predicted Class</span>
                        <span className={`metric-value font-orbitron ${forecastClass.startsWith('B') || forecastClass.startsWith('Quiet') ? 'text-green' : forecastClass.startsWith('C') ? 'text-yellow' : 'text-orange'}`}>
                          {forecastClass}
                        </span>
                      </div>
                      <div className="metric-item">
                        <span className="metric-label"><Clock size={11} className="mr-1 inline" /> Est. Lead Time</span>
                        <span className="metric-value font-orbitron">{forecastLeadTime}</span>
                      </div>
                      <div className="metric-item">
                        <span className="metric-label"><ShieldCheck size={11} className="mr-1 inline" /> Confidence Score</span>
                        <span className="metric-value font-orbitron">{forecastConfidence}</span>
                      </div>
                    </div>

                    <div className="card-action-bar">
                      <div className="ai-badge"><Cpu size={12} className="mr-1 inline" /> DeepNeural-X Core</div>
                      <div className="update-age">
                        Updated: {updateCounter % 10 === 0 ? 'Just Now' : `${Math.floor((updateCounter % 10) / 2)}s ago`}
                      </div>
                    </div>
                  </div>
                </div>

                {/* RIGHT PANEL: HEL1OS */}
                <div className="dashboard-panel panel-right glass-card">
                  <div className="panel-header">
                    <div className="instrument-tag">Aditya-L1 Payload</div>
                    <h2 className="panel-title">HEL1OS <span className="sub-title">Hard X-ray Spectrometer (10-150 keV)</span></h2>
                  </div>
                  <div className="chart-container">
                    <canvas ref={chartHel1osRef}></canvas>
                  </div>
                  <div className="panel-footer-stats">
                    <div className="telemetry-card">
                      <span className="stat-label">Hard X-ray Count</span>
                      <div className="stat-value text-yellow font-orbitron">
                        {hel1osFlux} <span className="stat-unit">cps</span>
                      </div>
                    </div>
                    <div className="telemetry-card">
                      <span className="stat-label">Telemetry Trend</span>
                      <div className="stat-value font-orbitron">
                        <span className={`trend-indicator ${hel1osTrend === 'BURSTING' || hel1osTrend === 'RISING' ? 'up' : 'steady'}`}>
                          {hel1osTrend === 'BURSTING' ? <TrendingUp className="text-red-500" /> : hel1osTrend === 'RISING' ? <TrendingUp className="text-red-500" /> : <Minus className="text-slate-400" />} 
                          {hel1osTrend}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* BOTTOM ROW - LEFT: RISK INDICATOR */}
                <div className="dashboard-panel bottom-left glass-card">
                  <h4 className="small-panel-title">SYSTEM RISK LEVEL</h4>
                  <div className="risk-indicator-list">
                    <div className={`risk-item risk-low ${!(simulationActive || alertOpen) ? 'active' : ''}`}>
                      <span className="risk-dot"></span>
                      <span className="risk-name">LOW</span>
                    </div>
                    <div className="risk-item risk-moderate">
                      <span className="risk-dot"></span>
                      <span className="risk-name">MODERATE</span>
                    </div>
                    <div className={`risk-item risk-high ${(simulationActive || alertOpen) && forecastClass === 'M-Class' ? 'active' : ''}`}>
                      <span className="risk-dot"></span>
                      <span className="risk-name">HIGH</span>
                    </div>
                    <div className={`risk-item risk-critical ${(simulationActive || alertOpen) && forecastClass === 'X-Class' ? 'active' : ''}`}>
                      <span className="risk-dot"></span>
                      <span className="risk-name">CRITICAL</span>
                    </div>
                  </div>
                </div>

                {/* BOTTOM ROW - CENTER: TIMELINE */}
                <div className="dashboard-panel bottom-center glass-card">
                  <h4 className="small-panel-title">PRE-EVENT FORECAST TIMELINE</h4>
                  <div className="timeline-stepper">
                    <div className="timeline-step passed">
                      <div className="step-time font-orbitron">11:15</div>
                      <div className="step-node"></div>
                      <div className="step-desc">Normal Baseline</div>
                    </div>
                    <div className={`timeline-step ${(simulationActive || alertOpen) ? 'passed' : 'pending'}`}>
                      <div className="step-time font-orbitron">11:20</div>
                      <div className="step-node"></div>
                      <div className="step-desc">Minor Flux Changes</div>
                    </div>
                    <div className={`timeline-step ${(simulationActive || alertOpen) ? 'passed' : 'pending'}`}>
                      <div className="step-time font-orbitron">11:26</div>
                      <div className="step-node"></div>
                      <div className="step-desc">Precursor Detected</div>
                    </div>
                    <div className={`timeline-step ${(simulationActive || alertOpen) ? 'active' : 'pending'}`}>
                      <div className="step-time font-orbitron">11:30</div>
                      <div className="step-node"></div>
                      <div className="step-desc">{forecastClass} Forecast</div>
                    </div>
                    <div className="timeline-step pending">
                      <div className="step-time font-orbitron">11:45</div>
                      <div className="step-node"></div>
                      <div className="step-desc">Alert Issued</div>
                    </div>
                  </div>
                </div>

                {/* BOTTOM ROW - RIGHT: QUICK STATS */}
                <div className="dashboard-panel bottom-right glass-card">
                  <h4 className="small-panel-title">MONITORING HEALTH & METRICS</h4>
                  <div className="quick-stats-grid">
                    <div className="quick-stat-box">
                      <span className="qs-label">Today's Forecasts</span>
                      <span className="qs-val font-orbitron">{todayForecastsCount}</span>
                    </div>
                    <div className="quick-stat-box">
                      <span className="qs-label">Successful Alerts</span>
                      <span className="qs-val font-orbitron text-green">{successfulAlertsCount}</span>
                    </div>
                    <div className="quick-stat-box">
                      <span className="qs-label">Orbit Coordinates</span>
                      <span className="qs-val font-orbitron text-[0.8rem]">L1 Halo Orbit</span>
                    </div>
                    <div className="quick-stat-box">
                      <span className="qs-label">Ground Station</span>
                      <span className="qs-val font-orbitron text-[0.8rem] text-sky-400">BYALALU, IN</span>
                    </div>
                  </div>
                </div>              </div>
            </section>
          )}

          {/* SCREEN 2: AUTOMATED FLARE CATALOGUE */}
          {activeTab === 'catalogue' && (
            <section id="screen-catalogue" className="tab-content active">
              <div className="catalogue-container glass-card">
                <div className="catalogue-header">
                  <div className="title-area">
                    <h2 className="section-title">Automated Flare Catalogue</h2>
                    <p className="section-subtitle">Comprehensive archive of forecasts and confirmed solar events detected by Aditya-L1 payloads.</p>
                  </div>
                  <div className="catalogue-actions">
                    <button onClick={handleExportCSV} className="action-btn-secondary cursor-pointer">
                      <Download size={14} className="mr-1" /> Export CSV
                    </button>
                  </div>
                </div>

                <div className="filter-bar">
                  <div className="search-box">
                    <Search className="search-icon" />
                    <input 
                      type="text" 
                      placeholder="Search by class, status, timeline..."
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                    />
                  </div>
                  <div className="filter-dropdowns">
                    <div className="filter-group">
                      <label htmlFor="filter-class">Class:</label>
                      <select 
                        id="filter-class" 
                        className="styled-select"
                        value={classFilter}
                        onChange={(e) => setClassFilter(e.target.value)}
                      >
                        <option value="ALL">All Classes</option>
                        <option value="X-Class">X-Class Only</option>
                        <option value="M-Class">M-Class Only</option>
                        <option value="C-Class">C-Class Only</option>
                        <option value="B-Class">B-Class Only</option>
                      </select>
                    </div>
                    <div className="filter-group">
                      <label htmlFor="filter-status">Status:</label>
                      <select 
                        id="filter-status" 
                        className="styled-select"
                        value={statusFilter}
                        onChange={(e) => setStatusFilter(e.target.value)}
                      >
                        <option value="ALL">All Statuses</option>
                        <option value="Confirmed">Confirmed</option>
                        <option value="Issued">Alert Issued</option>
                        <option value="Candidate">Candidate</option>
                        <option value="False Alarm">False Alarm</option>
                      </select>
                    </div>
                  </div>
                </div>

                <div className="table-scroll-container">
                  <table className="catalogue-table">
                    <thead>
                      <tr>
                        <th>Event ID</th>
                        <th>Detection Time (UTC)</th>
                        <th>Predicted Class</th>
                        <th>Flare Probability</th>
                        <th>Estimated Lead Time</th>
                        <th>Confidence</th>
                        <th>Verification Status</th>
                        <th>Sensors Triggered</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredCatalogue.length === 0 ? (
                        <tr>
                          <td colSpan={8} style={{ textAlign: 'center', color: 'var(--text-muted)', padding: '40px' }}>
                            No flare forecast events match the search filter criteria.
                          </td>
                        </tr>
                      ) : (
                        filteredCatalogue.map((item, index) => (
                          <tr key={index}>
                            <td className="font-orbitron font-bold text-sky-400">{item.id}</td>
                            <td>{item.time}</td>
                            <td className={`font-orbitron font-semibold ${item.class === 'X-Class' ? 'text-red' : item.class === 'M-Class' ? 'text-orange' : item.class === 'C-Class' ? 'text-yellow' : 'text-green'}`}>
                              {item.class}
                            </td>
                            <td className="font-orbitron">{item.prob}</td>
                            <td className="font-orbitron">{item.lead}</td>
                            <td className="font-orbitron">{item.conf}</td>
                            <td>
                              <span className={`status-badge ${
                                item.status === 'Confirmed' ? 'confirmed' : 
                                item.status === 'Issued' ? 'issued' : 
                                item.status === 'False Alarm' ? 'false-alarm' : 'candidate'
                              }`}>
                                {item.status}
                              </span>
                            </td>
                            <td className="text-slate-400">{item.sensors}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
                
                <div className="table-pagination">
                  <div className="pagination-info">
                    Showing 1 to {filteredCatalogue.length} of {filteredCatalogue.length} events
                  </div>
                  <div className="pagination-buttons">
                    <button className="pag-btn" disabled><ChevronLeft size={14} /> Previous</button>
                    <button className="pag-btn active">1</button>
                    <button className="pag-btn">2</button>
                    <button className="pag-btn">3</button>
                    <button className="pag-btn">Next <ChevronRight size={14} /></button>
                  </div>
                </div>
              </div>
            </section>
          )}

          {/* SCREEN 3: ANALYTICS */}
          {activeTab === 'analytics' && (
            <section id="screen-analytics" className="tab-content active">
              <div className="analytics-layout">
                
                {/* TOP METRICS CARDS */}
                <div className="analytics-cards-row">
                  <div className="analytics-card glass-card">
                    <div className="card-icon-wrapper text-orange">
                      <Activity size={22} />
                    </div>
                    <div className="card-details">
                      <span className="card-heading">Today's Forecasts</span>
                      <h3 className="card-value font-orbitron">{todayForecastsCount}</h3>
                      <p className="card-trend text-green"><ArrowUpRight size={12} className="mr-1" /> +12% from yesterday</p>
                    </div>
                  </div>
                  <div className="analytics-card glass-card">
                    <div className="card-icon-wrapper text-yellow">
                      <Calendar size={22} />
                    </div>
                    <div className="card-details">
                      <span className="card-heading">Weekly Flares</span>
                      <h3 className="card-value font-orbitron">{weeklyFlaresCount}</h3>
                      <p className="card-trend text-orange"><ArrowUpRight size={12} className="mr-1" /> +5% Solar Max phase</p>
                    </div>
                  </div>
                  <div className="analytics-card glass-card">
                    <div className="card-icon-wrapper text-cyan">
                      <Globe size={22} />
                    </div>
                    <div className="card-details">
                      <span className="card-heading">Monthly Distribution</span>
                      <h3 className="card-value font-orbitron">{monthlyFlaresCount}</h3>
                      <p className="card-trend text-green"><CheckCircle2 size={12} className="mr-1" /> 96.2% forecasting accuracy</p>
                    </div>
                  </div>
                </div>                {/* CHARTS GRID */}
                <div className="analytics-charts-grid">
                  
                  {/* BAR CHART: Predictions per Day */}
                  <div className="chart-card glass-card">
                    <h3 className="chart-card-title">Daily Solar Flares Forecasted (Past 8 Days)</h3>
                    <div className="analytics-chart-container">
                      <canvas ref={chartDailyPredRef}></canvas>
                    </div>
                  </div>

                  {/* PIE CHART: Flare Class Distribution */}
                  <div className="chart-card glass-card">
                    <h3 className="chart-card-title">Flare Class Distribution (Current Month)</h3>
                    <div className="analytics-chart-container">
                      <canvas ref={chartClassDistRef}></canvas>
                    </div>
                  </div>

                  {/* LINE CHART: Historical Forecast Timeline */}
                  <div className="chart-card glass-card span-full">
                    <h3 className="chart-card-title">Forecast Timeline vs Confirmed Events (24-Hour Backtest)</h3>
                    <div className="analytics-chart-container-large">
                      <canvas ref={chartHistTimelineRef}></canvas>
                    </div>
                  </div>

                </div>

              </div>
            </section>
          )}

        </main>
      </div>

      {/* WARNING POPUP ALERTS */}
      {alertOpen && (
        <div className="modal-overlay open">
          <div className="modal-card glass-card warning-glow">
            <div className="modal-alert-header">
              <div className="warning-icon-pulsing">
                <AlertTriangle size={32} />
              </div>
              <h2>SOLAR FLARE FORECAST WARNING</h2>
              <p className="modal-subtitle">ISRO Space Weather Warning Division (SWWD)</p>
            </div>
            
            <div className="modal-body-content">
              <p className="warning-message">
                Anomalous Soft and Hard X-ray activity spikes have been identified by Aditya-L1's payloads (SoLEXS & HEL1OS). Machine learning predictive models confirm high probability of an imminent solar event.
              </p>

              <div className="modal-metrics-grid">
                <div className="modal-metric">
                  <span className="m-label">Probability</span>
                  <span className="m-value text-red font-orbitron">
                    {apiMode ? Math.floor(forecastProb * 100) : 91}%
                  </span>
                </div>
                <div className="modal-metric">
                  <span className="m-label">Predicted Class</span>
                  <span className="m-value text-orange font-orbitron">{forecastClass}</span>
                </div>
                <div className="modal-metric">
                  <span className="m-label">Est. Lead Time</span>
                  <span className="m-value font-orbitron">{forecastLeadTime}</span>
                </div>
                <div className="modal-metric">
                  <span className="m-label">Confidence</span>
                  <span className="m-value font-orbitron">{forecastConfidence}</span>
                </div>
              </div>

              <div className="modal-recommendation">
                <h4>RECOMMENDED OPERATIONAL ACTIONS:</h4>
                <ul>
                  <li><CheckSquare size={14} className="mr-2 inline" /> Notify satellite operations (ISRO ISTRAC) to adjust solar panel orientations.</li>
                  <li><CheckSquare size={14} className="mr-2 inline" /> Increase ground station tracking frequency (Byalalu deep space link).</li>
                  <li><CheckSquare size={14} className="mr-2 inline" /> Initiate high-resolution spectrographic capture sequence on VELC payload.</li>
                </ul>
              </div>
            </div>

            <div className="modal-footer">
              <button 
                onClick={() => {
                  setAlertOpen(false);
                  if (apiMode) {
                    lastAcknowledgedTimeRef.current = latestTimestampRef.current;
                  }
                }} 
                className="modal-btn-primary cursor-pointer"
              >
                Acknowledge Alert
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
