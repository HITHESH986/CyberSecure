import React, { useEffect, useState } from 'react';
import {
  Building2,
  CheckCircle2,
  Download,
  ExternalLink,
  Fingerprint,
  Lock,
  PhoneCall,
  Shield,
  Users,
} from 'lucide-react';
import {
  BiometricSupportStatus,
  checkBiometricSupport,
  enrollBiometricPasskey,
  verifyBiometricPasskey,
} from '../lib/biometric';
import {
  updateUserPrivateSettings,
  updateUserProfileFields,
  updateUserRoleAdmin,
} from '../lib/firestoreService';
import {
  ComplianceLogRecord,
  UserPrivateInfo,
  UserProfile,
  UserRole,
} from '../types';

interface GovernanceAdminViewProps {
  userProfile: UserProfile | null;
  privateInfo: UserPrivateInfo | null;
  teamMembers: UserProfile[];
  complianceLogs: ComplianceLogRecord[];
  biometricVerifiedSession: boolean;
  onBiometricVerified: (verified: boolean) => void;
  onRefreshGovernance: () => void;
  onProfileUpdated: (next: Partial<UserProfile>) => void;
  onNotify: (msg: string, tone?: 'info' | 'danger' | 'success') => void;
}

const INDIAN_GOV_CYBER_PORTALS = [
  {
    name: 'National Cyber Crime Reporting Portal (NCRP · MHA / I4C)',
    url: 'https://cybercrime.gov.in',
    contact: 'Helpline 1930 (24x7)',
    purpose: 'Official Government of India portal to report financial cyber fraud, Digital Arrest scams, phishing, and online harassment.',
  },
  {
    name: 'CERT-In (Indian Computer Emergency Response Team · MeitY)',
    url: 'https://www.cert-in.org.in',
    contact: 'incident@cert-in.org.in',
    purpose: 'National nodal agency for cybersecurity incident response, security advisories, and vulnerability reporting.',
  },
  {
    name: 'Sanchar Saathi & Chakshu Portal (Dept. of Telecommunications)',
    url: 'https://sancharsaathi.gov.in',
    contact: 'Chakshu · TAFCOP · CEIR',
    purpose: 'Report suspected fraud calls/SMS/WhatsApp numbers, verify mobile connections issued on your ID, and block stolen phones.',
  },
  {
    name: 'Cyber Swachhta Kendra (CERT-In Botnet & Malware Centre)',
    url: 'https://www.csk.gov.in',
    contact: 'Free Citizen Tools',
    purpose: 'Government portal providing free malware/botnet scanning and device cleaning utilities for citizens.',
  },
  {
    name: 'RBI Sachet Portal (Reserve Bank of India)',
    url: 'https://sachet.rbi.org.in',
    contact: 'Financial Fraud & Apps',
    purpose: 'Check registered financial institutions and report unauthorized digital lending apps or illegal deposit schemes.',
  },
  {
    name: 'NCIIPC (National Critical Information Infrastructure Protection Centre)',
    url: 'https://nciipc.gov.in',
    contact: 'Critical Infrastructure',
    purpose: 'National agency protecting critical sectors (banking, telecom, power, health) with security guidelines and disclosure.',
  },
];

export const GovernanceAdminView: React.FC<GovernanceAdminViewProps> = ({
  userProfile,
  privateInfo,
  teamMembers,
  complianceLogs,
  biometricVerifiedSession,
  onBiometricVerified,
  onRefreshGovernance,
  onProfileUpdated,
  onNotify,
}) => {
  const [bioSupport, setBioSupport] = useState<BiometricSupportStatus | null>(null);
  const [bioBusy, setBioBusy] = useState(false);
  const [roleBusyUid, setRoleBusyUid] = useState<string | null>(null);

  useEffect(() => {
    checkBiometricSupport().then(setBioSupport);
  }, []);

  const isAdminUser = userProfile?.role === 'admin';

  const handleEnrollBiometric = async () => {
    if (!userProfile || !privateInfo) {
      onNotify('Sign in with Google before enrolling biometric passkey.', 'danger');
      return;
    }
    setBioBusy(true);
    try {
      const res = await enrollBiometricPasskey({
        uid: userProfile.uid,
        email: privateInfo.email,
        displayName: userProfile.displayName,
      });
      await updateUserProfileFields(userProfile.uid, {
        biometricEnabled: true,
        biometricCredentialId: res.credentialId,
      });
      onProfileUpdated({
        biometricEnabled: true,
        biometricCredentialId: res.credentialId,
      });
      onBiometricVerified(true);
      onNotify('Hardware biometric passkey enrolled and verified.', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Biometric enrollment failed.', 'danger');
    } finally {
      setBioBusy(false);
    }
  };

  const handleVerifyBiometric = async () => {
    if (!userProfile?.biometricCredentialId) return;
    setBioBusy(true);
    try {
      const ok = await verifyBiometricPasskey(userProfile.biometricCredentialId);
      if (ok) {
        onBiometricVerified(true);
        onNotify('Biometric hardware verification succeeded.', 'success');
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Biometric verification cancelled.', 'danger');
    } finally {
      setBioBusy(false);
    }
  };

  const handleToggleConsent = async (field: 'gdprConsent' | 'hipaaAck') => {
    if (!userProfile || !privateInfo) return;
    const nextGdpr = field === 'gdprConsent' ? !privateInfo.gdprConsent : privateInfo.gdprConsent;
    const nextHipaa = field === 'hipaaAck' ? !privateInfo.hipaaAck : privateInfo.hipaaAck;
    try {
      await updateUserPrivateSettings(userProfile.uid, privateInfo.email, {
        gdprConsent: nextGdpr,
        hipaaAck: nextHipaa,
        familyChecklist: privateInfo.familyChecklist,
      });
      onRefreshGovernance();
      onNotify('Compliance preferences updated.', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not update settings.', 'danger');
    }
  };

  const handleRoleChange = async (targetUid: string, nextRole: UserRole) => {
    if (!userProfile || !isAdminUser) {
      onNotify('Only administrators can modify team member roles.', 'danger');
      return;
    }
    setRoleBusyUid(targetUid);
    try {
      await updateUserRoleAdmin(userProfile.uid, targetUid, nextRole);
      onRefreshGovernance();
      onNotify(`Team role updated to ${nextRole} and logged.`, 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Role update failed.', 'danger');
    } finally {
      setRoleBusyUid(null);
    }
  };

  const exportAuditTrail = () => {
    const headers = ['LogID', 'ActorUID', 'Regulation', 'Action', 'Resource', 'Outcome'];
    const rows = complianceLogs.map((l) => [
      l.id,
      l.actorId,
      l.regulation,
      `"${l.action.replace(/"/g, '""')}"`,
      `"${l.resourceRef.replace(/"/g, '""')}"`,
      `"${l.outcome.replace(/"/g, '""')}"`,
    ]);
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `gdpr-hipaa-audit-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify('Compliance audit trail exported.', 'success');
  };

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold text-slate-50">Security Governance, Biometrics &amp; Compliance</h1>
        <p className="text-sm text-slate-400 mt-1">
          Manage hardware biometric login verification, role-based access control (RBAC), and GDPR / HIPAA audit records.
        </p>
      </div>

      {/* Biometric Login & Compliance Toggles */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-6 bg-[#0D1320] border border-slate-800/90 rounded-xl p-6 space-y-5">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Fingerprint className="w-5 h-5 text-cyan-400" />
              <h2 className="text-lg font-semibold text-slate-100">01. Biometric Identification (WebAuthn)</h2>
            </div>
            {biometricVerifiedSession && (
              <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-400">
                <CheckCircle2 className="w-3.5 h-3.5" />
                Session Verified
              </span>
            )}
          </div>

          <p className="text-xs text-slate-300 leading-relaxed">
            {bioSupport?.reason || 'Checking device WebAuthn biometric hardware availability...'}
          </p>

          {userProfile ? (
            <div className="p-4 bg-slate-950 border border-slate-800 rounded-lg space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-400">Account Role</span>
                <span className="font-mono font-semibold text-cyan-400 uppercase">{userProfile.role}</span>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-400">Passkey Status</span>
                <span className={userProfile.biometricEnabled ? 'text-emerald-400 font-medium' : 'text-amber-400 font-medium'}>
                  {userProfile.biometricEnabled ? 'Enrolled on Device' : 'Not Enrolled'}
                </span>
              </div>
              <div className="flex flex-wrap gap-2.5 pt-2">
                <button
                  type="button"
                  disabled={bioBusy}
                  onClick={handleEnrollBiometric}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-semibold whitespace-nowrap shrink-0"
                >
                  <Fingerprint className="w-4 h-4" />
                  {userProfile.biometricEnabled ? 'Re-Enroll Passkey' : 'Enroll Touch ID / Face ID'}
                </button>
                {userProfile.biometricEnabled && (
                  <button
                    type="button"
                    disabled={bioBusy}
                    onClick={handleVerifyBiometric}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-medium text-slate-200 whitespace-nowrap shrink-0"
                  >
                    <Lock className="w-3.5 h-3.5 text-emerald-400" />
                    Verify Biometric Now
                  </button>
                )}
              </div>
            </div>
          ) : (
            <p className="text-xs text-amber-400">Sign in with Google to enroll a hardware biometric passkey.</p>
          )}
        </div>

        {/* GDPR & HIPAA Safeguards */}
        <div className="lg:col-span-6 bg-[#0D1320] border border-slate-800/90 rounded-xl p-6 space-y-5">
          <div className="flex items-center gap-2.5">
            <Shield className="w-5 h-5 text-emerald-400" />
            <h2 className="text-lg font-semibold text-slate-100">02. GDPR &amp; HIPAA Compliance Controls</h2>
          </div>

          <div className="space-y-3 text-xs">
            <div className="p-4 bg-slate-950 border border-slate-800 rounded-lg flex items-center justify-between gap-4">
              <div className="space-y-1">
                <p className="font-semibold text-slate-100">GDPR Data Minimization &amp; PII Isolation</p>
                <p className="text-slate-400">
                  Private identifiers are isolated to owner-only subcollections; shared threat alerts strip personal data.
                </p>
              </div>
              <input
                type="checkbox"
                checked={Boolean(privateInfo?.gdprConsent)}
                onChange={() => handleToggleConsent('gdprConsent')}
                disabled={!privateInfo}
                className="w-4 h-4 accent-cyan-500 shrink-0"
              />
            </div>

            <div className="p-4 bg-slate-950 border border-slate-800 rounded-lg flex items-center justify-between gap-4">
              <div className="space-y-1">
                <p className="font-semibold text-slate-100">HIPAA §164.308 Security Audit Trail</p>
                <p className="text-slate-400">
                  Every containment action, incident dossier, and role change writes an immutable audit log entry.
                </p>
              </div>
              <input
                type="checkbox"
                checked={Boolean(privateInfo?.hipaaAck)}
                onChange={() => handleToggleConsent('hipaaAck')}
                disabled={!privateInfo}
                className="w-4 h-4 accent-cyan-500 shrink-0"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Role-Based Access Control Team Directory */}
      <section className="bg-[#0D1320] border border-slate-800/90 rounded-xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Users className="w-5 h-5 text-cyan-400" />
            <div>
              <h2 className="text-lg font-semibold text-slate-100">03. Role-Based Access Control (RBAC)</h2>
              <p className="text-xs text-slate-400">
                Admins can promote team members to Analyst or Responder roles enforced directly by Firestore security rules.
              </p>
            </div>
          </div>
        </div>

        {teamMembers.length === 0 ? (
          <p className="text-xs text-slate-400 py-4">Sign in to view team directory and role assignments.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400">
                  <th className="py-2.5 pr-4 font-medium">Team Member</th>
                  <th className="py-2.5 pr-4 font-medium">Biometric</th>
                  <th className="py-2.5 pr-4 font-medium">Training Points</th>
                  <th className="py-2.5 pl-4 font-medium text-right">Assigned Role</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {teamMembers.map((m) => (
                  <tr key={m.uid} className="hover:bg-slate-900/40">
                    <td className="py-2.5 pr-4 font-medium text-slate-100">
                      {m.displayName}
                      {userProfile?.uid === m.uid ? ' (You)' : ''}
                    </td>
                    <td className="py-2.5 pr-4 text-slate-400">
                      {m.biometricEnabled ? 'Passkey Enrolled' : 'Standard'}
                    </td>
                    <td className="py-2.5 pr-4 font-mono tabular-nums text-cyan-400">
                      {m.points} pts
                    </td>
                    <td className="py-2.5 pl-4 text-right">
                      {isAdminUser ? (
                        <select
                          value={m.role}
                          disabled={roleBusyUid === m.uid}
                          onChange={(e) => handleRoleChange(m.uid, e.target.value as UserRole)}
                          className="px-2.5 py-1 rounded bg-slate-950 border border-slate-700 text-xs text-slate-100"
                        >
                          <option value="member">Member</option>
                          <option value="analyst">Analyst</option>
                          <option value="responder">Responder</option>
                          <option value="admin">Admin</option>
                        </select>
                      ) : (
                        <span className="font-mono uppercase text-slate-300">{m.role}</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Immutable GDPR / HIPAA Audit Trail */}
      <section className="bg-[#0D1320] border border-slate-800/90 rounded-xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-slate-100">04. Immutable GDPR &amp; HIPAA Audit Logs</h2>
            <p className="text-xs text-slate-400">Append-only compliance ledger for containment and RBAC actions</p>
          </div>
          <button
            type="button"
            onClick={exportAuditTrail}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-medium text-slate-200"
          >
            <Download className="w-3.5 h-3.5 text-cyan-400" />
            Export Audit CSV
          </button>
        </div>

        {complianceLogs.length === 0 ? (
          <p className="text-xs text-slate-400 py-6 text-center border border-dashed border-slate-800 rounded-lg">
            No audit events recorded yet. Triggering threat containment, filing a dossier, or changing roles records an immutable entry here.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400">
                  <th className="py-2 pr-4 font-medium">Regulation</th>
                  <th className="py-2 pr-4 font-medium">Action</th>
                  <th className="py-2 pr-4 font-medium">Resource</th>
                  <th className="py-2 pl-4 font-medium text-right">Outcome</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {complianceLogs.map((log) => (
                  <tr key={log.id}>
                    <td className="py-2.5 pr-4 font-mono text-emerald-400">{log.regulation}</td>
                    <td className="py-2.5 pr-4 text-slate-100">{log.action}</td>
                    <td className="py-2.5 pr-4 font-mono text-slate-400">{log.resourceRef}</td>
                    <td className="py-2.5 pl-4 text-right text-slate-300">{log.outcome}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Official Indian Government Cybersecurity Portals */}
      <section className="bg-[#0D1320] border border-slate-800/90 rounded-xl p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Building2 className="w-5 h-5 text-cyan-400" />
            <div>
              <h2 className="text-lg font-semibold text-slate-100">
                05. Indian Government Cybersecurity Portals
              </h2>
              <p className="text-xs text-slate-400">
                Official Government of India agencies, citizen cyber helplines, and incident reporting portals
              </p>
            </div>
          </div>
          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-xs font-semibold text-emerald-300">
            <PhoneCall className="w-3.5 h-3.5" />
            National Cyber Helpline: 1930
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {INDIAN_GOV_CYBER_PORTALS.map((portal) => (
            <a
              key={portal.name}
              href={portal.url}
              target="_blank"
              rel="noopener noreferrer"
              className="group p-4 rounded-xl bg-slate-950 border border-slate-800 hover:border-cyan-500/50 transition-colors flex flex-col justify-between gap-3"
            >
              <div className="space-y-1.5">
                <div className="flex items-start justify-between gap-2">
                  <h3 className="text-sm font-semibold text-slate-100 group-hover:text-cyan-300 transition-colors leading-snug">
                    {portal.name}
                  </h3>
                  <ExternalLink className="w-4 h-4 text-slate-500 group-hover:text-cyan-400 shrink-0 mt-0.5" />
                </div>
                <p className="text-xs font-mono text-emerald-400">{portal.contact}</p>
                <p className="text-xs text-slate-400 leading-relaxed">{portal.purpose}</p>
              </div>
              <p className="text-[11px] font-mono text-cyan-400 truncate">
                {portal.url.replace('https://', '')}
              </p>
            </a>
          ))}
        </div>
      </section>
    </div>
  );
};
