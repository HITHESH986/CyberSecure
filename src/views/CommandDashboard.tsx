import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Plus,
  ShieldCheck,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import {
  publishThreatAlert,
  seedSampleThreatTrends,
  updateThreatAlertStatus,
} from '../lib/firestoreService';
import { useVoiceAssistant } from '../lib/voiceAssistant';
import {
  LANGUAGE_OPTIONS,
  LanguageCode,
  ThreatAlertRecord,
  ThreatScanRecord,
  UserProfile,
} from '../types';

interface CommandDashboardProps {
  userProfile: UserProfile | null;
  alerts: ThreatAlertRecord[];
  scans: ThreatScanRecord[];
  onNavigate: (tab: string) => void;
  onNotify: (msg: string, tone?: 'info' | 'danger' | 'success') => void;
}

const VECTORS: ThreatAlertRecord['vector'][] = [
  'Digital Arrest',
  'Phishing Email',
  'QR Quishing',
  'Malicious APK',
  'Fake Website',
  'AI Voice Scam',
  'Regional Scam',
];

export const CommandDashboard: React.FC<CommandDashboardProps> = ({
  userProfile,
  alerts,
  scans,
  onNavigate,
  onNotify,
}) => {
  const voice = useVoiceAssistant();
  const [filterVector, setFilterVector] = useState<string>('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [showPublishForm, setShowPublishForm] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [busyAlertId, setBusyAlertId] = useState<string | null>(null);

  const [newTitle, setNewTitle] = useState('');
  const [newVector, setNewVector] = useState<ThreatAlertRecord['vector']>('Digital Arrest');
  const [newSeverity, setNewSeverity] = useState<ThreatAlertRecord['severity']>('high');
  const [newRegion, setNewRegion] = useState('Bengaluru · National');
  const [newSummary, setNewSummary] = useState('');
  const [newIndicators, setNewIndicators] = useState('');

  const activeAlerts = useMemo(
    () => alerts.filter((a) => a.status === 'active'),
    [alerts],
  );

  const avgRisk = useMemo(() => {
    if (scans.length === 0) return 0;
    const sum = scans.reduce((acc, s) => acc + (s.riskScore || 0), 0);
    return Math.round(sum / scans.length);
  }, [scans]);

  const containedCount = useMemo(
    () =>
      scans.filter((s) => s.containmentStatus === 'quarantined' || s.containmentStatus === 'resolved')
        .length + alerts.filter((a) => a.status === 'contained').length,
    [scans, alerts],
  );

  const vectorDistribution = useMemo(() => {
    const counts = new Map<string, number>();
    for (const v of VECTORS) counts.set(v, 0);
    for (const a of alerts) {
      counts.set(a.vector, (counts.get(a.vector) || 0) + 1);
    }
    for (const s of scans) {
      const mapped =
        s.scanType === 'email'
          ? 'Phishing Email'
          : s.scanType === 'qr_code'
            ? 'QR Quishing'
            : s.scanType === 'apk'
              ? 'Malicious APK'
              : s.scanType === 'website'
                ? 'Fake Website'
                : s.scanType === 'voice'
                  ? 'AI Voice Scam'
                  : s.scanType === 'regional'
                    ? 'Regional Scam'
                    : 'Digital Arrest';
      counts.set(mapped, (counts.get(mapped) || 0) + 1);
    }
    const entries = Array.from(counts.entries());
    const maxVal = Math.max(1, ...entries.map(([, c]) => c));
    return entries.map(([label, count]) => ({
      label,
      count,
      pct: Math.round((count / maxVal) * 100),
    }));
  }, [alerts, scans]);

  const filteredAlerts = useMemo(() => {
    return alerts.filter((a) => {
      if (filterVector !== 'all' && a.vector !== filterVector) return false;
      if (searchTerm.trim()) {
        const q = searchTerm.toLowerCase();
        return (
          a.title.toLowerCase().includes(q) ||
          a.summary.toLowerCase().includes(q) ||
          a.region.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [alerts, filterVector, searchTerm]);

  const handleSeedTrends = async () => {
    if (!userProfile) {
      onNotify('Sign in to publish community threat trends.', 'danger');
      return;
    }
    setSeeding(true);
    try {
      await seedSampleThreatTrends(userProfile.uid);
      onNotify('Threat trend intelligence feed populated.', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to populate threat trends.', 'danger');
    } finally {
      setSeeding(false);
    }
  };

  const handlePublishAlert = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userProfile) {
      onNotify('Please sign in first.', 'danger');
      return;
    }
    if (newTitle.trim().length < 3 || newSummary.trim().length < 5) {
      onNotify('Enter a title and summary for the threat alert.', 'danger');
      return;
    }
    try {
      await publishThreatAlert({
        reporterId: userProfile.uid,
        title: newTitle.trim(),
        vector: newVector,
        severity: newSeverity,
        region: newRegion.trim() || 'National',
        summary: newSummary.trim(),
        indicators: newIndicators
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
      });
      setNewTitle('');
      setNewSummary('');
      setNewIndicators('');
      setShowPublishForm(false);
      onNotify('Real-time threat alert published to all connected dashboards.', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to publish alert.', 'danger');
    }
  };

  const handleContainAlert = async (alertId: string) => {
    if (!userProfile) {
      onNotify('Sign in to contain active alerts.', 'danger');
      return;
    }
    setBusyAlertId(alertId);
    try {
      await updateThreatAlertStatus(alertId, 'contained', userProfile.uid);
      onNotify('Threat alert marked as contained and logged to GDPR/HIPAA audit trail.', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not update alert status.', 'danger');
    } finally {
      setBusyAlertId(null);
    }
  };

  const exportCsvReport = () => {
    const headers = ['RecordType', 'ID', 'TitleOrCategory', 'VectorOrType', 'Severity', 'ScoreOrRegion', 'Status'];
    const rows = [
      ...alerts.map((a) => [
        'ThreatAlert',
        a.id,
        `"${a.title.replace(/"/g, '""')}"`,
        a.vector,
        a.severity,
        `"${a.region.replace(/"/g, '""')}"`,
        a.status,
      ]),
      ...scans.map((s) => [
        'ThreatScan',
        s.id,
        `"${s.category.replace(/"/g, '""')}"`,
        s.scanType,
        s.severity,
        String(s.riskScore),
        s.containmentStatus,
      ]),
    ];
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `cybersecure-threat-report-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify('Threat report exported as CSV.', 'success');
  };

  const exportJsonReport = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      platform: 'CyberSecure',
      summary: {
        activeAlerts: activeAlerts.length,
        totalScans: scans.length,
        averageRiskScore: avgRisk,
        containedThreats: containedCount,
      },
      alerts,
      scans,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `cybersecure-threat-report-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify('Threat report exported as JSON.', 'success');
  };

  return (
    <div className="space-y-8">
      {/* Hero Split */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch bg-[#0D1320] border border-slate-800/90 rounded-xl overflow-hidden">
        <div className="lg:col-span-7 p-6 sm:p-8 flex flex-col justify-between gap-6">
          <div className="space-y-4">
            <p className="text-xs font-medium text-cyan-400 tracking-wide">
              Cyber Security Awareness &amp; Rapid Containment
            </p>
            <h1 className="text-2xl sm:text-4xl font-bold text-slate-50 leading-tight max-w-2xl">
              Detect Phishing, Digital Arrest Scams, and Malicious Apps in Seconds
            </h1>
            <p className="text-sm sm:text-base text-slate-300 max-w-xl leading-relaxed">
              Analyze suspicious texts, emails, QR codes, Android APKs, lookalike websites, and voice recordings with multilingual guidance for teams and families.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => onNavigate('scanner')}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-sm transition-colors whitespace-nowrap shrink-0"
            >
              <Zap className="w-4 h-4" />
              Analyze Suspected Threat
            </button>
            <button
              type="button"
              onClick={() => onNavigate('family')}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 font-medium text-sm transition-colors whitespace-nowrap shrink-0"
            >
              Open Family Protection
            </button>
            <button
              type="button"
              onClick={() => onNavigate('reporting')}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 font-medium text-sm transition-colors whitespace-nowrap shrink-0"
            >
              Report Cybercrime
            </button>
          </div>
        </div>
        <div className="lg:col-span-5 relative min-h-[220px] bg-slate-950">
          <img
            src="/src/assets/images/hero_cyber_shield_1796907293906.jpg"
            alt="Architectural cyber defense shield visualization"
            referrerPolicy="no-referrer"
            className="w-full h-full lg:h-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#0D1320]/80 via-transparent to-transparent pointer-events-none" />
        </div>
      </section>

      {/* 4-Column KPI Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-[#0D1320] border border-slate-800/90 rounded-xl p-5 space-y-1.5">
          <p className="text-xs text-slate-400">Active Threat Alerts</p>
          <p className="text-3xl font-bold text-slate-50 font-mono tabular-nums">
            {activeAlerts.length}
          </p>
          <p className="text-xs text-red-400">Live community &amp; SOC alerts</p>
        </div>
        <div className="bg-[#0D1320] border border-slate-800/90 rounded-xl p-5 space-y-1.5">
          <p className="text-xs text-slate-400">Inspected Artifacts</p>
          <p className="text-3xl font-bold text-slate-50 font-mono tabular-nums">
            {scans.length}
          </p>
          <p className="text-xs text-cyan-400">Text · Email · QR · APK · Voice</p>
        </div>
        <div className="bg-[#0D1320] border border-slate-800/90 rounded-xl p-5 space-y-1.5">
          <p className="text-xs text-slate-400">Mean Threat Risk Score</p>
          <p className="text-3xl font-bold text-slate-50 font-mono tabular-nums">
            {avgRisk}
            <span className="text-sm font-normal text-slate-400"> / 100</span>
          </p>
          <p className="text-xs text-amber-400">Calibrated heuristic + AI index</p>
        </div>
        <div className="bg-[#0D1320] border border-slate-800/90 rounded-xl p-5 space-y-1.5">
          <p className="text-xs text-slate-400">Threats Contained</p>
          <p className="text-3xl font-bold text-slate-50 font-mono tabular-nums">
            {containedCount}
          </p>
          <p className="text-xs text-emerald-400">GDPR &amp; HIPAA audit logged</p>
        </div>
      </section>

      {/* Main Analytics + Live Threat Feed Grid */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Vector Breakdown & Export */}
        <div className="lg:col-span-5 bg-[#0D1320] border border-slate-800/90 rounded-xl p-6 space-y-6">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h2 className="text-lg font-semibold text-slate-100">01. Threat Vector Trends</h2>
              <p className="text-xs text-slate-400 mt-0.5">Live distribution across alerts and scans</p>
            </div>
          </div>

          <div className="space-y-3.5">
            {vectorDistribution.map((item) => (
              <div key={item.label} className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-300 font-medium">{item.label}</span>
                  <span className="font-mono tabular-nums text-slate-400">{item.count}</span>
                </div>
                <div className="h-2 bg-slate-900 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-cyan-500 rounded-full transition-all duration-300"
                    style={{ width: `${Math.max(4, item.pct)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>

          <div className="pt-4 border-t border-slate-800/80 space-y-3">
            <h3 className="text-sm font-semibold text-slate-200">Export Compliance &amp; Threat Reports</h3>
            <div className="flex flex-wrap gap-2.5">
              <button
                type="button"
                onClick={exportCsvReport}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-medium text-slate-200 transition-colors whitespace-nowrap shrink-0"
              >
                <FileSpreadsheet className="w-4 h-4 text-emerald-400" />
                Export CSV
              </button>
              <button
                type="button"
                onClick={exportJsonReport}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-medium text-slate-200 transition-colors whitespace-nowrap shrink-0"
              >
                <Download className="w-4 h-4 text-cyan-400" />
                Export JSON
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-medium text-slate-200 transition-colors whitespace-nowrap shrink-0"
              >
                Print Brief
              </button>
            </div>
          </div>
        </div>

        {/* Real-Time Alert Stream */}
        <div className="lg:col-span-7 bg-[#0D1320] border border-slate-800/90 rounded-xl p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold text-slate-100">02. Real-Time Scam &amp; Phishing Alerts</h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Synchronized live across connected team members
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Prescribed voice language"
                value={voice.prescribedLanguage}
                onChange={(e) => {
                  voice.stop();
                  voice.setPrescribedLanguage(e.target.value as LanguageCode);
                }}
                className="px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs text-slate-200 focus:outline-none focus:border-cyan-500"
              >
                {LANGUAGE_OPTIONS.map((opt) => (
                  <option key={opt.code} value={opt.code}>
                    {opt.label} ({opt.nativeLabel})
                  </option>
                ))}
              </select>
              {filteredAlerts.length > 0 && voice.supported && (
                <button
                  type="button"
                  onClick={() => {
                    const queue = filteredAlerts.slice(0, 12).map((a) => ({
                      itemId: `alert_${a.id}`,
                      text: `${a.severity} ${a.vector} alert: ${a.title}. ${a.summary}`,
                    }));
                    voice.speakQueue(
                      'dashboard_all_alerts',
                      queue,
                      voice.prescribedLanguage,
                      'Reading live threat alerts',
                    );
                  }}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    voice.speakingId === 'dashboard_all_alerts'
                      ? 'bg-red-500 text-slate-950'
                      : 'bg-slate-900 hover:bg-slate-800 border border-cyan-500/40 text-cyan-300'
                  }`}
                >
                  {voice.speakingId === 'dashboard_all_alerts' ? (
                    <>
                      <VolumeX className="w-3.5 h-3.5" />
                      Stop Reading
                    </>
                  ) : (
                    <>
                      <Volume2 className="w-3.5 h-3.5" />
                      Read All Alerts
                    </>
                  )}
                </button>
              )}
              {alerts.length === 0 && (
                <button
                  type="button"
                  onClick={handleSeedTrends}
                  disabled={seeding}
                  className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-medium text-cyan-300 transition-colors whitespace-nowrap shrink-0"
                >
                  {seeding ? 'Loading...' : 'Load Sample Trends'}
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowPublishForm((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                Report Trend
              </button>
            </div>
          </div>

          {showPublishForm && (
            <form onSubmit={handlePublishAlert} className="p-4 bg-slate-950/80 border border-slate-800 rounded-lg space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="Alert headline (e.g. Fake FedEx Customs Call)"
                  className="w-full px-3 py-2 rounded-lg bg-[#0D1320] border border-slate-700 text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:border-cyan-500"
                />
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={newVector}
                    onChange={(e) => setNewVector(e.target.value as ThreatAlertRecord['vector'])}
                    className="px-2.5 py-2 rounded-lg bg-[#0D1320] border border-slate-700 text-xs text-slate-100 focus:outline-none focus:border-cyan-500"
                  >
                    {VECTORS.map((v) => (
                      <option key={v} value={v}>
                        {v}
                      </option>
                    ))}
                  </select>
                  <select
                    value={newSeverity}
                    onChange={(e) => setNewSeverity(e.target.value as ThreatAlertRecord['severity'])}
                    className="px-2.5 py-2 rounded-lg bg-[#0D1320] border border-slate-700 text-xs text-slate-100 focus:outline-none focus:border-cyan-500"
                  >
                    <option value="medium">Medium</option>
                    <option value="high">High</option>
                    <option value="critical">Critical</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  value={newRegion}
                  onChange={(e) => setNewRegion(e.target.value)}
                  placeholder="Affected region (e.g. Karnataka / National)"
                  className="w-full px-3 py-2 rounded-lg bg-[#0D1320] border border-slate-700 text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:border-cyan-500"
                />
                <input
                  type="text"
                  value={newIndicators}
                  onChange={(e) => setNewIndicators(e.target.value)}
                  placeholder="Indicators comma-separated (domain, phone, APK)"
                  className="w-full px-3 py-2 rounded-lg bg-[#0D1320] border border-slate-700 text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:border-cyan-500"
                />
              </div>
              <textarea
                rows={2}
                value={newSummary}
                onChange={(e) => setNewSummary(e.target.value)}
                placeholder="Describe how this scam targets victims and what to avoid..."
                className="w-full px-3 py-2 rounded-lg bg-[#0D1320] border border-slate-700 text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:border-cyan-500"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowPublishForm(false)}
                  className="px-3 py-1.5 rounded-lg text-xs text-slate-400 hover:text-slate-200"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-semibold"
                >
                  Publish Alert
                </button>
              </div>
            </form>
          )}

          {/* Filter Bar */}
          <div className="flex flex-wrap items-center gap-3">
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search threat alerts, regions, indicators..."
              className="flex-1 min-w-[200px] px-3.5 py-2 rounded-lg bg-slate-950 border border-slate-800 text-sm text-slate-200 placeholder-slate-500 focus:outline-none focus:border-cyan-500"
            />
            <select
              value={filterVector}
              onChange={(e) => setFilterVector(e.target.value)}
              className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-xs text-slate-200 focus:outline-none focus:border-cyan-500"
            >
              <option value="all">All Vectors</option>
              {VECTORS.map((v) => (
                <option key={v} value={v}>
                  {v}
                </option>
              ))}
            </select>
          </div>

          {/* Alerts List */}
          {filteredAlerts.length === 0 ? (
            <div className="py-10 text-center space-y-3 border border-dashed border-slate-800 rounded-lg">
              <p className="text-sm text-slate-400">
                No threat alerts match the current filter.
              </p>
              {userProfile && alerts.length === 0 && (
                <button
                  type="button"
                  onClick={handleSeedTrends}
                  className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-medium text-cyan-300"
                >
                  Populate Latest Scam Trends
                </button>
              )}
            </div>
          ) : (
            <div className="divide-y divide-slate-800/80">
              {filteredAlerts.slice(0, 12).map((alert) => {
                const isCritical = alert.severity === 'critical';
                const isContained = alert.status === 'contained';
                const alertVoiceId = `alert_${alert.id}`;
                const isPlaying =
                  voice.speakingId === alertVoiceId || voice.activeItemId === alertVoiceId;
                return (
                  <div
                    key={alert.id}
                    className={`py-4 first:pt-1 last:pb-1 space-y-2 rounded-lg px-2 transition-colors ${
                      isPlaying ? 'bg-[#091B26]' : ''
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="space-y-1">
                        <div className="flex items-center gap-2 text-xs text-slate-400">
                          <span className={isCritical ? 'text-red-400 font-semibold' : 'text-amber-400 font-semibold'}>
                            {alert.severity.toUpperCase()}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{alert.vector}</span>
                          <span aria-hidden="true">·</span>
                          <span>{alert.region}</span>
                        </div>
                        <h3 className="text-sm font-semibold text-slate-100">{alert.title}</h3>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {voice.supported && (
                          <button
                            type="button"
                            aria-label={`Read alert ${alert.title} aloud`}
                            onClick={() =>
                              voice.speak(
                                alertVoiceId,
                                `${alert.severity} ${alert.vector} alert: ${alert.title}. ${alert.summary}`,
                                voice.prescribedLanguage,
                              )
                            }
                            className={`p-1.5 rounded-lg border transition-colors ${
                              isPlaying
                                ? 'bg-red-500/20 border-red-500/40 text-red-300'
                                : 'bg-slate-900 hover:bg-slate-800 border-slate-700 text-cyan-400'
                            }`}
                          >
                            {isPlaying ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
                          </button>
                        )}
                        {isContained ? (
                          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-400 shrink-0">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Contained
                          </span>
                        ) : (
                          <button
                            type="button"
                            disabled={busyAlertId === alert.id}
                            onClick={() => handleContainAlert(alert.id)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-medium text-cyan-300 transition-colors whitespace-nowrap shrink-0"
                          >
                            <ShieldCheck className="w-3.5 h-3.5" />
                            {busyAlertId === alert.id ? 'Containing...' : 'Contain Threat'}
                          </button>
                        )}
                      </div>
                    </div>
                    <p className="text-xs text-slate-300 leading-relaxed">{alert.summary}</p>
                    {alert.indicators.length > 0 && (
                      <p className="text-xs font-mono text-slate-400 truncate">
                        Indicators: {alert.indicators.join(' · ')}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* Recent Inspection History Table */}
      <section className="bg-[#0D1320] border border-slate-800/90 rounded-xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-slate-100">03. Recent Threat Inspections</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Persisted history across text, email, QR, APK, website, and voice scans
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('scanner')}
            className="text-xs font-medium text-cyan-400 hover:text-cyan-300 underline-offset-4 hover:underline"
          >
            New Inspection
          </button>
        </div>

        {scans.length === 0 ? (
          <div className="py-8 text-center border border-dashed border-slate-800 rounded-lg space-y-2">
            <AlertTriangle className="w-5 h-5 text-slate-500 mx-auto" />
            <p className="text-sm text-slate-400">
              {userProfile
                ? 'No threat scans logged yet. Run your first analysis in Threat Lab.'
                : 'Sign in with Google to persist scan history and automated containment actions.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400">
                  <th className="py-2.5 pr-4 font-medium">Category</th>
                  <th className="py-2.5 pr-4 font-medium">Vector</th>
                  <th className="py-2.5 pr-4 font-medium">Target Summary</th>
                  <th className="py-2.5 pr-4 font-medium text-right">Risk Score</th>
                  <th className="py-2.5 pl-4 font-medium text-right">Containment</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {scans.slice(0, 8).map((scan) => (
                  <tr key={scan.id} className="hover:bg-slate-900/50">
                    <td className="py-2.5 pr-4 font-medium text-slate-200">{scan.category}</td>
                    <td className="py-2.5 pr-4 text-slate-400">{scan.scanType}</td>
                    <td className="py-2.5 pr-4 text-slate-300 max-w-xs truncate">{scan.targetSummary}</td>
                    <td className="py-2.5 pr-4 text-right font-mono tabular-nums font-semibold">
                      <span
                        className={
                          scan.riskScore >= 75
                            ? 'text-red-400'
                            : scan.riskScore >= 50
                              ? 'text-amber-400'
                              : 'text-emerald-400'
                        }
                      >
                        {scan.riskScore} / 100
                      </span>
                    </td>
                    <td className="py-2.5 pl-4 text-right font-medium">
                      <span
                        className={
                          scan.containmentStatus === 'quarantined'
                            ? 'text-emerald-400'
                            : 'text-slate-400'
                        }
                      >
                        {scan.containmentStatus}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
