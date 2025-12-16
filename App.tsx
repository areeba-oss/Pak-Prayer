import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Bell, Settings, Moon, Sun, Volume2, ShieldAlert } from 'lucide-react';
import { fetchPrayerTimes, parseTime } from './services/prayerService';
import { fetchDailyWisdom } from './services/geminiService';
import { City, PAKISTAN_CITIES, PrayerTime } from './types';
import SettingsModal from './components/SettingsModal';
import PrayerCard from './components/PrayerCard';

// Sound effect for alarm
const ALARM_SOUND_URL = "https://assets.mixkit.co/active_storage/sfx/2869/2869-preview.mp3"; // Gentle bell

const App: React.FC = () => {
  const [currentTime, setCurrentTime] = useState(new Date());
  const [city, setCity] = useState<City>(PAKISTAN_CITIES[0]); // Default: Islamabad
  const [prayers, setPrayers] = useState<PrayerTime[]>([]);
  const [wisdom, setWisdom] = useState<string>("Loading daily wisdom...");
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isAlarmEnabled, setIsAlarmEnabled] = useState(false);
  const [nextPrayerIndex, setNextPrayerIndex] = useState<number>(-1);
  const [wakeLock, setWakeLock] = useState<WakeLockSentinel | null>(null);
  
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const notificationRef = useRef<Notification | null>(null);
  // Ref to track if we've already triggered an alarm for a specific prayer to prevent loops
  const triggeredAlarms = useRef<Set<string>>(new Set());

  // Initialize Audio
  useEffect(() => {
    audioRef.current = new Audio(ALARM_SOUND_URL);
  }, []);

  // Fetch Data
  const loadData = useCallback(async () => {
    const data = await fetchPrayerTimes(city);
    if (data) {
      const timings = data.data.timings;
      // Filter only mandatory prayers
      const requiredPrayers = ['Fajr', 'Dhuhr', 'Asr', 'Maghrib', 'Isha'];
      const prayerList: PrayerTime[] = requiredPrayers.map(name => ({
        name,
        time: timings[name],
        dateObj: parseTime(timings[name])
      }));
      setPrayers(prayerList);
    }
  }, [city]);

  useEffect(() => {
    loadData();
    // Refresh wisdom only on mount or city change to avoid spamming API
    fetchDailyWisdom().then(setWisdom);
  }, [loadData]);

  // Wake Lock for "Background" simulation
  const requestWakeLock = async () => {
    if ('wakeLock' in navigator) {
      try {
        const lock = await navigator.wakeLock.request('screen');
        setWakeLock(lock);
        lock.addEventListener('release', () => {
          setWakeLock(null);
        });
      } catch (err) {
        console.error(`${err} - Wake Lock failed`);
      }
    }
  };

  // Timer Logic
  useEffect(() => {
    const timer = setInterval(() => {
      const now = new Date();
      setCurrentTime(now);

      // Determine next prayer
      if (prayers.length > 0) {
        let foundNext = false;
        
        prayers.forEach((prayer, index) => {
          if (!prayer.dateObj) return;
          
          const prayerTime = new Date(prayer.dateObj);
          // If the prayer time in our object is earlier than now today, it's passed.
          // However, parseTime creates a date for TODAY.
          // If we are late at night, Isha might be passed.
          
          // Re-evaluate dateObj relative to current 'now' to be safe
          const pDate = new Date();
          const [h, m] = prayer.time.split(':').map(Number);
          pDate.setHours(h, m, 0, 0);

          if (pDate > now && !foundNext) {
            setNextPrayerIndex(index);
            foundNext = true;
          }

          // ALARM CHECK
          if (isAlarmEnabled) {
            const timeDiff = pDate.getTime() - now.getTime();
            const minutesDiff = Math.floor(timeDiff / 1000 / 60);
            
            // Check for 10 minutes prior
            const alarmKey = `${city.name}-${prayer.name}-${now.getDate()}`;
            
            if (minutesDiff === 10 && !triggeredAlarms.current.has(alarmKey)) {
              triggerAlarm(prayer.name);
              triggeredAlarms.current.add(alarmKey);
            }
          }
        });

        // If no next prayer found today, it means next is Fajr tomorrow
        if (!foundNext) {
          setNextPrayerIndex(0); // Cycle back to Fajr
        }
      }
    }, 1000);

    return () => clearInterval(timer);
  }, [prayers, isAlarmEnabled, city.name]);

  const triggerAlarm = (prayerName: string) => {
    // 1. Play Audio
    if (audioRef.current) {
      audioRef.current.play().catch(e => console.log("Audio play blocked", e));
    }

    // 2. Browser Notification
    if (Notification.permission === 'granted') {
      notificationRef.current = new Notification('Prayer Alert', {
        body: `10 minutes remaining for ${prayerName} prayer in ${city.name}.`,
        icon: 'https://cdn-icons-png.flaticon.com/512/2884/2884666.png'
      });
    }
  };

  const toggleAlarm = () => {
    const newState = !isAlarmEnabled;
    setIsAlarmEnabled(newState);
    
    if (newState) {
      // Request permissions
      if (Notification.permission !== 'granted') {
        Notification.requestPermission();
      }
      // Play silent sound to unlock audio context on mobile
      if (audioRef.current) {
        audioRef.current.play().then(() => {
          audioRef.current?.pause();
          audioRef.current!.currentTime = 0;
        }).catch(console.error);
      }
      requestWakeLock();
    } else {
        if (wakeLock) {
            wakeLock.release();
        }
    }
  };

  const formatTimeRemaining = () => {
    if (nextPrayerIndex === -1 || prayers.length === 0) return "--:--:--";
    
    const nextPrayer = prayers[nextPrayerIndex];
    if (!nextPrayer || !nextPrayer.dateObj) return "--:--:--";

    let target = new Date();
    const [h, m] = nextPrayer.time.split(':').map(Number);
    target.setHours(h, m, 0, 0);

    // If target is in the past (e.g. next is Fajr tomorrow), add a day
    if (target < currentTime && nextPrayerIndex === 0) {
       target.setDate(target.getDate() + 1);
    }

    const diff = target.getTime() - currentTime.getTime();
    if (diff < 0) return "00:00:00";

    const hours = Math.floor(diff / (1000 * 60 * 60));
    const minutes = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
    const seconds = Math.floor((diff % (1000 * 60)) / 1000);

    return `${hours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
  };

  return (
    <div className="min-h-screen pb-12 bg-slate-50 relative overflow-x-hidden font-sans">
      
      {/* Header */}
      <header className="sticky top-0 z-40 bg-white/80 backdrop-blur-md border-b border-slate-200 px-6 py-4 flex justify-between items-center shadow-sm">
        <div>
          <h1 className="text-xl font-bold text-slate-800 tracking-tight flex items-center gap-2">
            <Moon className="w-5 h-5 text-emerald-600 fill-emerald-600" />
            PakPrayer
          </h1>
          <p className="text-xs text-slate-500 font-medium">{city.name}, Pakistan</p>
        </div>
        <button 
          onClick={() => setIsSettingsOpen(true)}
          className="p-2 bg-slate-100 hover:bg-slate-200 rounded-full transition-colors text-slate-600"
        >
          <Settings className="w-5 h-5" />
        </button>
      </header>

      {/* Hero / Countdown */}
      <div className="px-6 py-8 bg-gradient-to-br from-emerald-600 to-teal-700 text-white rounded-b-[2.5rem] shadow-xl shadow-emerald-200 mb-8 mx-0 relative overflow-hidden">
        
        {/* Decorative Circles */}
        <div className="absolute top-0 right-0 -mr-8 -mt-8 w-32 h-32 bg-white/10 rounded-full blur-2xl"></div>
        <div className="absolute bottom-0 left-0 -ml-8 -mb-8 w-24 h-24 bg-white/10 rounded-full blur-xl"></div>

        <div className="relative z-10 flex flex-col items-center justify-center text-center">
          <span className="text-emerald-100 text-sm font-medium uppercase tracking-widest mb-2">
            {nextPrayerIndex !== -1 ? `Next is ${prayers[nextPrayerIndex]?.name}` : 'Loading...'}
          </span>
          <div className="text-6xl font-mono font-bold tracking-tighter mb-2 tabular-nums">
            {formatTimeRemaining()}
          </div>
          <p className="text-emerald-100/80 text-sm flex items-center gap-2">
            Current Time: {currentTime.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
          </p>

          {!isAlarmEnabled && (
            <button 
                onClick={toggleAlarm}
                className="mt-6 flex items-center gap-2 px-4 py-2 bg-white/20 hover:bg-white/30 rounded-full backdrop-blur-sm transition text-sm font-medium"
            >
                <Volume2 className="w-4 h-4" />
                Enable Alarms
            </button>
          )}
             {isAlarmEnabled && (
            <div className="mt-6 flex items-center gap-2 px-4 py-2 bg-emerald-500/40 border border-emerald-400/30 rounded-full backdrop-blur-sm text-sm font-medium text-emerald-50">
                <ShieldAlert className="w-4 h-4" />
                Alarm Active
            </div>
          )}
        </div>
      </div>

      {/* Prayer List */}
      <div className="px-4 max-w-lg mx-auto space-y-3">
        {prayers.map((prayer, idx) => {
            // Determine if passed
            let isPassed = false;
            const pDate = new Date();
            const [h, m] = prayer.time.split(':').map(Number);
            pDate.setHours(h, m, 0, 0);
            
            if (pDate < currentTime) isPassed = true;
            // Correction for Fajr if it's very early and we are late night? 
            // Simplified: if index < nextPrayerIndex, it's passed.
            // Exception: If next is Fajr (0) and we are at Isha time (4), all 0-4 passed? No.
            // If next is Fajr (0), then everything 0-4 today is passed.
            
            // Simple logic based on sorted order and current index
            if (nextPrayerIndex !== -1) {
                if (nextPrayerIndex === 0 && idx > 0) isPassed = true; // Late night, all passed except tomorrow's fajr
                else if (idx < nextPrayerIndex) isPassed = true;
            }

            return (
                <PrayerCard
                key={prayer.name}
                prayer={prayer}
                isNext={idx === nextPrayerIndex}
                isPassed={isPassed}
                isActive={idx === nextPrayerIndex}
                alarmEnabled={isAlarmEnabled}
                />
            );
        })}
      </div>

      {/* Gemini Daily Wisdom */}
      <div className="mt-8 mx-4 max-w-lg md:mx-auto">
        <div className="bg-gradient-to-r from-amber-50 to-orange-50 rounded-2xl p-6 border border-orange-100 shadow-sm relative">
           <div className="absolute top-0 left-6 -translate-y-1/2 bg-white p-2 rounded-full border border-orange-100 shadow-sm">
             <Sun className="w-5 h-5 text-orange-400 fill-orange-400" />
           </div>
           <h3 className="font-bold text-slate-800 mb-2 mt-2">Daily Wisdom</h3>
           <p className="text-slate-600 text-sm leading-relaxed italic">
             "{wisdom}"
           </p>
           <div className="mt-3 flex justify-end">
             <span className="text-[10px] text-orange-400 font-medium uppercase tracking-wider">Generated by Gemini</span>
           </div>
        </div>
      </div>

      {/* Disclaimer */}
      <div className="mt-8 text-center px-6">
        <p className="text-xs text-slate-400">
          Note: For alarms to work accurately, please keep this tab open. 
          Aladhan.com used for calculation (Karachi method).
        </p>
      </div>

      {/* Settings Modal */}
      <SettingsModal
        isOpen={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
        selectedCity={city}
        onCitySelect={(c) => {
            setCity(c);
            setIsSettingsOpen(false);
        }}
        isAlarmEnabled={isAlarmEnabled}
        onToggleAlarm={toggleAlarm}
      />

    </div>
  );
};

export default App;
