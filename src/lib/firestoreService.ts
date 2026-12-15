import { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import {
  ComplianceLogRecord,
  IncidentReportRecord,
  LanguageCode,
  ScanType,
  SeverityLevel,
  ThreatAlertRecord,
  ThreatScanRecord,
  UserPrivateInfo,
  UserProfile,
  UserRole,
} from '../types';

export function makeSafeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now()}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
}

function clampStr(val: string, maxLen: number, fallback = 'N/A'): string {
  const trimmed = (val || '').trim();
  if (!trimmed) return fallback.slice(0, maxLen);
  return trimmed.slice(0, maxLen);
}

function clampArray(arr: string[], maxItems: number, maxItemLen: number): string[] {
  return (arr || [])
    .map((s) => String(s || '').trim().slice(0, maxItemLen))
    .filter(Boolean)
    .slice(0, maxItems);
}

export async function bootstrapUserRecords(user: User): Promise<{
  profile: UserProfile;
  privateInfo: UserPrivateInfo;
}> {
  const userPath = `users/${user.uid}`;
  const privatePath = `users/${user.uid}/private/info`;

  let profile: UserProfile | null = null;
  let existingProfileSnap = null;
  try {
    existingProfileSnap = await getDoc(doc(db, 'users', user.uid));
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, userPath);
  }

  if (existingProfileSnap.exists()) {
    profile = existingProfileSnap.data() as UserProfile;
  } else {
    const initialRole: UserRole =
      user.email === 'notxhere99@gmail.com' && user.emailVerified ? 'admin' : 'member';
    const newProfile: UserProfile = {
      uid: user.uid,
      displayName: clampStr(user.displayName || user.email?.split('@')[0] || 'Defender', 80),
      role: initialRole,
      biometricEnabled: false,
      biometricCredentialId: '',
      points: 100,
      badges: ['First Line Sentinel'],
      completedModules: [],
      streakDays: 1,
      preferredLanguage: 'en',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    try {
      await setDoc(doc(db, 'users', user.uid), newProfile);
      profile = newProfile;
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, userPath);
    }
  }

  let privateInfo: UserPrivateInfo | null = null;
  let existingPrivSnap = null;
  try {
    existingPrivSnap = await getDoc(doc(db, 'users', user.uid, 'private', 'info'));
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, privatePath);
  }

  if (existingPrivSnap.exists()) {
    privateInfo = existingPrivSnap.data() as UserPrivateInfo;
  } else {
    const newPriv: UserPrivateInfo = {
      uid: user.uid,
      email: clampStr(user.email || 'user@cyberx.local', 160),
      gdprConsent: true,
      hipaaAck: true,
      familyChecklist: ['enable_2fa', 'verify_caller_1930'],
      updatedAt: serverTimestamp(),
    };
    try {
      await setDoc(doc(db, 'users', user.uid, 'private', 'info'), newPriv);
      privateInfo = newPriv;
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, privatePath);
    }
  }

  return { profile: profile!, privateInfo: privateInfo! };
}

export async function updateUserProfileFields(
  uid: string,
  fields: Partial<
    Pick<
      UserProfile,
      | 'displayName'
      | 'biometricEnabled'
      | 'biometricCredentialId'
      | 'points'
      | 'badges'
      | 'completedModules'
      | 'streakDays'
      | 'preferredLanguage'
    >
  >,
): Promise<void> {
  const path = `users/${uid}`;
  try {
    const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (fields.displayName !== undefined) payload.displayName = clampStr(fields.displayName, 80);
    if (fields.biometricEnabled !== undefined) payload.biometricEnabled = Boolean(fields.biometricEnabled);
    if (fields.biometricCredentialId !== undefined)
      payload.biometricCredentialId = String(fields.biometricCredentialId).slice(0, 256);
    if (fields.points !== undefined) payload.points = Math.max(0, Math.min(1000000, Math.round(fields.points)));
    if (fields.badges !== undefined) payload.badges = clampArray(fields.badges, 20, 64);
    if (fields.completedModules !== undefined)
      payload.completedModules = clampArray(fields.completedModules, 20, 64);
    if (fields.streakDays !== undefined)
      payload.streakDays = Math.max(0, Math.min(3650, Math.round(fields.streakDays)));
    if (fields.preferredLanguage !== undefined) payload.preferredLanguage = fields.preferredLanguage;

    await updateDoc(doc(db, 'users', uid), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function updateUserRoleAdmin(
  adminUid: string,
  targetUid: string,
  newRole: UserRole,
): Promise<void> {
  const path = `users/${targetUid}`;
  try {
    await updateDoc(doc(db, 'users', targetUid), {
      role: newRole,
      updatedAt: serverTimestamp(),
    });
    await createComplianceLog({
      actorId: adminUid,
      action: `Role changed to ${newRole}`,
      regulation: 'GDPR+HIPAA',
      resourceRef: `users/${targetUid}`,
      outcome: 'RBAC policy updated',
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function updateUserPrivateSettings(
  uid: string,
  email: string,
  updates: {
    gdprConsent: boolean;
    hipaaAck: boolean;
    familyChecklist: string[];
  },
): Promise<void> {
  const path = `users/${uid}/private/info`;
  try {
    await updateDoc(doc(db, 'users', uid, 'private', 'info'), {
      email: clampStr(email, 160),
      gdprConsent: Boolean(updates.gdprConsent),
      hipaaAck: Boolean(updates.hipaaAck),
      familyChecklist: clampArray(updates.familyChecklist, 20, 80),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function saveThreatScan(params: {
  ownerId: string;
  scanType: ScanType;
  targetSummary: string;
  riskScore: number;
  severity: SeverityLevel;
  category: string;
  language: string;
  findings: string[];
  recommendations: string[];
}): Promise<ThreatScanRecord> {
  const id = makeSafeId('scan');
  const path = `threatScans/${id}`;
  const record: ThreatScanRecord = {
    id,
    ownerId: params.ownerId,
    scanType: params.scanType,
    targetSummary: clampStr(params.targetSummary, 240, 'Scanned artifact'),
    riskScore: Math.max(0, Math.min(100, Math.round(params.riskScore))),
    severity: params.severity,
    category: clampStr(params.category, 80, 'Suspicious'),
    language: clampStr(params.language, 16, 'en'),
    findings: clampArray(params.findings, 15, 220),
    recommendations: clampArray(params.recommendations, 10, 220),
    containmentStatus: 'open',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, 'threatScans', id), record);
    return record;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function containThreatScan(params: {
  scanId: string;
  actorId: string;
  title: string;
  vector: ThreatAlertRecord['vector'];
  severity: SeverityLevel;
  summary: string;
  indicators: string[];
  broadcastAlert: boolean;
}): Promise<void> {
  const scanPath = `threatScans/${params.scanId}`;
  try {
    await updateDoc(doc(db, 'threatScans', params.scanId), {
      containmentStatus: 'quarantined',
      updatedAt: serverTimestamp(),
    });

    if (params.broadcastAlert) {
      const alertId = makeSafeId('alert');
      const alertSev: ThreatAlertRecord['severity'] =
        params.severity === 'critical'
          ? 'critical'
          : params.severity === 'high'
            ? 'high'
            : 'medium';
      await setDoc(doc(db, 'threatAlerts', alertId), {
        id: alertId,
        reporterId: params.actorId,
        title: clampStr(params.title, 140, 'Automated Threat Containment'),
        vector: params.vector,
        severity: alertSev,
        region: 'India / Global',
        summary: clampStr(params.summary, 400, 'Containment workflow triggered.'),
        indicators: clampArray(params.indicators, 10, 120),
        status: 'active',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    await createComplianceLog({
      actorId: params.actorId,
      action: 'Automated Threat Containment Executed',
      regulation: 'GDPR+HIPAA',
      resourceRef: scanPath,
      outcome: 'Artifact quarantined & audit logged',
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, scanPath);
  }
}

export async function updateThreatAlertStatus(
  alertId: string,
  status: 'active' | 'contained' | 'archived',
  actorId: string,
): Promise<void> {
  const path = `threatAlerts/${alertId}`;
  try {
    await updateDoc(doc(db, 'threatAlerts', alertId), {
      status,
      updatedAt: serverTimestamp(),
    });
    await createComplianceLog({
      actorId,
      action: `Alert status set to ${status}`,
      regulation: 'GDPR',
      resourceRef: path,
      outcome: 'Real-time feed updated',
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function publishThreatAlert(params: {
  reporterId: string;
  title: string;
  vector: ThreatAlertRecord['vector'];
  severity: ThreatAlertRecord['severity'];
  region: string;
  summary: string;
  indicators: string[];
}): Promise<void> {
  const id = makeSafeId('alert');
  const path = `threatAlerts/${id}`;
  try {
    await setDoc(doc(db, 'threatAlerts', id), {
      id,
      reporterId: params.reporterId,
      title: clampStr(params.title, 140),
      vector: params.vector,
      severity: params.severity,
      region: clampStr(params.region, 64, 'National'),
      summary: clampStr(params.summary, 400),
      indicators: clampArray(params.indicators, 10, 120),
      status: 'active',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function createIncidentReport(params: {
  ownerId: string;
  scamCategory: string;
  incidentTitle: string;
  description: string;
  suspectIdentifiers: string[];
  evidenceChecklist: string[];
  attachmentNames: string[];
  responseActionsTaken: string[];
  officialChannel: string;
  status: 'draft' | 'contained' | 'filed';
  gdprLogged: boolean;
  hipaaReviewed: boolean;
}): Promise<IncidentReportRecord> {
  const id = makeSafeId('inc');
  const path = `incidentReports/${id}`;
  const docData: IncidentReportRecord = {
    id,
    ownerId: params.ownerId,
    scamCategory: clampStr(params.scamCategory, 80, 'Phishing'),
    incidentTitle: clampStr(params.incidentTitle, 140, 'Cyber Incident Report'),
    description: clampStr(params.description, 1500, 'Incident details recorded.'),
    suspectIdentifiers: clampArray(params.suspectIdentifiers, 15, 160),
    evidenceChecklist: clampArray(params.evidenceChecklist, 15, 120),
    attachmentNames: clampArray(params.attachmentNames, 10, 120),
    responseActionsTaken: clampArray(params.responseActionsTaken, 10, 120),
    officialChannel: clampStr(params.officialChannel, 120, 'cybercrime.gov.in / 1930'),
    status: params.status,
    gdprLogged: Boolean(params.gdprLogged),
    hipaaReviewed: Boolean(params.hipaaReviewed),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'incidentReports', id), docData);
    if (params.gdprLogged || params.hipaaReviewed) {
      await createComplianceLog({
        actorId: params.ownerId,
        action: `Incident dossier ${params.status}`,
        regulation: params.gdprLogged && params.hipaaReviewed ? 'GDPR+HIPAA' : params.gdprLogged ? 'GDPR' : 'HIPAA',
        resourceRef: path,
        outcome: 'Evidence preserved',
      });
    }
    return docData;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function createComplianceLog(params: {
  actorId: string;
  action: string;
  regulation: ComplianceLogRecord['regulation'];
  resourceRef: string;
  outcome: string;
}): Promise<void> {
  const id = makeSafeId('clog');
  const path = `complianceLogs/${id}`;
  try {
    await setDoc(doc(db, 'complianceLogs', id), {
      id,
      actorId: params.actorId,
      action: clampStr(params.action, 120),
      regulation: params.regulation,
      resourceRef: clampStr(params.resourceRef, 140),
      outcome: clampStr(params.outcome, 120),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function deleteScanRecord(scanId: string): Promise<void> {
  const path = `threatScans/${scanId}`;
  try {
    await deleteDoc(doc(db, 'threatScans', scanId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

function toMillis(ts: unknown): number {
  if (!ts) return 0;
  if (typeof ts === 'object' && ts !== null && 'toMillis' in ts && typeof (ts as { toMillis: () => number }).toMillis === 'function') {
    return (ts as { toMillis: () => number }).toMillis();
  }
  if (typeof ts === 'object' && ts !== null && 'seconds' in ts) {
    return Number((ts as { seconds: number }).seconds) * 1000;
  }
  return 0;
}

export async function fetchUserScans(uid: string, isStaff: boolean): Promise<ThreatScanRecord[]> {
  const path = 'threatScans';
  try {
    const q = isStaff
      ? query(collection(db, 'threatScans'), orderBy('createdAt', 'desc'), limit(40))
      : query(collection(db, 'threatScans'), where('ownerId', '==', uid), limit(50));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as ThreatScanRecord)
      .sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function fetchIncidentReports(uid: string, isStaff: boolean): Promise<IncidentReportRecord[]> {
  const path = 'incidentReports';
  try {
    const q = isStaff
      ? query(collection(db, 'incidentReports'), orderBy('createdAt', 'desc'), limit(30))
      : query(collection(db, 'incidentReports'), where('ownerId', '==', uid), limit(40));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as IncidentReportRecord)
      .sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function fetchComplianceLogs(uid: string, isAdminUser: boolean): Promise<ComplianceLogRecord[]> {
  const path = 'complianceLogs';
  try {
    const q = isAdminUser
      ? query(collection(db, 'complianceLogs'), orderBy('createdAt', 'desc'), limit(50))
      : query(collection(db, 'complianceLogs'), where('actorId', '==', uid), limit(50));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as ComplianceLogRecord)
      .sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function fetchLeaderboardAndTeam(): Promise<UserProfile[]> {
  const path = 'users';
  try {
    const q = query(
      collection(db, 'users'),
      where('points', '>=', 0),
      orderBy('points', 'desc'),
      limit(25),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as UserProfile);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function seedSampleThreatTrends(uid: string): Promise<void> {
  const samples: Array<Omit<ThreatAlertRecord, 'id' | 'reporterId' | 'createdAt' | 'updatedAt'>> = [
    {
      title: 'Fake CBI / Customs Digital Arrest Skype Call Wave',
      vector: 'Digital Arrest',
      severity: 'critical',
      region: 'Bengaluru · Mumbai · Delhi',
      summary: 'Fraudsters impersonating customs & cyber police demand immediate RBI escrow verification transfers over video calls.',
      indicators: ['+91-8800-xxx-412', 'skype-cbi-verification', '1930-fake-notice'],
      status: 'active',
    },
    {
      title: 'Malicious RTO e-Challan & Bank KYC Android APK Distribution',
      vector: 'Malicious APK',
      severity: 'critical',
      region: 'Karnataka · Maharashtra',
      summary: 'WhatsApp forwards distribute trojanized .apk files requesting SMS and Accessibility permissions to steal banking OTPs.',
      indicators: ['rto-echallan-update.apk', 'BIND_ACCESSIBILITY_SERVICE', 'RECEIVE_SMS'],
      status: 'active',
    },
    {
      title: 'Tampered UPI QR Stickers & Fake Refund Quishing Links',
      vector: 'QR Quishing',
      severity: 'high',
      region: 'National',
      summary: 'Attackers send QR codes claiming instant cashback that actually trigger outbound UPI Collect / PIN authorization.',
      indicators: ['upi://pay?pa=refund-verify', 'rb.gy/k9x-claim'],
      status: 'active',
    },
    {
      title: 'Lookalike SBI / NPCI Credential Harvesting Domains',
      vector: 'Fake Website',
      severity: 'high',
      region: 'Global',
      summary: 'Homograph and typosquatted domains mimicking netbanking portals harvest passwords and PAN details.',
      indicators: ['sbi-kyc-update[.]top', 'xn--sbi-verify'],
      status: 'active',
    },
  ];

  for (const item of samples) {
    await publishThreatAlert({
      reporterId: uid,
      ...item,
    });
  }
}
