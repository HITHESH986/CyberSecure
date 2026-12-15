import React, { useRef, useState } from 'react';
import JSZip from 'jszip';
import {
  AlertTriangle,
  Globe,
  Link2,
  Mic,
  PackageSearch,
  ShieldAlert,
  Square,
  Upload,
} from 'lucide-react';
import { saveThreatScan } from '../lib/firestoreService';
import {
  ApkScanResult,
  LANGUAGE_OPTIONS,
  LanguageCode,
  UserProfile,
  VoiceScamAnalysisResult,
  WebsiteInspectionResult,
} from '../types';

interface SpecializedScannersViewProps {
  userProfile: UserProfile | null;
  onNotify: (msg: string, tone?: 'info' | 'danger' | 'success') => void;
  onScanSaved: () => void;
}

type LabTab = 'apk' | 'website' | 'voice';

export const SpecializedScannersView: React.FC<SpecializedScannersViewProps> = ({
  userProfile,
  onNotify,
  onScanSaved,
}) => {
  const [activeTab, setActiveTab] = useState<LabTab>('apk');

  // APK state
  const [apkLoading, setApkLoading] = useState(false);
  const [apkResult, setApkResult] = useState<ApkScanResult | null>(null);
  const [apkError, setApkError] = useState('');
  const apkInputRef = useRef<HTMLInputElement | null>(null);

  // Website state
  const [websiteUrl, setWebsiteUrl] = useState('');
  const [webLoading, setWebLoading] = useState(false);
  const [webResult, setWebResult] = useState<WebsiteInspectionResult | null>(null);
  const [webError, setWebError] = useState('');

  // Voice state
  const [voiceLang, setVoiceLang] = useState<LanguageCode>(userProfile?.preferredLanguage || 'en');
  const [voiceLoading, setVoiceLoading] = useState(false);
  const [voiceResult, setVoiceResult] = useState<VoiceScamAnalysisResult | null>(null);
  const [voiceError, setVoiceError] = useState('');
  const [recording, setRecording] = useState(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const audioInputRef = useRef<HTMLInputElement | null>(null);

  const uploadApkFile = async (file: File) => {
    setApkLoading(true);
    setApkError('');
    try {
      const formData = new FormData();
      formData.append('apk', file);
      const res = await fetch('/api/analyze/apk', {
        method: 'POST',
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'APK inspection failed.');
      setApkResult(data as ApkScanResult);

      if (userProfile) {
        await saveThreatScan({
          ownerId: userProfile.uid,
          scanType: 'apk',
          targetSummary: `${data.fileName} (${data.packageNameGuess})`,
          riskScore: data.riskScore,
          severity: data.severity,
          category: 'Malicious APK Check',
          language: 'en',
          findings: (data.flaggedPermissions || []).map(
            (p: { permission: string; risk: string }) => `${p.permission} (${p.risk})`,
          ),
          recommendations: data.recommendations || [],
        });
        onScanSaved();
      }
      if (data.riskScore >= 60) {
        onNotify(`High-risk APK permissions detected in ${data.fileName}.`, 'danger');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to scan APK.';
      setApkError(msg);
      onNotify(msg, 'danger');
    } finally {
      setApkLoading(false);
    }
  };

  const runSampleApkTest = async () => {
    // Build a real ZIP-structured .apk test package in memory to exercise the full server parser
    const zip = new JSZip();
    const manifestStrings = [
      'com.rto.echallan.kyc.helper',
      'android.permission.RECEIVE_SMS',
      'android.permission.READ_SMS',
      'android.permission.SEND_SMS',
      'android.permission.BIND_ACCESSIBILITY_SERVICE',
      'android.permission.SYSTEM_ALERT_WINDOW',
      'android.permission.REQUEST_INSTALL_PACKAGES',
      'android.permission.RECEIVE_BOOT_COMPLETED',
      'android.permission.FOREGROUND_SERVICE',
      'android.permission.INTERNET',
    ].join('\n');
    zip.file('AndroidManifest.xml', manifestStrings);
    zip.file(
      'classes.dex',
      'dex\n035\nhttps://api.telegram.org/bot99182736/sendMessage\nhttp://185.220.101.44/otp-collect',
    );
    const blob = await zip.generateAsync({ type: 'blob' });
    const sampleFile = new File([blob], 'rto-echallan-update-sample.apk', {
      type: 'application/vnd.android.package-archive',
    });
    await uploadApkFile(sampleFile);
  };

  const runWebsiteDetector = async (urlOverride?: string) => {
    const target = (urlOverride ?? websiteUrl).trim();
    if (!target) {
      setWebError('Enter a URL or domain to inspect.');
      return;
    }
    setWebLoading(true);
    setWebError('');
    try {
      const res = await fetch('/api/analyze/website', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: target }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Website check failed.');
      setWebResult(data as WebsiteInspectionResult);

      if (userProfile) {
        await saveThreatScan({
          ownerId: userProfile.uid,
          scanType: 'website',
          targetSummary: data.normalizedDomain || target,
          riskScore: data.riskScore,
          severity: data.severity,
          category: data.lookalikeTarget ? 'Lookalike Domain' : 'Website Reputation',
          language: 'en',
          findings: data.findings || [],
          recommendations: data.recommendations || [],
        });
        onScanSaved();
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Website inspection failed.';
      setWebError(msg);
      onNotify(msg, 'danger');
    } finally {
      setWebLoading(false);
    }
  };

  const uploadVoiceAudio = async (file: File) => {
    setVoiceLoading(true);
    setVoiceError('');
    try {
      const formData = new FormData();
      formData.append('audio', file);
      formData.append('targetLanguage', voiceLang);
      const res = await fetch('/api/analyze/voice', {
        method: 'POST',
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Voice analysis failed.');
      setVoiceResult(data as VoiceScamAnalysisResult);

      if (userProfile) {
        await saveThreatScan({
          ownerId: userProfile.uid,
          scanType: 'voice',
          targetSummary: `Voice: ${data.impersonationDetected}`,
          riskScore: data.riskScore,
          severity: data.severity,
          category: 'AI Voice Scam Check',
          language: voiceLang,
          findings: data.findings || [],
          recommendations: data.recommendations || [],
        });
        onScanSaved();
      }
      if (data.riskScore >= 60) {
        onNotify('Voice recording shows strong scam impersonation indicators.', 'danger');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Voice analysis failed.';
      setVoiceError(msg);
      onNotify(msg, 'danger');
    } finally {
      setVoiceLoading(false);
    }
  };

  const toggleRecording = async () => {
    if (recording) {
      mediaRecorderRef.current?.stop();
      setRecording(false);
      return;
    }
    setVoiceError('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      audioChunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(audioChunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        const recordedFile = new File([blob], 'recorded-call-sample.webm', {
          type: blob.type || 'audio/webm',
        });
        await uploadVoiceAudio(recordedFile);
      };
      recorder.start();
      mediaRecorderRef.current = recorder;
      setRecording(true);
    } catch {
      setVoiceError('Microphone access was denied or unavailable. You can upload an audio file instead.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-50">Deep Inspection Labs</h1>
          <p className="text-sm text-slate-400 mt-1">
            Inspect Android APK permissions, lookalike websites &amp; shorteners, and suspicious voice calls.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 bg-[#0D1320] border border-slate-800 rounded-lg">
          <button
            type="button"
            onClick={() => setActiveTab('apk')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'apk' ? 'bg-cyan-500 text-slate-950 font-semibold' : 'text-slate-300 hover:text-white'
            }`}
          >
            <PackageSearch className="w-3.5 h-3.5" />
            APK Risk Scanner
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('website')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'website' ? 'bg-cyan-500 text-slate-950 font-semibold' : 'text-slate-300 hover:text-white'
            }`}
          >
            <Globe className="w-3.5 h-3.5" />
            Fake Website Detector
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('voice')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'voice' ? 'bg-cyan-500 text-slate-950 font-semibold' : 'text-slate-300 hover:text-white'
            }`}
          >
            <Mic className="w-3.5 h-3.5" />
            AI Voice Scam Check
          </button>
        </div>
      </div>

      {/* 1. APK Application Risk Scanner */}
      {activeTab === 'apk' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-5 bg-[#0D1320] border border-slate-800/90 rounded-xl p-6 space-y-5">
            <div className="space-y-1">
              <h2 className="text-lg font-semibold text-slate-100">Android APK Permission Scanner</h2>
              <p className="text-xs text-slate-400 leading-relaxed">
                Upload any .apk package to inspect AndroidManifest.xml permissions, signing certificates, background persistence, and embedded command endpoints.
              </p>
            </div>

            <div className="p-6 border border-dashed border-slate-700 rounded-xl bg-slate-950 text-center space-y-3">
              <PackageSearch className="w-8 h-8 text-cyan-400 mx-auto" />
              <div className="space-y-1">
                <p className="text-sm font-medium text-slate-200">Select an Android .apk file</p>
                <p className="text-xs text-slate-400">Max 25 MB · Analyzed in isolated server memory</p>
              </div>
              <input
                ref={apkInputRef}
                type="file"
                accept=".apk"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) uploadApkFile(file);
                }}
                className="hidden"
              />
              <div className="flex flex-wrap justify-center gap-2.5 pt-2">
                <button
                  type="button"
                  disabled={apkLoading}
                  onClick={() => apkInputRef.current?.click()}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
                >
                  <Upload className="w-3.5 h-3.5" />
                  {apkLoading ? 'Inspecting APK...' : 'Upload APK File'}
                </button>
                <button
                  type="button"
                  disabled={apkLoading}
                  onClick={runSampleApkTest}
                  className="px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-medium text-slate-300 transition-colors whitespace-nowrap shrink-0"
                >
                  Test Sample Trojan APK
                </button>
              </div>
            </div>

            {apkError && <p className="text-xs text-red-400">{apkError}</p>}

            <div className="text-xs text-slate-400 space-y-1.5">
              <p className="font-semibold text-slate-300">High-Risk Permissions Flagged:</p>
              <p>READ_SMS / RECEIVE_SMS · BIND_ACCESSIBILITY_SERVICE · SYSTEM_ALERT_WINDOW · REQUEST_INSTALL_PACKAGES · FOREGROUND_SERVICE</p>
            </div>
          </div>

          <div className="lg:col-span-7 bg-[#0D1320] border border-slate-800/90 rounded-xl p-6 space-y-5">
            {!apkResult && !apkLoading && (
              <div className="py-16 text-center space-y-2">
                <p className="text-sm font-medium text-slate-300">No APK Scanned Yet</p>
                <p className="text-xs text-slate-400">
                  Upload a suspicious WhatsApp-forwarded .apk or click &quot;Test Sample Trojan APK&quot; to inspect a simulated RTO e-Challan dropper.
                </p>
              </div>
            )}

            {apkLoading && (
              <div className="py-16 text-center text-xs text-slate-400">
                Extracting AndroidManifest.xml and scanning DEX bytecode strings...
              </div>
            )}

            {apkResult && !apkLoading && (
              <div className="space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-800">
                  <div>
                    <p className="text-xs font-mono text-slate-400">
                      {apkResult.fileName} · {(apkResult.fileSizeBytes / 1024).toFixed(1)} KB · {apkResult.entryCount} ZIP entries
                    </p>
                    <h3 className="text-lg font-bold text-slate-50 mt-1">
                      Package: <span className="font-mono text-cyan-300">{apkResult.packageNameGuess}</span>
                    </h3>
                  </div>
                  <div className="text-right">
                    <p className="text-xs text-slate-400">APK Risk Score</p>
                    <p
                      className={`text-3xl font-bold font-mono tabular-nums ${
                        apkResult.riskScore >= 75
                          ? 'text-red-400'
                          : apkResult.riskScore >= 50
                            ? 'text-amber-400'
                            : 'text-emerald-400'
                      }`}
                    >
                      {apkResult.riskScore} / 100
                    </p>
                  </div>
                </div>

                <p className="text-sm text-slate-200 leading-relaxed">{apkResult.summary}</p>

                {apkResult.suspiciousIndicators.length > 0 && (
                  <div className="p-4 bg-red-950/20 border border-red-500/30 rounded-lg space-y-1.5">
                    <p className="text-xs font-semibold text-red-300">Artifact &amp; Network Indicators</p>
                    <ul className="text-xs text-red-200 space-y-1">
                      {apkResult.suspiciousIndicators.map((ind, i) => (
                        <li key={i}>• {ind}</li>
                      ))}
                    </ul>
                  </div>
                )}

                <div className="space-y-2.5">
                  <h4 className="text-xs font-semibold text-slate-300">
                    Flagged Permissions ({apkResult.flaggedPermissions.length})
                  </h4>
                  {apkResult.flaggedPermissions.length === 0 ? (
                    <p className="text-xs text-emerald-400">No high-risk SMS, Accessibility, or Overlay permissions detected.</p>
                  ) : (
                    <div className="divide-y divide-slate-800/80 border border-slate-800 rounded-lg bg-slate-950">
                      {apkResult.flaggedPermissions.map((perm) => (
                        <div key={perm.permission} className="p-3 space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-mono text-slate-100">{perm.permission}</span>
                            <span
                              className={`text-xs font-semibold uppercase ${
                                perm.risk === 'critical'
                                  ? 'text-red-400'
                                  : perm.risk === 'high'
                                    ? 'text-amber-400'
                                    : 'text-cyan-400'
                              }`}
                            >
                              {perm.risk}
                            </span>
                          </div>
                          <p className="text-xs text-slate-400">{perm.reason}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="space-y-1.5">
                  <h4 className="text-xs font-semibold text-emerald-400">Remediation Steps</h4>
                  <ul className="text-xs text-slate-300 space-y-1 list-disc list-inside">
                    {apkResult.recommendations.map((r, i) => (
                      <li key={i}>{r}</li>
                    ))}
                  </ul>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* 2. Fake Website Detector */}
      {activeTab === 'website' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-5 bg-[#0D1320] border border-slate-800/90 rounded-xl p-6 space-y-5">
            <div className="space-y-1">
              <h2 className="text-lg font-semibold text-slate-100">Fake Website &amp; Lookalike Detector</h2>
              <p className="text-xs text-slate-400 leading-relaxed">
                Detects typosquatted bank/gov domains, Punycode IDN homographs (xn--), URL shorteners, deceptive redirects, and unusual characters.
              </p>
            </div>

            <div className="space-y-3">
              <input
                type="text"
                value={websiteUrl}
                onChange={(e) => setWebsiteUrl(e.target.value)}
                placeholder="https://onlinesbi-kyc-update.top/login"
                className="w-full px-3.5 py-2.5 rounded-lg bg-slate-950 border border-slate-800 text-sm text-slate-100 font-mono placeholder-slate-500 focus:outline-none focus:border-cyan-500"
              />
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const sample = 'https://xn--sbi-verify-login.top/kyc';
                    setWebsiteUrl(sample);
                    runWebsiteDetector(sample);
                  }}
                  className="px-2.5 py-1 rounded-md bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs text-slate-300"
                >
                  Sample Homograph
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const sample = 'https://bit.ly/rbi-refund-claim';
                    setWebsiteUrl(sample);
                    runWebsiteDetector(sample);
                  }}
                  className="px-2.5 py-1 rounded-md bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs text-slate-300"
                >
                  Sample Shortener
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const sample = 'https://cybercrime.gov.in';
                    setWebsiteUrl(sample);
                    runWebsiteDetector(sample);
                  }}
                  className="px-2.5 py-1 rounded-md bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs text-slate-300"
                >
                  Official Portal
                </button>
              </div>
              {webError && <p className="text-xs text-red-400">{webError}</p>}
              <button
                type="button"
                disabled={webLoading}
                onClick={() => runWebsiteDetector()}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-semibold transition-colors"
              >
                <Link2 className="w-4 h-4" />
                {webLoading ? 'Inspecting Domain & Redirects...' : 'Inspect Website Reputation'}
              </button>
            </div>
          </div>

          <div className="lg:col-span-7 bg-[#0D1320] border border-slate-800/90 rounded-xl p-6 space-y-5">
            {!webResult && !webLoading && (
              <div className="py-16 text-center space-y-2">
                <p className="text-sm font-medium text-slate-300">Enter a URL to Inspect</p>
                <p className="text-xs text-slate-400">
                  Checks lookalike similarity against banking &amp; government domains, shorteners, Punycode spoofing, and live redirect hops.
                </p>
              </div>
            )}

            {webLoading && (
              <div className="py-16 text-center text-xs text-slate-400">
                Running Levenshtein brand matching, homograph scan, and safe redirect trace...
              </div>
            )}

            {webResult && !webLoading && (
              <div className="space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-800">
                  <div>
                    <p className="text-xs font-mono text-slate-400">{webResult.normalizedDomain}</p>
                    <h3 className="text-lg font-bold text-slate-50 mt-1">{webResult.reputationVerdict}</h3>
                  </div>
                  <div className="text-right">
                    <p className="text-xs text-slate-400">Domain Risk</p>
                    <p
                      className={`text-3xl font-bold font-mono tabular-nums ${
                        webResult.riskScore >= 75
                          ? 'text-red-400'
                          : webResult.riskScore >= 50
                            ? 'text-amber-400'
                            : 'text-emerald-400'
                      }`}
                    >
                      {webResult.riskScore} / 100
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                  <div className="p-3 bg-slate-950 border border-slate-800 rounded-lg">
                    <p className="text-slate-400">URL Shortener</p>
                    <p className={`font-semibold mt-1 ${webResult.isShortener ? 'text-amber-400' : 'text-slate-200'}`}>
                      {webResult.isShortener ? 'Yes (Masked)' : 'No'}
                    </p>
                  </div>
                  <div className="p-3 bg-slate-950 border border-slate-800 rounded-lg">
                    <p className="text-slate-400">Punycode (xn--)</p>
                    <p className={`font-semibold mt-1 ${webResult.hasPunycode ? 'text-red-400' : 'text-slate-200'}`}>
                      {webResult.hasPunycode ? 'Detected' : 'None'}
                    </p>
                  </div>
                  <div className="p-3 bg-slate-950 border border-slate-800 rounded-lg">
                    <p className="text-slate-400">Unusual Chars</p>
                    <p className={`font-semibold mt-1 ${webResult.hasUnusualCharacters ? 'text-red-400' : 'text-slate-200'}`}>
                      {webResult.hasUnusualCharacters ? 'Flagged' : 'Clean ASCII'}
                    </p>
                  </div>
                  <div className="p-3 bg-slate-950 border border-slate-800 rounded-lg">
                    <p className="text-slate-400">Lookalike Target</p>
                    <p className={`font-semibold mt-1 truncate ${webResult.lookalikeTarget ? 'text-red-400' : 'text-emerald-400'}`}>
                      {webResult.lookalikeTarget || 'None'}
                    </p>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <h4 className="text-xs font-semibold text-slate-300">Redirect Chain ({webResult.redirectChain.length} hop)</h4>
                  <div className="p-3 bg-slate-950 border border-slate-800 rounded-lg font-mono text-xs text-slate-300 space-y-1">
                    {webResult.redirectChain.map((hop, idx) => (
                      <div key={idx} className="truncate">
                        {idx + 1}. {hop}
                      </div>
                    ))}
                    <p className="text-slate-500 font-sans pt-1">{webResult.probeNote}</p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                  <div className="space-y-1.5">
                    <h4 className="font-semibold text-red-400">Technical Findings</h4>
                    <ul className="space-y-1 text-slate-300 list-disc list-inside">
                      {webResult.findings.map((f, i) => (
                        <li key={i}>{f}</li>
                      ))}
                    </ul>
                  </div>
                  <div className="space-y-1.5">
                    <h4 className="font-semibold text-emerald-400">Safety Recommendations</h4>
                    <ul className="space-y-1 text-slate-300 list-disc list-inside">
                      {webResult.recommendations.map((r, i) => (
                        <li key={i}>{r}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* 3. AI Voice Scam Awareness */}
      {activeTab === 'voice' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-5 bg-[#0D1320] border border-slate-800/90 rounded-xl p-6 space-y-5">
            <div className="space-y-1">
              <h2 className="text-lg font-semibold text-slate-100">AI Voice Scam &amp; Call Recording Inspector</h2>
              <p className="text-xs text-slate-400 leading-relaxed">
                Upload a suspicious call recording or record live audio to transcribe speech, detect impersonation or urgent payment extortion, and surface voice authenticity warnings.
              </p>
            </div>

            <div className="flex items-center justify-between gap-2">
              <label htmlFor="voice-lang" className="text-xs text-slate-400">
                Explanation language:
              </label>
              <select
                id="voice-lang"
                value={voiceLang}
                onChange={(e) => setVoiceLang(e.target.value as LanguageCode)}
                className="px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs text-slate-100"
              >
                {LANGUAGE_OPTIONS.map((l) => (
                  <option key={l.code} value={l.code}>
                    {l.label} ({l.nativeLabel})
                  </option>
                ))}
              </select>
            </div>

            <div className="p-6 border border-dashed border-slate-700 rounded-xl bg-slate-950 text-center space-y-4">
              <Mic className={`w-8 h-8 mx-auto ${recording ? 'text-red-400' : 'text-cyan-400'}`} />
              <div className="space-y-1">
                <p className="text-sm font-medium text-slate-200">
                  {recording ? 'Recording in progress...' : 'Upload or Record Suspicious Voice Call'}
                </p>
                <p className="text-xs text-slate-400">MP3, WAV, M4A, OGG, or WebM · Max 25 MB</p>
              </div>
              <input
                ref={audioInputRef}
                type="file"
                accept="audio/*"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) uploadVoiceAudio(file);
                }}
                className="hidden"
              />
              <div className="flex flex-wrap justify-center gap-2.5">
                <button
                  type="button"
                  disabled={voiceLoading || recording}
                  onClick={() => audioInputRef.current?.click()}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
                >
                  <Upload className="w-3.5 h-3.5" />
                  Upload Audio
                </button>
                <button
                  type="button"
                  disabled={voiceLoading}
                  onClick={toggleRecording}
                  className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    recording
                      ? 'bg-red-500 hover:bg-red-400 text-slate-950'
                      : 'bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200'
                  }`}
                >
                  {recording ? (
                    <>
                      <Square className="w-3.5 h-3.5" />
                      Stop &amp; Analyze
                    </>
                  ) : (
                    <>
                      <Mic className="w-3.5 h-3.5" />
                      Record Live Sample
                    </>
                  )}
                </button>
              </div>
            </div>

            {voiceError && <p className="text-xs text-red-400">{voiceError}</p>}
          </div>

          <div className="lg:col-span-7 bg-[#0D1320] border border-slate-800/90 rounded-xl p-6 space-y-5">
            {!voiceResult && !voiceLoading && (
              <div className="py-16 text-center space-y-2">
                <p className="text-sm font-medium text-slate-300">Awaiting Voice Sample</p>
                <p className="text-xs text-slate-400">
                  Upload a suspicious voicemail or phone recording to detect fake CBI/customs impersonation, AI voice cloning risks, and urgent UPI demands.
                </p>
              </div>
            )}

            {voiceLoading && (
              <div className="py-16 text-center text-xs text-slate-400">
                Transcribing speech and inspecting impersonation &amp; coercion markers...
              </div>
            )}

            {voiceResult && !voiceLoading && (
              <div className="space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-800">
                  <div>
                    <p className="text-xs text-slate-400">Impersonation Vector</p>
                    <h3 className="text-lg font-bold text-slate-50 mt-0.5">{voiceResult.impersonationDetected}</h3>
                  </div>
                  <div className="text-right">
                    <p className="text-xs text-slate-400">Voice Scam Risk</p>
                    <p
                      className={`text-3xl font-bold font-mono tabular-nums ${
                        voiceResult.riskScore >= 75
                          ? 'text-red-400'
                          : voiceResult.riskScore >= 50
                            ? 'text-amber-400'
                            : 'text-emerald-400'
                      }`}
                    >
                      {voiceResult.riskScore} / 100
                    </p>
                  </div>
                </div>

                {/* Mandatory Voice Authenticity Warning */}
                <div className="p-4 bg-amber-950/25 border border-amber-500/40 rounded-lg flex items-start gap-3">
                  <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <p className="text-xs font-semibold text-amber-300">Voice Authenticity Warning</p>
                    <p className="text-xs text-amber-100 leading-relaxed">{voiceResult.authenticityWarning}</p>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <h4 className="text-xs font-semibold text-slate-300">Extracted Transcript</h4>
                  <div className="p-3.5 bg-slate-950 border border-slate-800 rounded-lg text-xs text-slate-200 leading-relaxed">
                    {voiceResult.transcript}
                  </div>
                </div>

                {voiceResult.scamPhrases.length > 0 && (
                  <div className="space-y-1.5">
                    <h4 className="text-xs font-semibold text-red-400">High-Risk Scam Phrases</h4>
                    <p className="text-xs text-slate-300 font-mono">
                      {voiceResult.scamPhrases.join(' · ')}
                    </p>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                  <div className="space-y-1.5">
                    <h4 className="font-semibold text-red-400">Detected Red Flags</h4>
                    <ul className="space-y-1 text-slate-300 list-disc list-inside">
                      {voiceResult.findings.map((f, i) => (
                        <li key={i}>{f}</li>
                      ))}
                    </ul>
                  </div>
                  <div className="space-y-1.5">
                    <h4 className="font-semibold text-emerald-400">Protective Steps</h4>
                    <ul className="space-y-1 text-slate-300 list-disc list-inside">
                      {voiceResult.recommendations.map((r, i) => (
                        <li key={i}>{r}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
