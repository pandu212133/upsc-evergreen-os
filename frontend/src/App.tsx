import { BookMarked, Brain, CalendarClock, Compass, FileUp, Lock, Newspaper, Search, Unlock } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { ExamTrack } from './db/syllabus';
import { BriefingPage } from './pages/BriefingPage';
import { ClipperPage } from './pages/ClipperPage';
import { DigestPage } from './pages/DigestPage';
import { NotesPage } from './pages/NotesPage';
import { RecallPage } from './pages/RecallPage';
import { ResearchPage } from './pages/ResearchPage';
import { SettingsPage } from './pages/SettingsPage';
import { TodayPage } from './pages/TodayPage';

type TabKey = 'today' | 'digest' | 'notes' | 'clipper' | 'recall' | 'research' | 'briefing' | 'settings';

export function App() {
  const [tab, setTab] = useState<TabKey>('today');
  const [nimKey, setNimKey] = useState<string | null>(null);
  const [refreshSignal, setRefreshSignal] = useState(0);
  const [theme, setTheme] = useState<'system' | 'light' | 'dark'>(
    () => (localStorage.getItem('upsc_os_theme') as 'system' | 'light' | 'dark') || 'system'
  );
  const [fontSize, setFontSize] = useState<'sm' | 'md' | 'lg'>(
    () => (localStorage.getItem('upsc_os_font_size') as 'sm' | 'md' | 'lg') || 'md'
  );
  const [examTrack, setExamTrack] = useState<ExamTrack>(
    () => (localStorage.getItem('upsc_os_exam_track') as ExamTrack) || 'BOTH'
  );

  useEffect(() => {
    localStorage.setItem('upsc_os_exam_track', examTrack);
  }, [examTrack]);

  useEffect(() => {
    localStorage.setItem('upsc_os_theme', theme);
    const resolved =
      theme === 'system'
        ? window.matchMedia('(prefers-color-scheme: dark)').matches
          ? 'dark'
          : 'light'
        : theme;
    document.documentElement.setAttribute('data-theme', resolved);
  }, [theme]);

  useEffect(() => {
    localStorage.setItem('upsc_os_font_size', fontSize);
    const scale = fontSize === 'sm' ? '0.92' : fontSize === 'lg' ? '1.12' : '1';
    document.documentElement.style.setProperty('--font-scale', scale);
  }, [fontSize]);

  const navItems: Array<{ key: TabKey; label: string; icon: React.ReactNode }> = [
    { key: 'today', label: 'Today', icon: <Compass size={18} /> },
    { key: 'digest', label: 'Digest', icon: <Newspaper size={18} /> },
    { key: 'notes', label: 'Notes', icon: <BookMarked size={18} /> },
    { key: 'clipper', label: 'Clip/PDF', icon: <FileUp size={18} /> },
    { key: 'recall', label: 'Practice', icon: <Brain size={18} /> },
    { key: 'research', label: 'Research', icon: <Search size={18} /> },
    { key: 'briefing', label: '12h Brief', icon: <CalendarClock size={18} /> },
  ];

  const triggerRefresh = () => setRefreshSignal((c) => c + 1);

  return (
    <div className="app-shell">
      <header className="top-header">
        <div className="brand">
          <div>
            <div className="brand-title">UPSC Evergreen OS</div>
            <div className="brand-sub">AIR-1 Dual-Track Study Engine</div>
          </div>
        </div>

        <nav className="desktop-nav">
          {navItems.map((item) => (
            <button
              key={item.key}
              className={`nav-item ${tab === item.key ? 'active' : ''}`}
              onClick={() => setTab(item.key)}
            >
              {item.icon}
              <span>{item.label}</span>
            </button>
          ))}
        </nav>

        <button
          className={`vault-pill ${nimKey ? 'unlocked' : ''}`}
          onClick={() => setTab('settings')}
          title="Open AI Vault & Settings"
        >
          {nimKey ? <Unlock size={14} /> : <Lock size={14} />}
          <span>{nimKey ? 'NIM Ready' : 'Unlock Vault'}</span>
        </button>
      </header>

      <main className="main-content">
        {tab === 'today' && (
          <TodayPage refreshSignal={refreshSignal} examTrack={examTrack} onNavigate={setTab} />
        )}
        {tab === 'digest' && (
          <DigestPage
            nimKey={nimKey}
            onOpenVault={() => setTab('settings')}
            onNoteSaved={triggerRefresh}
          />
        )}
        {tab === 'notes' && <NotesPage refreshSignal={refreshSignal} examTrack={examTrack} />}
        {tab === 'clipper' && (
          <ClipperPage
            nimKey={nimKey}
            onOpenVault={() => setTab('settings')}
            onNoteSaved={triggerRefresh}
          />
        )}
        {tab === 'research' && (
          <ResearchPage
            nimKey={nimKey}
            onOpenVault={() => setTab('settings')}
            onNoteSaved={triggerRefresh}
          />
        )}
        {tab === 'briefing' && (
          <BriefingPage
            nimKey={nimKey}
            onOpenVault={() => setTab('settings')}
            onNoteSaved={triggerRefresh}
          />
        )}
        {tab === 'recall' && (
          <RecallPage
            refreshSignal={refreshSignal}
            onImported={triggerRefresh}
            nimKey={nimKey}
            onOpenVault={() => setTab('settings')}
          />
        )}
        {tab === 'settings' && (
          <SettingsPage
            nimKey={nimKey}
            onSetNimKey={setNimKey}
            theme={theme}
            onChangeTheme={setTheme}
            fontSize={fontSize}
            onChangeFontSize={setFontSize}
            examTrack={examTrack}
            onChangeExamTrack={setExamTrack}
          />
        )}
      </main>

      <nav className="bottom-nav" aria-label="Primary Navigation">
        {navItems.map((item) => (
          <button
            key={item.key}
            className={`nav-item ${tab === item.key ? 'active' : ''}`}
            onClick={() => setTab(item.key)}
          >
            {item.icon}
            <span>{item.label}</span>
          </button>
        ))}
      </nav>
    </div>
  );
}

export default App;
