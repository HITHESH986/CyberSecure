export type UserRole = 'admin' | 'analyst' | 'responder' | 'member';
export type LanguageCode = 'en' | 'kn' | 'hi' | 'ta' | 'te' | 'mr';
export type SeverityLevel = 'low' | 'medium' | 'high' | 'critical';
export type ScanType =
  | 'text_link'
  | 'email'
  | 'qr_code'
  | 'apk'
  | 'website'
  | 'voice'
  | 'regional';

export interface UserProfile {
  uid: string;
  displayName: string;
  role: UserRole;
  biometricEnabled: boolean;
  biometricCredentialId: string;
  points: number;
  badges: string[];
  completedModules: string[];
  streakDays: number;
  preferredLanguage: LanguageCode;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface UserPrivateInfo {
  uid: string;
  email: string;
  gdprConsent: boolean;
  hipaaAck: boolean;
  familyChecklist: string[];
  updatedAt?: unknown;
}

export interface ThreatScanRecord {
  id: string;
  ownerId: string;
  scanType: ScanType;
  targetSummary: string;
  riskScore: number;
  severity: SeverityLevel;
  category: string;
  language: string;
  findings: string[];
  recommendations: string[];
  containmentStatus: 'open' | 'quarantined' | 'resolved';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ThreatAlertRecord {
  id: string;
  reporterId: string;
  title: string;
  vector:
    | 'Digital Arrest'
    | 'Phishing Email'
    | 'QR Quishing'
    | 'Malicious APK'
    | 'Fake Website'
    | 'AI Voice Scam'
    | 'Regional Scam';
  severity: 'medium' | 'high' | 'critical';
  region: string;
  summary: string;
  indicators: string[];
  status: 'active' | 'contained' | 'archived';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface IncidentReportRecord {
  id: string;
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
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ComplianceLogRecord {
  id: string;
  actorId: string;
  action: string;
  regulation: 'GDPR' | 'HIPAA' | 'GDPR+HIPAA';
  resourceRef: string;
  outcome: string;
  createdAt?: unknown;
}

export interface ThreatAnalysisResult {
  riskScore: number;
  severity: SeverityLevel;
  category: string;
  detectedLanguage: string;
  summary: string;
  findings: string[];
  recommendations: string[];
  regionalExplanation: string;
  familyAlertMessage: string;
  extractedUrls: string[];
  containmentPlaybook: string[];
}

export interface WebsiteInspectionResult {
  inputUrl: string;
  normalizedDomain: string;
  riskScore: number;
  severity: SeverityLevel;
  isShortener: boolean;
  hasPunycode: boolean;
  hasUnusualCharacters: boolean;
  lookalikeTarget: string | null;
  redirectChain: string[];
  reachable: boolean;
  probeNote: string;
  reputationVerdict: string;
  findings: string[];
  recommendations: string[];
}

export interface ApkScanResult {
  fileName: string;
  fileSizeBytes: number;
  packageNameGuess: string;
  signedCertFiles: string[];
  entryCount: number;
  hasNativeLibs: boolean;
  flaggedPermissions: Array<{ permission: string; risk: string; reason: string }>;
  suspiciousIndicators: string[];
  riskScore: number;
  severity: SeverityLevel;
  summary: string;
  recommendations: string[];
}

export interface VoiceScamAnalysisResult {
  transcript: string;
  riskScore: number;
  severity: SeverityLevel;
  impersonationDetected: string;
  authenticityWarning: string;
  scamPhrases: string[];
  findings: string[];
  recommendations: string[];
}

export const LANGUAGE_OPTIONS: Array<{ code: LanguageCode; label: string; nativeLabel: string }> = [
  { code: 'en', label: 'English', nativeLabel: 'English' },
  { code: 'kn', label: 'Kannada', nativeLabel: 'ಕನ್ನಡ' },
  { code: 'hi', label: 'Hindi', nativeLabel: 'हिन्दी' },
  { code: 'ta', label: 'Tamil', nativeLabel: 'தமிழ்' },
  { code: 'te', label: 'Telugu', nativeLabel: 'తెలుగు' },
  { code: 'mr', label: 'Marathi', nativeLabel: 'मराठी' },
];
