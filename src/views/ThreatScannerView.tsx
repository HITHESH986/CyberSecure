import React, { useRef, useState } from 'react';
import jsQR from 'jsqr';
import {
  AlertOctagon,
  CheckCircle2,
  Copy,
  FileWarning,
  Globe,
  Mail,
  QrCode,
  ShieldAlert,
  ShieldCheck,
  Upload,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { containThreatScan, saveThreatScan } from '../lib/firestoreService';
import { useVoiceAssistant } from '../lib/voiceAssistant';
import {
  LANGUAGE_OPTIONS,
  LanguageCode,
  ThreatAlertRecord,
  ThreatAnalysisResult,
  UserProfile,
} from '../types';

interface ThreatScannerViewProps {
  userProfile: UserProfile | null;
  onNotify: (msg: string, tone?: 'info' | 'danger' | 'success') => void;
  onScanSaved: () => void;
  onEscalateToReport: (prefill: { category: string; description: string; indicators: string[] }) => void;
}

type ScannerMode = 'text_link' | 'email' | 'qr_code' | 'regional';

const SAMPLE_PRESETS: Record<ScannerMode, Array<{ label: string; lang: LanguageCode; text: string }>> = {
  text_link: [
    {
      label: 'Digital Arrest CBI Video Scam',
      lang: 'en',
      text: 'URGENT NOTICE: Mumbai Customs & CBI Cyber Cell seized parcel containing illegal passport & drugs linked to your Aadhaar. You are placed under DIGITAL ARREST. Join Skype investigation immediately and transfer Rs. 48,500 RBI security deposit to avoid arrest warrant: https://cbi-verify-clearance.top/case-992',
    },
    {
      label: 'Fake Bank KYC Link SMS',
      lang: 'en',
      text: 'Dear Customer, your SBI YONO account will be blocked today at 6 PM due to pending PAN KYC. Update immediately at http://sbi-kyc-alert.xyz/login or lose funds.',
    },
    {
      label: 'Legitimate Bank OTP Alert',
      lang: 'en',
      text: 'Your OTP for HDFC Bank NetBanking login is 482910. Valid for 5 minutes. Never share this OTP with anyone including bank staff.',
    },
  ],
  email: [
    {
      label: 'Spoofed CEO Wire & Credential Email',
      lang: 'en',
      text: 'From: "Finance Director" <accounts-urgent@micr0soft-support.click>\nReply-To: wire-desk@protonmail-verify.xyz\nSubject: FINAL REMINDER: Immediate Vendor Settlement & Document Sign-Off\nSPF: FAIL | DKIM: NONE\n\nHi, I am currently in a board meeting and cannot take calls. Please verify the confidential invoice attached and sign in with your corporate credentials at https://login-m365-portal.top/auth within 20 minutes.',
    },
  ],
  qr_code: [
    {
      label: 'Malicious UPI Cashback QR Payload',
      lang: 'en',
      text: 'upi://pay?pa=merchant-refund-verify@okaxis&pn=InstantCashbackClaim&am=14999&cu=INR&tn=Verify_PIN_To_Receive_Reward',
    },
    {
      label: 'Quishing Shortener Payload',
      lang: 'en',
      text: 'https://rb.gy/kyc-rbi-unlock?token=918273',
    },
  ],
  regional: [
    {
      label: 'Kannada / Kanglish Scam SMS',
      lang: 'kn',
      text: 'ನಿಮ್ಮ ಬ್ಯಾಂಕ್ ಖಾತೆ ಇಂದು ರಾತ್ರಿ ಬ್ಲಾಕ್ ಆಗುತ್ತದೆ. ತಕ್ಷಣ ಈ ಲಿಂಕ್ ಒತ್ತಿ KYC ಅಪ್‌ಡೇಟ್ ಮಾಡಿ: http://karnataka-bank-kyc.xyz/verify. OTP ಯಾರಿಗೂ ಕೊಡಬೇಡಿ ಅಂತ ಹೇಳಿದ್ರು ಈ ಕೋಡ್ ಎಂಟರ್ ಮಾಡಿ.',
    },
    {
      label: 'Hindi Digital Arrest Threat',
      lang: 'hi',
      text: 'आवश्यक सूचना: आपका आधार और मोबाइल नंबर मनी लॉन्ड्रिंग केस में पाया गया है। दिल्ली पुलिस साइबर सेल वीडियो कॉल पर तुरंत जुड़ें अन्यथा डिजिटल अरेस्ट वारंट जारी होगा।',
    },
  ],
};

export const ThreatScannerView: React.FC<ThreatScannerViewProps> = ({
  userProfile,
  onNotify,
  onScanSaved,
  onEscalateToReport,
}) => {
  const voice = useVoiceAssistant();
  const [mode, setMode] = useState<ScannerMode>('text_link');
  const [content, setContent] = useState('');
  const [targetLanguage, setTargetLanguage] = useState<LanguageCode>(
    voice.prescribedLanguage || userProfile?.preferredLanguage || 'en',
  );
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [result, setResult] = useState<ThreatAnalysisResult | null>(null);
  const [savedScanId, setSavedScanId] = useState<string | null>(null);
  const [contained, setContained] = useState(false);
  const [qrDecodedInfo, setQrDecodedInfo] = useState<string>('');
  const qrInputRef = useRef<HTMLInputElement | null>(null);

  const speakScanResult = (resData: ThreatAnalysisResult, lang: LanguageCode) => {
    if (!voice.supported) {
      onNotify('Voice reading is not supported in this browser.', 'danger');
      return;
    }
    const items = [
      { itemId: 'scan_reg', text: resData.regionalExplanation },
      ...resData.recommendations.map((r, i) => ({ itemId: `scan_rec_${i}`, text: r })),
      ...(resData.familyAlertMessage
        ? [{ itemId: 'scan_fam', text: resData.familyAlertMessage }]
        : []),
    ];
    voice.speakQueue('scanner_result', items, lang, 'Reading threat scan result');
  };

  const runAnalysis = async (inputOverride?: string) => {
    const textToAnalyze = (inputOverride ?? content).trim();
    if (textToAnalyze.length < 3) {
      setErrorMsg('Please paste a message, link, email, or QR payload to analyze.');
      return;
    }
    setLoading(true);
    setErrorMsg('');
    setContained(false);
    setSavedScanId(null);

    try {
      const res = await fetch('/api/analyze/threat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          content: textToAnalyze,
          mode,
          targetLanguage,
          familyMode: mode === 'regional',
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Analysis failed.');
      }
      const parsed = data as ThreatAnalysisResult;
      setResult(parsed);
      if (voice.autoRead && voice.supported) {
        speakScanResult(parsed, targetLanguage);
      }

      if (data.riskScore >= 70) {
        onNotify(
          `High-risk ${data.category} detected (Score ${data.riskScore}/100). Containment workflow ready.`,
          'danger',
        );
      }

      if (userProfile) {
        const saved = await saveThreatScan({
          ownerId: userProfile.uid,
          scanType: mode,
          targetSummary: textToAnalyze.slice(0, 220),
          riskScore: data.riskScore,
          severity: data.severity,
          category: data.category,
          language: targetLanguage,
          findings: data.findings || [],
          recommendations: data.recommendations || [],
        });
        setSavedScanId(saved.id);
        onScanSaved();
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to analyze threat.';
      setErrorMsg(msg);
      onNotify(msg, 'danger');
    } finally {
      setLoading(false);
    }
  };

  const handleQrFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg('');
    setQrDecodedInfo('');

    try {
      const bitmap = await createImageBitmap(file);
      const canvas = document.createElement('canvas');
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas unavailable to decode QR image.');
      ctx.drawImage(bitmap, 0, 0);
      const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const decoded = jsQR(imgData.data, imgData.width, imgData.height);

      if (!decoded?.data) {
        setErrorMsg('No QR code pattern could be decoded from that image. Try a sharper image or paste the QR link directly.');
        return;
      }

      setQrDecodedInfo(`Decoded QR from ${file.name}: ${decoded.data}`);
      setContent(decoded.data);
      await runAnalysis(decoded.data);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to decode QR image.');
    }
  };

  const handleAutomatedContainment = async () => {
    if (!result) return;
    if (!userProfile || !savedScanId) {
      onNotify('Sign in to execute and log automated containment in Firestore.', 'danger');
      return;
    }

    const vectorMap: Record<ScannerMode, ThreatAlertRecord['vector']> = {
      text_link: result.category.toLowerCase().includes('arrest') ? 'Digital Arrest' : 'Phishing Email',
      email: 'Phishing Email',
      qr_code: 'QR Quishing',
      regional: 'Regional Scam',
    };

    try {
      await containThreatScan({
        scanId: savedScanId,
        actorId: userProfile.uid,
        title: `${result.category} Blocked`,
        vector: vectorMap[mode],
        severity: result.severity,
        summary: result.summary,
        indicators: result.extractedUrls.length > 0 ? result.extractedUrls : [result.category],
        broadcastAlert: result.riskScore >= 50,
      });
      setContained(true);
      onScanSaved();
      onNotify('Threat quarantined, team alerted, and GDPR/HIPAA compliance log recorded.', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Containment failed.', 'danger');
    }
  };

  const copyFamilyAlert = () => {
    if (!result?.familyAlertMessage) return;
    navigator.clipboard.writeText(result.familyAlertMessage);
    onNotify('Shareable safety alert copied to clipboard.', 'success');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-50">Threat &amp; Phishing Analyzer</h1>
          <p className="text-sm text-slate-400 mt-1">
            Paste suspected messages, emails, links, or QR codes for instant risk scoring and containment steps.
          </p>
        </div>

        {/* Segmented Mode Tabs */}
        <div className="flex flex-wrap items-center gap-1 p-1 bg-[#0D1320] border border-slate-800 rounded-lg">
          <button
            type="button"
            onClick={() => {
              setMode('text_link');
              setResult(null);
            }}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              mode === 'text_link' ? 'bg-cyan-500 text-slate-950 font-semibold' : 'text-slate-300 hover:text-white'
            }`}
          >
            <FileWarning className="w-3.5 h-3.5" />
            Text &amp; Links
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('email');
              setResult(null);
            }}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              mode === 'email' ? 'bg-cyan-500 text-slate-950 font-semibold' : 'text-slate-300 hover:text-white'
            }`}
          >
            <Mail className="w-3.5 h-3.5" />
            Phishing Email
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('qr_code');
              setResult(null);
            }}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              mode === 'qr_code' ? 'bg-cyan-500 text-slate-950 font-semibold' : 'text-slate-300 hover:text-white'
            }`}
          >
            <QrCode className="w-3.5 h-3.5" />
            QR Quishing
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('regional');
              setResult(null);
            }}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              mode === 'regional' ? 'bg-cyan-500 text-slate-950 font-semibold' : 'text-slate-300 hover:text-white'
            }`}
          >
            <Globe className="w-3.5 h-3.5" />
            Regional Languages
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Input Panel */}
        <div className="lg:col-span-6 bg-[#0D1320] border border-slate-800/90 rounded-xl p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-base font-semibold text-slate-100">
              {mode === 'text_link' && 'Suspected SMS, WhatsApp, or URL'}
              {mode === 'email' && 'Suspected Email Headers & Body'}
              {mode === 'qr_code' && 'QR Code Image Upload or Payload'}
              {mode === 'regional' && 'Multilingual & Mixed-Language Scam Input'}
            </h2>

            <div className="flex flex-wrap items-center gap-2">
              <label htmlFor="lang-select" className="text-xs text-slate-400">
                Explain in:
              </label>
              <select
                id="lang-select"
                value={targetLanguage}
                onChange={(e) => {
                  const next = e.target.value as LanguageCode;
                  voice.stop();
                  setTargetLanguage(next);
                  voice.setPrescribedLanguage(next);
                }}
                className="px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs text-slate-100 focus:outline-none focus:border-cyan-500"
              >
                {LANGUAGE_OPTIONS.map((opt) => (
                  <option key={opt.code} value={opt.code}>
                    {opt.label} ({opt.nativeLabel})
                  </option>
                ))}
              </select>
              {voice.supported && (
                <button
                  type="button"
                  onClick={() => voice.setAutoRead(!voice.autoRead)}
                  className={`px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors ${
                    voice.autoRead
                      ? 'bg-cyan-500/15 border-cyan-500/40 text-cyan-300'
                      : 'bg-slate-950 border-slate-700 text-slate-400'
                  }`}
                >
                  {voice.autoRead ? 'Voice: Auto' : 'Voice: Manual'}
                </button>
              )}
            </div>
          </div>

          {mode === 'qr_code' && (
            <div className="p-4 bg-slate-950 border border-dashed border-slate-700 rounded-lg space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <p className="text-xs font-medium text-slate-200">Scan QR Code Image</p>
                  <p className="text-xs text-slate-400">
                    Upload a screenshot or photo of a QR code to extract hidden URLs or UPI payment traps.
                  </p>
                </div>
                <input
                  ref={qrInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleQrFileChange}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => qrInputRef.current?.click()}
                  className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-cyan-500/40 text-xs font-medium text-cyan-300 transition-colors whitespace-nowrap shrink-0"
                >
                  <Upload className="w-3.5 h-3.5" />
                  Upload QR Image
                </button>
              </div>
              {qrDecodedInfo && (
                <p className="text-xs font-mono text-emerald-400 break-all">{qrDecodedInfo}</p>
              )}
            </div>
          )}

          {/* Presets */}
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-slate-400">Test samples:</span>
            {SAMPLE_PRESETS[mode].map((preset) => (
              <button
                key={preset.label}
                type="button"
                onClick={() => {
                  setContent(preset.text);
                  setTargetLanguage(preset.lang);
                  setErrorMsg('');
                }}
                className="px-2.5 py-1 rounded-md bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs text-slate-300 transition-colors"
              >
                {preset.label}
              </button>
            ))}
          </div>

          <textarea
            rows={8}
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder={
              mode === 'email'
                ? 'Paste full email subject, sender headers (From, Reply-To, SPF/DKIM), and message body...'
                : mode === 'qr_code'
                  ? 'Upload a QR image above or paste a decoded QR URL / upi://pay string here...'
                  : 'Paste suspicious text, link, Kannada/Hindi/English message, or Digital Arrest notice...'
            }
            className="w-full px-4 py-3 rounded-lg bg-slate-950 border border-slate-800 text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:border-cyan-500 font-sans leading-relaxed"
          />

          {errorMsg && (
            <p className="text-xs text-red-400">{errorMsg}</p>
          )}

          <div className="flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => {
                setContent('');
                setResult(null);
                setErrorMsg('');
                setQrDecodedInfo('');
              }}
              className="px-3.5 py-2 rounded-lg text-xs font-medium text-slate-400 hover:text-slate-200"
            >
              Clear Input
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={() => runAnalysis()}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 disabled:opacity-60 text-slate-950 font-semibold text-sm transition-colors whitespace-nowrap shrink-0"
            >
              <ShieldAlert className="w-4 h-4" />
              {loading ? 'Analyzing Threat...' : 'Analyze Risk Score'}
            </button>
          </div>
        </div>

        {/* Results Panel */}
        <div className="lg:col-span-6 bg-[#0D1320] border border-slate-800/90 rounded-xl p-6 space-y-6">
          {!result && !loading && (
            <div className="py-16 text-center space-y-3">
              <ShieldCheck className="w-10 h-10 text-slate-600 mx-auto" />
              <h3 className="text-base font-semibold text-slate-300">Ready for Inspection</h3>
              <p className="text-xs text-slate-400 max-w-sm mx-auto leading-relaxed">
                Submit a suspected text, email, QR code, or regional-language forward to calculate its risk score, inspect red flags, and trigger instant containment.
              </p>
            </div>
          )}

          {loading && (
            <div className="py-16 space-y-4">
              <div className="h-6 w-48 bg-slate-800 rounded animate-pulse mx-auto" />
              <div className="h-4 w-72 bg-slate-800/80 rounded animate-pulse mx-auto" />
              <div className="h-24 w-full bg-slate-900 rounded-lg animate-pulse" />
            </div>
          )}

          {result && !loading && (
            <div className="space-y-6">
              {/* Score Header */}
              <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-slate-800">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 text-xs text-slate-400">
                    <span>{result.category}</span>
                    <span aria-hidden="true">·</span>
                    <span>Detected: {result.detectedLanguage}</span>
                  </div>
                  <h2 className="text-xl font-bold text-slate-50">
                    {result.severity === 'critical' && 'Critical Threat Detected'}
                    {result.severity === 'high' && 'High Phishing / Scam Risk'}
                    {result.severity === 'medium' && 'Moderate Caution Advised'}
                    {result.severity === 'low' && 'Low Risk / Likely Benign'}
                  </h2>
                </div>

                <div className="flex items-center gap-4">
                  <button
                    type="button"
                    onClick={() => speakScanResult(result, targetLanguage)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                      voice.speakingId === 'scanner_result'
                        ? 'bg-red-500 text-slate-950'
                        : 'bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-500/40 text-cyan-200'
                    }`}
                  >
                    {voice.speakingId === 'scanner_result' ? (
                      <>
                        <VolumeX className="w-3.5 h-3.5" />
                        Stop Voice
                      </>
                    ) : (
                      <>
                        <Volume2 className="w-3.5 h-3.5" />
                        Read All Aloud
                      </>
                    )}
                  </button>
                  <div className="text-right">
                    <p className="text-xs text-slate-400">Risk Score</p>
                    <p
                      className={`text-3xl font-bold font-mono tabular-nums ${
                        result.riskScore >= 75
                          ? 'text-red-400'
                          : result.riskScore >= 50
                            ? 'text-amber-400'
                            : 'text-emerald-400'
                      }`}
                    >
                      {result.riskScore}
                      <span className="text-sm text-slate-400 font-normal"> / 100</span>
                    </p>
                  </div>
                </div>
              </div>

              <p className="text-sm text-slate-200 leading-relaxed">{result.summary}</p>

              {/* Simple Regional Explanation */}
              <div className="p-4 bg-slate-950 border border-slate-800 rounded-lg space-y-1.5">
                <p className="text-xs font-semibold text-cyan-400">
                  Plain-Language Explanation ({LANGUAGE_OPTIONS.find((l) => l.code === targetLanguage)?.nativeLabel || 'English'})
                </p>
                <p className="text-sm text-slate-200 leading-relaxed">
                  {result.regionalExplanation}
                </p>
              </div>

              {/* Findings & Next Steps */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                <div className="space-y-2">
                  <h3 className="text-xs font-semibold text-red-400">Detected Red Flags</h3>
                  <ul className="space-y-1.5 text-xs text-slate-300">
                    {result.findings.map((f, idx) => (
                      <li key={idx} className="flex items-start gap-2">
                        <AlertOctagon className="w-3.5 h-3.5 text-red-400 shrink-0 mt-0.5" />
                        <span>{f}</span>
                      </li>
                    ))}
                  </ul>
                </div>
                <div className="space-y-2">
                  <h3 className="text-xs font-semibold text-emerald-400">What To Do Next</h3>
                  <ol className="space-y-1.5 text-xs text-slate-300 list-decimal list-inside">
                    {result.recommendations.map((r, idx) => (
                      <li key={idx} className="leading-relaxed">
                        {r}
                      </li>
                    ))}
                  </ol>
                </div>
              </div>

              {/* Automated Incident Response Workflows */}
              <div className="pt-4 border-t border-slate-800 space-y-3">
                <h3 className="text-xs font-semibold text-slate-300">
                  Automated Incident Response Workflows
                </h3>
                <div className="flex flex-wrap gap-2.5">
                  <button
                    type="button"
                    disabled={contained}
                    onClick={handleAutomatedContainment}
                    className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                      contained
                        ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                        : 'bg-red-500 hover:bg-red-400 text-slate-950'
                    }`}
                  >
                    {contained ? (
                      <>
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Contained &amp; Team Alerted
                      </>
                    ) : (
                      <>
                        <ShieldAlert className="w-3.5 h-3.5" />
                        Quarantine &amp; Broadcast Alert
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={copyFamilyAlert}
                    className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-medium text-slate-200 whitespace-nowrap shrink-0"
                  >
                    <Copy className="w-3.5 h-3.5 text-cyan-400" />
                    Copy Family Alert
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      onEscalateToReport({
                        category: result.category,
                        description: result.summary,
                        indicators: result.extractedUrls,
                      })
                    }
                    className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-medium text-slate-200 whitespace-nowrap shrink-0"
                  >
                    Build Cybercrime Dossier
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
