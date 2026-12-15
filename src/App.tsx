import React, { useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, User } from 'firebase/auth';
import { collection, limit, onSnapshot, query, where } from 'firebase/firestore';
import {
  FileText,
  Gamepad2,
  HeartHandshake,
  LayoutDashboard,
  Lock,
  Menu,
  PackageSearch,
  ScanSearch,
  Shield,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { verifyBiometricPasskey } from './lib/biometric';
import { auth, db, googleProvider, handleFirestoreError, OperationType } from './lib/firebase';
import { speakMessage, useVoiceAssistant } from './lib/voiceAssistant';
import {
  bootstrapUserRecords,
  fetchComplianceLogs,
  fetchIncidentReports,
  fetchLeaderboardAndTeam,
  fetchUserScans,
} from './lib/firestoreService';
import {
  ComplianceLogRecord,
  IncidentReportRecord,
  ThreatAlertRecord,
  ThreatScanRecord,
  UserPrivateInfo,
  UserProfile,
} from './types';
import { CommandDashboard } from './views/CommandDashboard';
import { FamilyProtectionView } from './views/FamilyProtectionView';
import { GovernanceAdminView } from './views/GovernanceAdminView';
import { ReportingAssistantView } from './views/ReportingAssistantView';
import { SpecializedScannersView } from './views/SpecializedScannersView';
import { ThreatScannerView } from './views/ThreatScannerView';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PWAInstallButton } from './components/PWAInstallButton';
import { TrainingArenaView } from './views/TrainingArenaView';

type ActiveTab =
  | 'dashboard'
  | 'scanner'
  | 'labs'
  | 'family'
  | 'reporting'
  | 'training'
  | 'governance';

interface ToastItem {
  id: string;
  message: string;
  tone: 'info' | 'danger' | 'success';
}

const SIDEBAR_ITEMS: Array<{
  id: ActiveTab;
  label: string;
  icon: React.FC<{ className?: string }>;
}> = [
  { id: 'dashboard', label: 'Command Dashboard', icon: LayoutDashboard },
  { id: 'scanner', label: 'Text, Email & QR', icon: ScanSearch },
  { id: 'labs', label: 'APK, Web & Voice', icon: PackageSearch },
  { id: 'family', label: 'Family Protection', icon: HeartHandshake },
  { id: 'reporting', label: 'Cybercrime Assistant', icon: FileText },
  { id: 'training', label: 'Training & Game', icon: Gamepad2 },
  { id: 'governance', label: 'Biometrics & RBAC', icon: Shield },
];

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const voice = useVoiceAssistant();

  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [privateInfo, setPrivateInfo] = useState<UserPrivateInfo | null>(null);
  const [biometricVerifiedSession, setBiometricVerifiedSession] = useState(false);

  const [alerts, setAlerts] = useState<ThreatAlertRecord[]>([]);
  const [scans, setScans] = useState<ThreatScanRecord[]>([]);
  const [reports, setReports] = useState<IncidentReportRecord[]>([]);
  const [complianceLogs, setComplianceLogs] = useState<ComplianceLogRecord[]>([]);
  const [teamAndLeaderboard, setTeamAndLeaderboard] = useState<UserProfile[]>([]);

  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [reportPrefill, setReportPrefill] = useState<{
    category: string;
    description: string;
    indicators: string[];
  } | null>(null);

  const initialAlertsLoadedRef = useRef(false);
  const knownAlertIdsRef = useRef<Set<string>>(new Set());

  const notify = useCallback((message: string, tone: 'info' | 'danger' | 'success' = 'info') => {
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-2), { id, message, tone }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 5000);
  }, []);

  const refreshWorkspaceData = useCallback(async (profile: UserProfile) => {
    const isStaff = ['admin', 'analyst', 'responder'].includes(profile.role);
    const isAdmin = profile.role === 'admin';
    const [scanRows, reportRows, logRows, teamRows] = await Promise.all([
      fetchUserScans(profile.uid, isStaff),
      fetchIncidentReports(profile.uid, isStaff),
      fetchComplianceLogs(profile.uid, isAdmin),
      fetchLeaderboardAndTeam(),
    ]);
    setScans(scanRows);
    setReports(reportRows);
    setComplianceLogs(logRows);
    setTeamAndLeaderboard(teamRows);
  }, []);

  // Auth Readiness Gate
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (user) {
        try {
          const { profile, privateInfo: priv } = await bootstrapUserRecords(user);
          setUserProfile(profile);
          setPrivateInfo(priv);
          await refreshWorkspaceData(profile);
        } catch (err) {
          notify(err instanceof Error ? err.message : 'Unable to load account records.', 'danger');
        }
      } else {
        setUserProfile(null);
        setPrivateInfo(null);
        setScans([]);
        setReports([]);
        setComplianceLogs([]);
        setTeamAndLeaderboard([]);
        setAlerts([]);
        setBiometricVerifiedSession(false);
        initialAlertsLoadedRef.current = false;
        knownAlertIdsRef.current.clear();
      }
      setAuthReady(true);
    });
    return unsubscribe;
  }, [notify, refreshWorkspaceData]);

  // Live Threat Alerts Subscription (gated on authReady + authenticated user)
  useEffect(() => {
    if (!authReady || !firebaseUser) return;
    const alertsPath = 'threatAlerts';
    const q = query(
      collection(db, alertsPath),
      where('status', 'in', ['active', 'contained', 'archived']),
      limit(50),
    );
    const toMillis = (ts: unknown): number => {
      if (!ts || typeof ts !== 'object') return 0;
      if ('toMillis' in ts && typeof (ts as { toMillis: () => number }).toMillis === 'function') {
        return (ts as { toMillis: () => number }).toMillis();
      }
      if ('seconds' in ts) {
        return Number((ts as { seconds: number }).seconds) * 1000;
      }
      return 0;
    };
    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const list = snapshot.docs
          .map((d) => d.data() as ThreatAlertRecord)
          .sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
        setAlerts(list);

        if (!initialAlertsLoadedRef.current) {
          list.forEach((a) => knownAlertIdsRef.current.add(a.id));
          initialAlertsLoadedRef.current = true;
        } else {
          for (const a of list) {
            if (!knownAlertIdsRef.current.has(a.id)) {
              knownAlertIdsRef.current.add(a.id);
              if (a.status === 'active') {
                notify(`Live Threat Alert: ${a.title} (${a.severity.toUpperCase()})`, 'danger');
                if (voice.autoRead && voice.supported) {
                  speakMessage(
                    `live_${a.id}`,
                    `${a.severity} threat alert: ${a.title}. ${a.summary}`,
                    voice.prescribedLanguage,
                    'Reading live threat alert',
                  );
                }
              }
            }
          }
        }
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, alertsPath);
      },
    );
    return unsubscribe;
  }, [authReady, firebaseUser, notify]);

  const handleSignIn = async () => {
    try {
      await signInWithPopup(auth, googleProvider);
      notify('Signed in securely.', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Sign-in cancelled or blocked.', 'danger');
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
    notify('Signed out.', 'info');
  };

  const handleQuickBiometricUnlock = async () => {
    if (!userProfile?.biometricCredentialId) return;
    try {
      const ok = await verifyBiometricPasskey(userProfile.biometricCredentialId);
      if (ok) {
        setBiometricVerifiedSession(true);
        notify('Biometric identity verified for this session.', 'success');
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Biometric verification failed.', 'danger');
    }
  };

  const navigateTo = (tab: string) => {
    setActiveTab(tab as ActiveTab);
    setMobileMenuOpen(false);
  };

  return (
    <div className="min-h-screen bg-[#060911] text-slate-100 flex flex-col">
      {/* Top Bar Contract: 3 zones separated by gap-8 */}
      <header className="sticky top-0 z-30 bg-[#060911]/95 backdrop-blur border-b border-slate-800/90 px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
        {/* Zone 1: Single-line Brand Wordmark */}
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            aria-label="Toggle workspace menu"
            onClick={() => setMobileMenuOpen((o) => !o)}
            className="lg:hidden p-2 rounded-lg text-slate-300 hover:text-white hover:bg-slate-900"
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              setActiveTab('dashboard');
            }}
            className="text-lg font-bold tracking-tight text-slate-50 whitespace-nowrap shrink-0"
          >
            CyberSecure
          </a>
        </div>

        {/* Zone 2: 5 concise single-line nav links */}
        <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-400">
          <button
            type="button"
            onClick={() => setActiveTab('dashboard')}
            className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors ${
              activeTab === 'dashboard'
                ? 'text-cyan-400 border-cyan-400'
                : 'border-transparent hover:text-slate-100'
            }`}
          >
            Dashboard
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('scanner')}
            className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors ${
              activeTab === 'scanner' || activeTab === 'labs'
                ? 'text-cyan-400 border-cyan-400'
                : 'border-transparent hover:text-slate-100'
            }`}
          >
            Threat Lab
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('family')}
            className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors ${
              activeTab === 'family'
                ? 'text-cyan-400 border-cyan-400'
                : 'border-transparent hover:text-slate-100'
            }`}
          >
            Family Mode
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('training')}
            className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors ${
              activeTab === 'training'
                ? 'text-cyan-400 border-cyan-400'
                : 'border-transparent hover:text-slate-100'
            }`}
          >
            Training
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('governance')}
            className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors ${
              activeTab === 'governance'
                ? 'text-cyan-400 border-cyan-400'
                : 'border-transparent hover:text-slate-100'
            }`}
          >
            Governance
          </button>
        </nav>

        {/* Zone 3: 1 primary action */}
        <div className="flex items-center shrink-0">
          {firebaseUser ? (
            <button
              type="button"
              onClick={handleSignOut}
              className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-medium text-slate-200 transition-colors whitespace-nowrap shrink-0"
            >
              Sign Out
            </button>
          ) : (
            <button
              type="button"
              onClick={handleSignIn}
              className="px-4 py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
            >
              Sign In
            </button>
          )}
        </div>
      </header>

      {/* Main Workspace Layout: Sidebar + Viewport */}
      <div className="flex-1 flex max-w-[1440px] w-full mx-auto">
        {/* Desktop Sidebar */}
        <aside className="hidden lg:flex w-64 shrink-0 flex-col justify-between border-r border-slate-800/90 bg-[#080C16] p-4">
          <div className="space-y-1">
            {SIDEBAR_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-[#131B2E] text-cyan-300 border border-cyan-500/30'
                      : 'text-slate-400 hover:text-slate-100 hover:bg-slate-900/60 border border-transparent'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </div>

          <div className="pt-4 border-t border-slate-800/80 space-y-3">
            {userProfile ? (
              <div className="p-3.5 rounded-lg bg-[#0D1320] border border-slate-800 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-100 truncate">
                    {userProfile.displayName}
                  </span>
                  <span className="text-[11px] font-mono uppercase text-cyan-400">
                    {userProfile.role}
                  </span>
                </div>
                <p className="text-xs text-slate-400 font-mono tabular-nums">
                  {userProfile.points} pts · {userProfile.badges.length} badges
                </p>
                {userProfile.biometricEnabled && !biometricVerifiedSession && (
                  <button
                    type="button"
                    onClick={handleQuickBiometricUnlock}
                    className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/40 text-xs font-medium text-cyan-300"
                  >
                    <Lock className="w-3.5 h-3.5" />
                    Verify Biometric
                  </button>
                )}
              </div>
            ) : (
              <div className="p-3.5 rounded-lg bg-[#0D1320] border border-slate-800 space-y-2">
                <p className="text-xs text-slate-300">
                  Sign in with Google to save threat scans, earn badges, and access live alerts.
                </p>
                <button
                  type="button"
                  onClick={handleSignIn}
                  className="w-full py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-semibold"
                >
                  Sign In with Google
                </button>
              </div>
            )}
            <PWAInstallButton />
          </div>
        </aside>

        {/* Mobile Drawer */}
        {mobileMenuOpen && (
          <div className="lg:hidden fixed inset-0 top-16 z-40 bg-[#060911]/95 p-4 space-y-2 overflow-y-auto">
            {SIDEBAR_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigateTo(item.id)}
                  className={`w-full flex items-center gap-3 px-4 py-3 rounded-lg text-sm font-medium ${
                    active ? 'bg-[#131B2E] text-cyan-300' : 'text-slate-300 hover:bg-slate-900'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span>{item.label}</span>
                </button>
              );
            })}
            <div className="pt-3 border-t border-slate-800">
              <PWAInstallButton />
            </div>
          </div>
        )}

        {/* Main Content Viewport */}
        <main className="flex-1 min-w-0 p-4 sm:p-6 lg:p-8">
          {activeTab === 'dashboard' && (
            <CommandDashboard
              userProfile={userProfile}
              alerts={alerts}
              scans={scans}
              onNavigate={navigateTo}
              onNotify={notify}
            />
          )}

          {activeTab === 'scanner' && (
            <ThreatScannerView
              userProfile={userProfile}
              onNotify={notify}
              onScanSaved={() => {
                if (userProfile) refreshWorkspaceData(userProfile);
              }}
              onEscalateToReport={(prefill) => {
                setReportPrefill(prefill);
                setActiveTab('reporting');
              }}
            />
          )}

          {activeTab === 'labs' && (
            <SpecializedScannersView
              userProfile={userProfile}
              onNotify={notify}
              onScanSaved={() => {
                if (userProfile) refreshWorkspaceData(userProfile);
              }}
            />
          )}

          {activeTab === 'family' && (
            <FamilyProtectionView
              userProfile={userProfile}
              privateInfo={privateInfo}
              onNotify={notify}
              onChecklistUpdated={(nextChecklist) => {
                if (privateInfo) {
                  setPrivateInfo({ ...privateInfo, familyChecklist: nextChecklist });
                }
              }}
            />
          )}

          {activeTab === 'reporting' && (
            <ReportingAssistantView
              userProfile={userProfile}
              reports={reports}
              prefill={reportPrefill}
              onReportCreated={() => {
                if (userProfile) refreshWorkspaceData(userProfile);
              }}
              onNotify={notify}
            />
          )}

          {activeTab === 'training' && (
            <TrainingArenaView
              userProfile={userProfile}
              leaderboard={teamAndLeaderboard}
              onProfileUpdated={(next) => {
                if (userProfile) {
                  const updated = { ...userProfile, ...next };
                  setUserProfile(updated);
                  fetchLeaderboardAndTeam().then(setTeamAndLeaderboard);
                }
              }}
              onNotify={notify}
            />
          )}

          {activeTab === 'governance' && (
            <GovernanceAdminView
              userProfile={userProfile}
              privateInfo={privateInfo}
              teamMembers={teamAndLeaderboard}
              complianceLogs={complianceLogs}
              biometricVerifiedSession={biometricVerifiedSession}
              onBiometricVerified={setBiometricVerifiedSession}
              onRefreshGovernance={() => {
                if (userProfile) refreshWorkspaceData(userProfile);
              }}
              onProfileUpdated={(next) => {
                if (userProfile) setUserProfile({ ...userProfile, ...next });
              }}
              onNotify={notify}
            />
          )}
        </main>
      </div>

      {/* Real-Time Alert Toast Notifications */}
      <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 max-w-sm w-full pointer-events-none px-4 sm:px-0">
        <AnimatePresence>
          {toasts.map((t) => (
            <motion.div
              key={t.id}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 8 }}
              transition={{ duration: 0.18 }}
              className={`pointer-events-auto p-3.5 rounded-lg border text-xs font-medium shadow-lg flex items-center justify-between gap-3 ${
                t.tone === 'danger'
                  ? 'bg-[#1F0B10] border-red-500/50 text-red-100'
                  : t.tone === 'success'
                    ? 'bg-[#081C15] border-emerald-500/50 text-emerald-100'
                    : 'bg-[#0D1320] border-cyan-500/40 text-slate-100'
              }`}
            >
              <span>{t.message}</span>
              <button
                type="button"
                onClick={() => setToasts((prev) => prev.filter((item) => item.id !== t.id))}
                className="text-slate-400 hover:text-white shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
      {(voice.speakingId || voice.loadingId) && (
        <div className="fixed bottom-4 left-4 z-50 flex items-center gap-3 rounded-xl bg-[#0D1320] border border-cyan-500/50 px-4 py-2.5 shadow-2xl">
          <Volume2 className="w-4 h-4 text-cyan-400 animate-pulse shrink-0" />
          <span className="text-xs font-medium text-slate-100">
            {voice.loadingId
              ? 'Preparing voice audio...'
              : voice.activeLabel || 'Voice Assistant Active'}
          </span>
          <button
            type="button"
            onClick={voice.stop}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-red-500 hover:bg-red-400 text-slate-950 text-xs font-semibold"
          >
            <VolumeX className="w-3.5 h-3.5" />
            Stop
          </button>
        </div>
      )}
      <OfflineIndicator />
    </div>
  );
}
