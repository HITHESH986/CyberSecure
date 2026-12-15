import React, { useEffect, useState } from 'react';
import {
  CheckSquare,
  Download,
  ExternalLink,
  FileText,
  PhoneCall,
  Plus,
  Square,
} from 'lucide-react';
import { createIncidentReport } from '../lib/firestoreService';
import { IncidentReportRecord, UserProfile } from '../types';

interface ReportingAssistantViewProps {
  userProfile: UserProfile | null;
  reports: IncidentReportRecord[];
  prefill?: { category: string; description: string; indicators: string[] } | null;
  onReportCreated: () => void;
  onNotify: (msg: string, tone?: 'info' | 'danger' | 'success') => void;
}

const EVIDENCE_CHECKLIST = [
  'Capture full-screen screenshots of chat / email / SMS showing sender ID and timestamp',
  'Record bank transaction ID, UTR reference number, and exact amount/time',
  'Preserve suspicious URLs, QR payload strings, or .apk filename without opening them again',
  'Save incoming caller phone numbers, Skype/WhatsApp IDs, and call duration logs',
  'Do not delete call history, browser cache, or offending emails until cyber police log the case',
];

const OFFICIAL_CHANNELS = [
  {
    name: 'National Cybercrime Helpline (India)',
    contact: 'Dial 1930 (24x7 Financial Freeze)',
    url: 'https://cybercrime.gov.in',
    when: 'Immediate action within 1 hour of UPI, card, or Digital Arrest money transfer.',
  },
  {
    name: 'National Cyber Crime Reporting Portal',
    contact: 'cybercrime.gov.in',
    url: 'https://cybercrime.gov.in',
    when: 'File formal complaints for phishing, digital arrest, impersonation, and malicious apps.',
  },
  {
    name: 'CERT-In Incident Reporting',
    contact: 'incident@cert-in.org.in',
    url: 'https://www.cert-in.org.in',
    when: 'Report enterprise phishing campaigns, malware APKs, and spoofed domains.',
  },
  {
    name: 'Chakshu (Sanchar Saathi Telecom Fraud)',
    contact: 'sancharsaathi.gov.in/sfc',
    url: 'https://sancharsaathi.gov.in',
    when: 'Report suspected fraudulent calls, SMS, or WhatsApp numbers.',
  },
];

export const ReportingAssistantView: React.FC<ReportingAssistantViewProps> = ({
  userProfile,
  reports,
  prefill,
  onReportCreated,
  onNotify,
}) => {
  const [scamCategory, setScamCategory] = useState('Digital Arrest');
  const [incidentTitle, setIncidentTitle] = useState('');
  const [description, setDescription] = useState('');
  const [identifierInput, setIdentifierInput] = useState('');
  const [suspectIdentifiers, setSuspectIdentifiers] = useState<string[]>([]);
  const [attachmentNames, setAttachmentNames] = useState<string[]>([]);
  const [checkedEvidence, setCheckedEvidence] = useState<string[]>([EVIDENCE_CHECKLIST[0]]);
  const [responseActions, setResponseActions] = useState<string[]>([
    'Blocked suspect contact & domain',
  ]);
  const [officialChannel, setOfficialChannel] = useState('National Cyber Crime Portal (1930 / cybercrime.gov.in)');
  const [gdprLogged, setGdprLogged] = useState(true);
  const [hipaaReviewed, setHipaaReviewed] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (prefill) {
      setScamCategory(prefill.category || 'Phishing');
      setIncidentTitle(`Escalated: ${prefill.category}`);
      setDescription(prefill.description || '');
      setSuspectIdentifiers(prefill.indicators || []);
    }
  }, [prefill]);

  const addIdentifier = () => {
    const val = identifierInput.trim();
    if (!val) return;
    if (!suspectIdentifiers.includes(val)) {
      setSuspectIdentifiers((prev) => [...prev, val].slice(0, 15));
    }
    setIdentifierInput('');
  };

  const handleEvidenceFiles = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []).map((f) => `${f.name} (${Math.round(f.size / 1024)} KB)`);
    if (files.length > 0) {
      setAttachmentNames((prev) => Array.from(new Set([...prev, ...files])).slice(0, 10));
    }
  };

  const toggleEvidenceItem = (item: string) => {
    setCheckedEvidence((prev) =>
      prev.includes(item) ? prev.filter((x) => x !== item) : [...prev, item],
    );
  };

  const handleSubmit = async (status: 'draft' | 'contained' | 'filed') => {
    if (!userProfile) {
      onNotify('Sign in to save structured incident dossiers.', 'danger');
      return;
    }
    if (incidentTitle.trim().length < 3 || description.trim().length < 5) {
      onNotify('Provide an incident title and description.', 'danger');
      return;
    }
    setSaving(true);
    try {
      await createIncidentReport({
        ownerId: userProfile.uid,
        scamCategory,
        incidentTitle: incidentTitle.trim(),
        description: description.trim(),
        suspectIdentifiers,
        evidenceChecklist: checkedEvidence,
        attachmentNames,
        responseActionsTaken: responseActions,
        officialChannel,
        status,
        gdprLogged,
        hipaaReviewed,
      });
      setIncidentTitle('');
      setDescription('');
      setSuspectIdentifiers([]);
      setAttachmentNames([]);
      onReportCreated();
      onNotify(`Incident dossier saved (${status}).`, 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to save incident report.', 'danger');
    } finally {
      setSaving(false);
    }
  };

  const exportDossierJson = (report?: IncidentReportRecord) => {
    const payload = report || {
      generatedAt: new Date().toISOString(),
      scamCategory,
      incidentTitle: incidentTitle || 'Draft Cybercrime Dossier',
      description,
      suspectIdentifiers,
      evidenceChecklist: checkedEvidence,
      attachmentNames,
      responseActionsTaken: responseActions,
      officialChannel,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `cybercrime-dossier-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify('Structured incident dossier exported.', 'success');
  };

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold text-slate-50">Cybercrime Reporting Assistant</h1>
        <p className="text-sm text-slate-400 mt-1">
          Organize URLs, screenshots, and transaction identifiers into a structured dossier ready for official law enforcement channels.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Structured Dossier Builder */}
        <div className="lg:col-span-7 bg-[#0D1320] border border-slate-800/90 rounded-xl p-6 space-y-5">
          <h2 className="text-lg font-semibold text-slate-100">01. Build Structured Incident Dossier</h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs text-slate-400">Scam Category</label>
              <select
                value={scamCategory}
                onChange={(e) => setScamCategory(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-sm text-slate-100"
              >
                <option value="Digital Arrest">Digital Arrest / Impersonation</option>
                <option value="Phishing Email">Phishing Email / Credential Theft</option>
                <option value="Financial / UPI Fraud">Financial / UPI / QR Fraud</option>
                <option value="Malicious APK">Malicious Android APK</option>
                <option value="AI Voice Scam">AI Voice / Relative Distress Scam</option>
                <option value="Fake Website">Fake Lookalike Website</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <label className="text-xs text-slate-400">Official Filing Channel</label>
              <select
                value={officialChannel}
                onChange={(e) => setOfficialChannel(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-sm text-slate-100"
              >
                <option value="National Cyber Crime Portal (1930 / cybercrime.gov.in)">
                  National Cyber Crime Portal (1930)
                </option>
                <option value="CERT-In (incident@cert-in.org.in)">CERT-In Enterprise Desk</option>
                <option value="Local Cyber Crime Police Station">Local Cyber Crime Police Station</option>
                <option value="Bank Fraud Ombudsman / RBI Sachet">Bank Fraud Desk &amp; RBI</option>
              </select>
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs text-slate-400">Incident Title</label>
            <input
              type="text"
              value={incidentTitle}
              onChange={(e) => setIncidentTitle(e.target.value)}
              placeholder="e.g. Fake Customs Video Call Demanding Escrow Transfer"
              className="w-full px-3.5 py-2 rounded-lg bg-slate-950 border border-slate-800 text-sm text-slate-100 placeholder-slate-500"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs text-slate-400">Chronological Summary &amp; Financial / Data Impact</label>
            <textarea
              rows={4}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Summarize date/time, how contact was initiated, exact demands made, and any transaction UTR or compromised systems..."
              className="w-full px-3.5 py-2.5 rounded-lg bg-slate-950 border border-slate-800 text-sm text-slate-100 placeholder-slate-500"
            />
          </div>

          {/* Suspect Identifiers */}
          <div className="space-y-2">
            <label className="text-xs text-slate-400">
              Suspect URLs, Phone Numbers, UPI IDs, or Email Addresses
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={identifierInput}
                onChange={(e) => setIdentifierInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addIdentifier();
                  }
                }}
                placeholder="Add URL, +91 number, UPI ID, or email..."
                className="flex-1 px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-xs font-mono text-slate-100 placeholder-slate-500"
              />
              <button
                type="button"
                onClick={addIdentifier}
                className="inline-flex items-center gap-1 px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-medium text-cyan-300"
              >
                <Plus className="w-3.5 h-3.5" />
                Add
              </button>
            </div>
            {suspectIdentifiers.length > 0 && (
              <div className="text-xs font-mono text-slate-300 space-y-1 pt-1">
                {suspectIdentifiers.map((id, i) => (
                  <div key={i} className="flex items-center justify-between bg-slate-950 px-3 py-1.5 rounded border border-slate-800">
                    <span className="truncate">{id}</span>
                    <button
                      type="button"
                      onClick={() => setSuspectIdentifiers((prev) => prev.filter((_, idx) => idx !== i))}
                      className="text-slate-500 hover:text-red-400 ml-3"
                    >
                      Remove
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Screenshot / Evidence File Index */}
          <div className="space-y-2">
            <label className="text-xs text-slate-400">Attach Screenshot / Call Log References</label>
            <input
              type="file"
              multiple
              onChange={handleEvidenceFiles}
              className="block w-full text-xs text-slate-400 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border file:border-slate-700 file:text-xs file:font-medium file:bg-slate-900 file:text-slate-200 hover:file:bg-slate-800"
            />
            {attachmentNames.length > 0 && (
              <p className="text-xs text-emerald-400 font-mono">
                Cataloged: {attachmentNames.join(' · ')}
              </p>
            )}
          </div>

          {/* Compliance toggles */}
          <div className="flex flex-wrap gap-5 pt-2 text-xs text-slate-300">
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={gdprLogged}
                onChange={(e) => setGdprLogged(e.target.checked)}
                className="accent-cyan-500"
              />
              Log under GDPR Art. 33 (72h Breach Record)
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={hipaaReviewed}
                onChange={(e) => setHipaaReviewed(e.target.checked)}
                className="accent-cyan-500"
              />
              Verify HIPAA §164.308 PHI Impact Check
            </label>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-slate-800">
            <button
              type="button"
              onClick={() => exportDossierJson()}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-medium text-slate-200"
            >
              <Download className="w-3.5 h-3.5 text-cyan-400" />
              Export Dossier JSON
            </button>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={saving}
                onClick={() => handleSubmit('contained')}
                className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-medium text-amber-300"
              >
                Save as Contained
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => handleSubmit('filed')}
                className="px-5 py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-semibold"
              >
                {saving ? 'Saving...' : 'Finalize & File Record'}
              </button>
            </div>
          </div>
        </div>

        {/* Right Column: Evidence Checklist + Official Channels */}
        <div className="lg:col-span-5 space-y-6">
          <div className="bg-[#0D1320] border border-slate-800/90 rounded-xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-100">02. Evidence Preservation Checklist</h2>
              <span className="text-xs font-mono tabular-nums text-cyan-400">
                {checkedEvidence.length} / {EVIDENCE_CHECKLIST.length}
              </span>
            </div>
            <div className="space-y-2.5">
              {EVIDENCE_CHECKLIST.map((item) => {
                const checked = checkedEvidence.includes(item);
                return (
                  <button
                    key={item}
                    type="button"
                    onClick={() => toggleEvidenceItem(item)}
                    className="w-full text-left flex items-start gap-2.5 text-xs py-1.5 hover:bg-slate-900/40 rounded px-1"
                  >
                    {checked ? (
                      <CheckSquare className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                    ) : (
                      <Square className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
                    )}
                    <span className={checked ? 'text-emerald-300' : 'text-slate-300'}>{item}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="bg-[#0D1320] border border-slate-800/90 rounded-xl p-6 space-y-4">
            <div className="flex items-center gap-2 text-cyan-400">
              <PhoneCall className="w-4 h-4" />
              <h2 className="text-base font-semibold text-slate-100">03. Official Reporting Channels</h2>
            </div>
            <div className="divide-y divide-slate-800/80">
              {OFFICIAL_CHANNELS.map((ch) => (
                <div key={ch.name} className="py-3 first:pt-0 last:pb-0 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-100">{ch.name}</span>
                    <a
                      href={ch.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs text-cyan-400 hover:underline shrink-0"
                    >
                      {ch.contact}
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                  <p className="text-xs text-slate-400">{ch.when}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Saved Incident Dossiers */}
      <section className="bg-[#0D1320] border border-slate-800/90 rounded-xl p-6 space-y-4">
        <h2 className="text-lg font-semibold text-slate-100">04. Saved Incident Dossiers</h2>
        {reports.length === 0 ? (
          <div className="py-8 text-center border border-dashed border-slate-800 rounded-lg space-y-2">
            <FileText className="w-5 h-5 text-slate-500 mx-auto" />
            <p className="text-xs text-slate-400">
              No incident dossiers saved yet. Create a report above to preserve evidence and compliance records.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-800/80">
            {reports.map((rep) => (
              <div key={rep.id} className="py-3.5 flex flex-wrap items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 text-xs text-slate-400">
                    <span className="text-cyan-400 font-semibold">{rep.status.toUpperCase()}</span>
                    <span aria-hidden="true">·</span>
                    <span>{rep.scamCategory}</span>
                    <span aria-hidden="true">·</span>
                    <span>{rep.officialChannel}</span>
                  </div>
                  <p className="text-sm font-semibold text-slate-100">{rep.incidentTitle}</p>
                  <p className="text-xs text-slate-400 line-clamp-1">{rep.description}</p>
                </div>
                <button
                  type="button"
                  onClick={() => exportDossierJson(rep)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs text-slate-200"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download JSON
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
