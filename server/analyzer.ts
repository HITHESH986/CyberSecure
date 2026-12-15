import { GoogleGenAI, Type } from '@google/genai';
import JSZip from 'jszip';
import dns from 'node:dns/promises';
import net from 'node:net';

let cachedAi: GoogleGenAI | null = null;
let cachedTtsAi: GoogleGenAI | null = null;

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }
  if (!cachedAi) {
    cachedAi = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedAi;
}

function getTtsClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }
  if (!cachedTtsAi) {
    cachedTtsAi = new GoogleGenAI({
      apiKey,
      apiVersion: 'v1beta',
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedTtsAi;
}

export class UpstreamApiError extends Error {
  statusCode: number;
  constructor(message: string, statusCode = 502) {
    super(message);
    this.statusCode = statusCode;
  }
}

function parseGeminiError(err: unknown): { statusCode: number; message: string; transient: boolean } {
  const raw = err instanceof Error ? err.message : String(err);
  let statusCode = 500;
  let message = raw;

  const statusObj = err as { status?: number; code?: number };
  if (typeof statusObj?.status === 'number') statusCode = statusObj.status;
  else if (typeof statusObj?.code === 'number') statusCode = statusObj.code;

  try {
    const jsonMatch = raw.match(/\{[\s\S]*"error"[\s\S]*\}/);
    const parsed = JSON.parse(jsonMatch ? jsonMatch[0] : raw);
    if (parsed?.error) {
      if (typeof parsed.error.code === 'number') statusCode = parsed.error.code;
      if (typeof parsed.error.message === 'string') message = parsed.error.message;
    }
  } catch {
    // raw message
  }

  const lower = message.toLowerCase();
  if (statusCode === 503 || lower.includes('unavailable') || lower.includes('high demand')) {
    return {
      statusCode: 503,
      message: 'The AI analysis service is temporarily experiencing high demand. Please try again in a few moments.',
      transient: true,
    };
  }
  if (statusCode === 429 || lower.includes('resource_exhausted') || lower.includes('quota')) {
    return {
      statusCode: 429,
      message: 'AI request rate limit reached temporarily. Please wait a moment and retry.',
      transient: true,
    };
  }
  if (statusCode === 401 || statusCode === 403 || lower.includes('api_key_invalid') || lower.includes('permission_denied')) {
    return {
      statusCode: 403,
      message: 'Gemini API key is invalid or unauthorized. Please verify your key in Settings > Secrets.',
      transient: false,
    };
  }
  return { statusCode, message, transient: statusCode >= 500 };
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function generateContentWithResilience(
  ai: GoogleGenAI,
  models: string[],
  requestBuilder: (model: string) => Parameters<typeof ai.models.generateContent>[0],
) {
  let lastParsed: { statusCode: number; message: string; transient: boolean } = {
    statusCode: 503,
    message: 'The AI analysis service is temporarily unavailable.',
    transient: true,
  };

  for (const model of models) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        return await ai.models.generateContent(requestBuilder(model));
      } catch (err) {
        lastParsed = parseGeminiError(err);
        if (!lastParsed.transient) {
          throw new UpstreamApiError(lastParsed.message, lastParsed.statusCode);
        }
        const backoffMs = 600 * Math.pow(2, attempt) + Math.floor(Math.random() * 250);
        await delay(backoffMs);
      }
    }
  }

  throw new UpstreamApiError(lastParsed.message, lastParsed.statusCode);
}

const LANGUAGE_LABELS: Record<string, string> = {
  en: 'English',
  kn: 'Kannada (ಕನ್ನಡ)',
  hi: 'Hindi (हिन्दी)',
  ta: 'Tamil (தமிழ்)',
  te: 'Telugu (తెలుగు)',
  mr: 'Marathi (मराठी)',
};

const SHORTENER_DOMAINS = new Set([
  'bit.ly', 'tinyurl.com', 't.co', 'goo.gl', 'is.gd', 'rb.gy',
  'cutt.ly', 'shorturl.at', 'rebrand.ly', 'ow.ly', 'buff.ly', 'tiny.cc',
  'bl.ink', 's.id', 'short.io', 'clck.ru',
]);

const PROTECTED_BRANDS = [
  { brand: 'State Bank of India (SBI)', domains: ['sbi.co.in', 'onlinesbi.sbi'] },
  { brand: 'HDFC Bank', domains: ['hdfcbank.com'] },
  { brand: 'ICICI Bank', domains: ['icicibank.com'] },
  { brand: 'Axis Bank', domains: ['axisbank.com'] },
  { brand: 'NPCI / UPI', domains: ['npci.org.in', 'bhimupi.org.in'] },
  { brand: 'UIDAI Aadhaar', domains: ['uidai.gov.in'] },
  { brand: 'Income Tax India', domains: ['incometax.gov.in'] },
  { brand: 'National Cyber Crime Portal', domains: ['cybercrime.gov.in'] },
  { brand: 'Paytm', domains: ['paytm.com'] },
  { brand: 'PhonePe', domains: ['phonepe.com'] },
  { brand: 'Google', domains: ['google.com', 'accounts.google.com'] },
  { brand: 'Microsoft', domains: ['microsoft.com', 'login.microsoftonline.com'] },
  { brand: 'Amazon India', domains: ['amazon.in', 'amazon.com'] },
  { brand: 'FedEx', domains: ['fedex.com'] },
  { brand: 'DHL', domains: ['dhl.com'] },
  { brand: 'India Post', domains: ['indiapost.gov.in'] },
];

const SUSPICIOUS_TLDS = new Set([
  'xyz', 'top', 'click', 'tk', 'ml', 'ga', 'cf', 'gq', 'zip', 'mov',
  'work', 'support', 'buzz', 'icu', 'live', 'online', 'site', 'club',
]);

function extractUrls(text: string): string[] {
  const matches = text.match(/https?:\/\/[^\s"'<>]+|upi:\/\/[^\s"'<>]+/gi);
  return matches ? Array.from(new Set(matches)).slice(0, 12) : [];
}

function levenshtein(a: string, b: string): number {
  const dp: number[][] = Array.from({ length: a.length + 1 }, () =>
    Array.from({ length: b.length + 1 }, () => 0),
  );
  for (let i = 0; i <= a.length; i++) dp[i][0] = i;
  for (let j = 0; j <= b.length; j++) dp[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + cost,
      );
    }
  }
  return dp[a.length][b.length];
}

function isPrivateOrBlockedIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const parts = ip.split('.').map(Number);
    if (parts.length !== 4 || parts.some(Number.isNaN)) return true;
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
    return false;
  }
  if (net.isIPv6(ip)) {
    const norm = ip.toLowerCase();
    if (norm === '::1' || norm === '::') return true;
    if (norm.startsWith('fc') || norm.startsWith('fd') || norm.startsWith('fe80')) return true;
    if (norm.startsWith('::ffff:')) {
      return isPrivateOrBlockedIp(norm.replace('::ffff:', ''));
    }
    return false;
  }
  return true;
}

async function assertSafeOutboundUrl(rawUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('Invalid URL format.');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Only http:// and https:// URLs can be inspected.');
  }
  const hostname = parsed.hostname.toLowerCase();
  if (
    !hostname ||
    hostname === 'localhost' ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal') ||
    hostname.endsWith('.localhost')
  ) {
    throw new Error('Private, loopback, and internal hostnames are blocked.');
  }
  if (net.isIP(hostname)) {
    if (isPrivateOrBlockedIp(hostname)) {
      throw new Error('Private or reserved IP addresses are blocked.');
    }
    return parsed;
  }
  try {
    const records = await dns.lookup(hostname, { all: true });
    for (const rec of records) {
      if (isPrivateOrBlockedIp(rec.address)) {
        throw new Error('Domain resolves to a private or reserved network address.');
      }
    }
  } catch (err) {
    if (err instanceof Error && err.message.includes('blocked')) throw err;
    if (err instanceof Error && err.message.includes('private')) throw err;
    // Domain may not resolve (e.g. newly blocked or nonexistent lookalike); allow static inspection without fetching.
  }
  return parsed;
}

async function safeTraceRedirects(rawUrl: string): Promise<{
  finalUrl: string;
  hops: string[];
  reachable: boolean;
  statusCode: number | null;
  note: string;
}> {
  const hops: string[] = [rawUrl];
  let current = rawUrl;
  let reachable = false;
  let statusCode: number | null = null;
  let note = 'Static inspection complete.';

  try {
    for (let i = 0; i < 4; i++) {
      const safeUrl = await assertSafeOutboundUrl(current);
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 3500);
      try {
        const res = await fetch(safeUrl.toString(), {
          method: 'HEAD',
          redirect: 'manual',
          signal: controller.signal,
          headers: { 'User-Agent': 'CyberSecure-Security-Inspector/1.0' },
        });
        clearTimeout(timer);
        reachable = true;
        statusCode = res.status;
        if (res.status >= 300 && res.status < 400) {
          const location = res.headers.get('location');
          if (!location) break;
          const nextUrl = new URL(location, safeUrl).toString();
          await assertSafeOutboundUrl(nextUrl);
          hops.push(nextUrl);
          current = nextUrl;
          continue;
        }
        break;
      } catch (err) {
        clearTimeout(timer);
        note = err instanceof Error ? err.message : 'Live probe timed out or refused connection.';
        break;
      }
    }
  } catch (err) {
    note = err instanceof Error ? err.message : 'Outbound check skipped.';
  }

  return {
    finalUrl: current,
    hops,
    reachable,
    statusCode,
    note,
  };
}

export interface ThreatAnalysisResult {
  riskScore: number;
  severity: 'low' | 'medium' | 'high' | 'critical';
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

export async function analyzeThreatContent(params: {
  content: string;
  mode: 'text_link' | 'email' | 'qr_code' | 'regional';
  targetLanguage: string;
  familyMode?: boolean;
}): Promise<ThreatAnalysisResult> {
  const ai = getAiClient();
  const langName = LANGUAGE_LABELS[params.targetLanguage] || 'English';
  const extractedUrls = extractUrls(params.content);

  const familyLangNote =
    params.familyMode || params.targetLanguage !== 'en'
      ? `Write summary, findings, recommendations, regionalExplanation, and familyAlertMessage in clear, natural ${langName} (keep category concise).`
      : `Write clear, plain English.`;

  const systemInstruction = `You are a senior cybersecurity threat analyst specializing in phishing emails, QR code quishing, malicious links, UPI fraud, and Indian/global "Digital Arrest" impersonation scams (fake CBI, ED, Narcotics, TRAI, Customs, RBI, FedEx courier scams, Skype/WhatsApp video arrest extortion).
Analyze the provided ${params.mode} input carefully, including mixed-language scripts (English, Kannada, Kanglish, Hindi, Hinglish, Tamil, Telugu, Marathi).
${familyLangNote}
Return strictly calibrated JSON matching the schema.
- riskScore: integer 0-100 (0-24 low, 25-49 medium, 50-74 high, 75-100 critical).
- findings: concise specific red flags found (e.g. urgency coercion, spoofed sender, shortener, impersonation, UPI collect trap).
- recommendations: step-by-step actionable safety steps in ${langName} (what to do next, e.g. do not click, block sender, call 1930, check cybercrime.gov.in).
- regionalExplanation: explain the threat in plain, non-technical ${langName} suitable for a parent, elderly citizen, or non-technical user.
- familyAlertMessage: a short, ready-to-share WhatsApp safety warning for family members in ${langName}.
- containmentPlaybook: 3 immediate incident response steps if an employee or family member interacted with it.`;

  const response = await generateContentWithResilience(
    ai,
    ['gemini-4-hydrogen', 'gemini-3.5-flash-lite'],
    (model) => ({
      model,
      contents: `Analysis Mode: ${params.mode}\nPreferred Explanation Language: ${langName}\nFamily-Friendly Simple Tone: ${Boolean(params.familyMode)}\nExtracted URLs/URIs: ${extractedUrls.join(', ') || 'None'}\n\nSuspected Content:\n${params.content.slice(0, 6000)}`,
      config: {
        systemInstruction,
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            riskScore: { type: Type.INTEGER },
            severity: { type: Type.STRING },
            category: { type: Type.STRING },
            detectedLanguage: { type: Type.STRING },
            summary: { type: Type.STRING },
            findings: { type: Type.ARRAY, items: { type: Type.STRING } },
            recommendations: { type: Type.ARRAY, items: { type: Type.STRING } },
            regionalExplanation: { type: Type.STRING },
            familyAlertMessage: { type: Type.STRING },
            containmentPlaybook: { type: Type.ARRAY, items: { type: Type.STRING } },
          },
          required: [
            'riskScore',
            'severity',
            'category',
            'detectedLanguage',
            'summary',
            'findings',
            'recommendations',
            'regionalExplanation',
            'familyAlertMessage',
            'containmentPlaybook',
          ],
        },
      },
    }),
  );

  const parsed = JSON.parse((response.text ?? '{}').trim());
  const score = Math.max(0, Math.min(100, Number(parsed.riskScore) || 0));
  const sevRaw = String(parsed.severity || '').toLowerCase();
  const severity: ThreatAnalysisResult['severity'] =
    sevRaw === 'critical' || sevRaw === 'high' || sevRaw === 'medium' || sevRaw === 'low'
      ? sevRaw
      : score >= 75
        ? 'critical'
        : score >= 50
          ? 'high'
          : score >= 25
            ? 'medium'
            : 'low';

  return {
    riskScore: score,
    severity,
    category: String(parsed.category || 'Suspicious Activity').slice(0, 80),
    detectedLanguage: String(parsed.detectedLanguage || 'Mixed / Unknown').slice(0, 40),
    summary: String(parsed.summary || '').slice(0, 400),
    findings: Array.isArray(parsed.findings) ? parsed.findings.slice(0, 12).map(String) : [],
    recommendations: Array.isArray(parsed.recommendations) ? parsed.recommendations.slice(0, 8).map(String) : [],
    regionalExplanation: String(parsed.regionalExplanation || ''),
    familyAlertMessage: String(parsed.familyAlertMessage || ''),
    extractedUrls,
    containmentPlaybook: Array.isArray(parsed.containmentPlaybook)
      ? parsed.containmentPlaybook.slice(0, 6).map(String)
      : [],
  };
}

export interface WebsiteInspectionResult {
  inputUrl: string;
  normalizedDomain: string;
  riskScore: number;
  severity: 'low' | 'medium' | 'high' | 'critical';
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

export async function inspectWebsiteUrl(rawInput: string): Promise<WebsiteInspectionResult> {
  const ai = getAiClient();
  const normalizedInput = /^https?:\/\//i.test(rawInput.trim())
    ? rawInput.trim()
    : `https://${rawInput.trim()}`;

  const parsed = new URL(normalizedInput);
  const domain = parsed.hostname.toLowerCase();
  const isShortener = SHORTENER_DOMAINS.has(domain);
  const hasPunycode = domain.includes('xn--');
  const hasUnusualCharacters = /[^\x20-\x7E]/.test(rawInput) || rawInput.includes('@');
  const tld = domain.split('.').pop() || '';
  const suspiciousTld = SUSPICIOUS_TLDS.has(tld);
  const isIpHost = net.isIP(domain) !== 0;

  let lookalikeTarget: string | null = null;
  let closestDistance = 999;
  for (const item of PROTECTED_BRANDS) {
    for (const legit of item.domains) {
      if (domain === legit || domain.endsWith(`.${legit}`)) {
        closestDistance = 0;
        lookalikeTarget = null;
        break;
      }
      const dist = levenshtein(domain.replace(/^www\./, ''), legit);
      const brandKeyword = legit.split('.')[0];
      if ((dist > 0 && dist <= 3) || (domain.includes(brandKeyword) && !domain.endsWith(legit))) {
        if (dist < closestDistance) {
          closestDistance = dist;
          lookalikeTarget = `${item.brand} (${legit})`;
        }
      }
    }
    if (closestDistance === 0) break;
  }

  const trace = await safeTraceRedirects(parsed.toString());

  const technicalSignals = {
    inputUrl: rawInput,
    normalizedDomain: domain,
    protocol: parsed.protocol,
    isShortener,
    hasPunycode,
    hasUnusualCharacters,
    suspiciousTld,
    isIpHost,
    lookalikeTarget,
    subdomainDepth: domain.split('.').length,
    redirectHops: trace.hops,
    finalUrl: trace.finalUrl,
    reachable: trace.reachable,
    statusCode: trace.statusCode,
    probeNote: trace.note,
  };

  const response = await generateContentWithResilience(
    ai,
    ['gemini-4-hydrogen', 'gemini-3.5-flash-lite'],
    (model) => ({
      model,
      contents: `Analyze these deterministic URL/domain threat intelligence signals for fake website, phishing, typosquatting, or deceptive redirect risk:\n${JSON.stringify(technicalSignals, null, 2)}`,
      config: {
        systemInstruction:
          'You are a domain threat intelligence analyst. Evaluate lookalike spoofing, Punycode/IDN homographs, URL shorteners, deceptive subdomains, and redirect traps. Return JSON matching the schema.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            riskScore: { type: Type.INTEGER },
            severity: { type: Type.STRING },
            reputationVerdict: { type: Type.STRING },
            findings: { type: Type.ARRAY, items: { type: Type.STRING } },
            recommendations: { type: Type.ARRAY, items: { type: Type.STRING } },
          },
          required: ['riskScore', 'severity', 'reputationVerdict', 'findings', 'recommendations'],
        },
      },
    }),
  );

  const aiParsed = JSON.parse((response.text ?? '{}').trim());
  const score = Math.max(0, Math.min(100, Number(aiParsed.riskScore) || 0));
  const sevRaw = String(aiParsed.severity || '').toLowerCase();
  const severity: WebsiteInspectionResult['severity'] =
    sevRaw === 'critical' || sevRaw === 'high' || sevRaw === 'medium' || sevRaw === 'low'
      ? sevRaw
      : score >= 75
        ? 'critical'
        : score >= 50
          ? 'high'
          : score >= 25
            ? 'medium'
            : 'low';

  return {
    inputUrl: rawInput,
    normalizedDomain: domain,
    riskScore: score,
    severity,
    isShortener,
    hasPunycode,
    hasUnusualCharacters,
    lookalikeTarget,
    redirectChain: trace.hops,
    reachable: trace.reachable,
    probeNote: trace.note,
    reputationVerdict: String(aiParsed.reputationVerdict || 'Assessment complete'),
    findings: Array.isArray(aiParsed.findings) ? aiParsed.findings.slice(0, 12).map(String) : [],
    recommendations: Array.isArray(aiParsed.recommendations) ? aiParsed.recommendations.slice(0, 8).map(String) : [],
  };
}

const SENSITIVE_ANDROID_PERMISSIONS: Array<{
  perm: string;
  risk: 'critical' | 'high' | 'medium';
  reason: string;
}> = [
  { perm: 'BIND_ACCESSIBILITY_SERVICE', risk: 'critical', reason: 'Can read screen contents, intercept OTPs, and automate clicks (banking trojan vector).' },
  { perm: 'RECEIVE_SMS', risk: 'critical', reason: 'Intercepts incoming SMS verification codes and bank OTPs silently.' },
  { perm: 'READ_SMS', risk: 'critical', reason: 'Reads stored SMS history including OTPs, banking alerts, and personal messages.' },
  { perm: 'SEND_SMS', risk: 'critical', reason: 'Can send unauthorized SMS messages to spread malware or subscribe to premium services.' },
  { perm: 'SYSTEM_ALERT_WINDOW', risk: 'high', reason: 'Draws invisible or fake login overlays over legitimate banking/UPI apps.' },
  { perm: 'REQUEST_INSTALL_PACKAGES', risk: 'high', reason: 'Allows dropper behavior to silently prompt installation of secondary malicious APKs.' },
  { perm: 'READ_CALL_LOG', risk: 'high', reason: 'Harvests call history used in extortion and digital arrest social engineering.' },
  { perm: 'PROCESS_OUTGOING_CALLS', risk: 'high', reason: 'Can monitor or redirect outbound bank/helpline phone calls.' },
  { perm: 'RECORD_AUDIO', risk: 'high', reason: 'Enables covert microphone recording in the background.' },
  { perm: 'RECEIVE_BOOT_COMPLETED', risk: 'medium', reason: 'Persists automatically every time the phone restarts.' },
  { perm: 'FOREGROUND_SERVICE', risk: 'medium', reason: 'Maintains continuous background execution even when app UI is closed.' },
  { perm: 'QUERY_ALL_PACKAGES', risk: 'medium', reason: 'Enumerates installed banking, UPI, and security apps on the device.' },
  { perm: 'READ_CONTACTS', risk: 'medium', reason: 'Exfiltrates personal contacts for loan-app harassment or worm spreading.' },
  { perm: 'ACCESS_FINE_LOCATION', risk: 'medium', reason: 'Tracks precise device GPS coordinates continuously.' },
  { perm: 'INTERNET', risk: 'medium', reason: 'Transmits harvested device data to remote command-and-control servers.' },
];

function extractReadableStrings(buf: Buffer): string {
  const utf8 = buf.toString('latin1').replace(/[^\x20-\x7E\n]/g, ' ');
  // AndroidManifest.xml binary XML stores many strings in UTF-16LE
  const utf16 = buf.toString('utf16le').replace(/[^\x20-\x7E\n]/g, ' ');
  return `${utf8}\n${utf16}`;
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
  severity: 'low' | 'medium' | 'high' | 'critical';
  summary: string;
  recommendations: string[];
}

export async function analyzeApkBuffer(
  fileName: string,
  buffer: Buffer,
): Promise<ApkScanResult> {
  const ai = getAiClient();
  const zip = await JSZip.loadAsync(buffer);
  const entryNames = Object.keys(zip.files);

  if (!entryNames.includes('AndroidManifest.xml')) {
    throw new Error('Uploaded file does not contain AndroidManifest.xml. Please upload a valid Android APK.');
  }

  const manifestEntry = zip.file('AndroidManifest.xml');
  const manifestBuf = manifestEntry ? await manifestEntry.async('nodebuffer') : Buffer.alloc(0);
  const manifestStrings = extractReadableStrings(manifestBuf);

  let dexStrings = '';
  const dexEntry = zip.file('classes.dex');
  if (dexEntry) {
    const rawDex = await dexEntry.async('nodebuffer');
    // Limit DEX string scan to first 2.5MB for predictable latency
    dexStrings = extractReadableStrings(rawDex.subarray(0, 2_500_000));
  }

  const combinedText = `${manifestStrings}\n${dexStrings}`;
  const flaggedPermissions: Array<{ permission: string; risk: string; reason: string }> = [];

  for (const item of SENSITIVE_ANDROID_PERMISSIONS) {
    if (combinedText.includes(item.perm)) {
      flaggedPermissions.push({
        permission: `android.permission.${item.perm}`,
        risk: item.risk,
        reason: item.reason,
      });
    }
  }

  const pkgMatch = manifestStrings.match(/([a-z][a-z0-9_]*(\.[a-z0-9_]+){2,5})/i);
  const packageNameGuess = pkgMatch ? pkgMatch[1] : 'Unknown (obfuscated manifest)';

  const signedCertFiles = entryNames.filter((n) =>
    /^META-INF\/.*\.(RSA|DSA|EC)$/i.test(n),
  );
  const hasNativeLibs = entryNames.some((n) => n.startsWith('lib/'));

  const urlMatches = Array.from(
    new Set(combinedText.match(/https?:\/\/[a-zA-Z0-9._/-]{6,80}/g) || []),
  ).filter((u) => !u.includes('schemas.android.com') && !u.includes('w3.org'));

  const suspiciousIndicators: string[] = [];
  if (signedCertFiles.length === 0) {
    suspiciousIndicators.push('No cryptographic APK signature certificate found in META-INF/.');
  }
  if (urlMatches.some((u) => u.includes('api.telegram.org'))) {
    suspiciousIndicators.push('Contains Telegram Bot API endpoint (common SMS stealer exfiltration channel).');
  }
  if (/\b\d{1,3}(\.\d{1,3}){3}\b/.test(dexStrings)) {
    suspiciousIndicators.push('Hardcoded IPv4 literal detected inside classes.dex bytecode.');
  }
  if (urlMatches.length > 0) {
    suspiciousIndicators.push(`Embedded endpoints observed: ${urlMatches.slice(0, 4).join(', ')}`);
  }

  const metadataSummary = {
    fileName,
    fileSizeBytes: buffer.length,
    packageNameGuess,
    entryCount: entryNames.length,
    signedCertFiles,
    hasNativeLibs,
    flaggedPermissions,
    suspiciousIndicators,
  };

  const response = await generateContentWithResilience(
    ai,
    ['gemini-4-hydrogen', 'gemini-3.5-flash-lite'],
    (model) => ({
      model,
      contents: `Analyze this extracted Android APK static security inspection report and synthesize a risk score, severity, executive summary, and remediation steps:\n${JSON.stringify(metadataSummary, null, 2)}`,
      config: {
        systemInstruction:
          'You are a mobile malware analyst specializing in Android banking trojans, fake KYC/loan APKs, and accessibility abuse. Return concise JSON matching the schema.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            riskScore: { type: Type.INTEGER },
            severity: { type: Type.STRING },
            summary: { type: Type.STRING },
            recommendations: { type: Type.ARRAY, items: { type: Type.STRING } },
          },
          required: ['riskScore', 'severity', 'summary', 'recommendations'],
        },
      },
    }),
  );

  const aiParsed = JSON.parse((response.text ?? '{}').trim());
  const score = Math.max(0, Math.min(100, Number(aiParsed.riskScore) || 0));
  const sevRaw = String(aiParsed.severity || '').toLowerCase();
  const severity: ApkScanResult['severity'] =
    sevRaw === 'critical' || sevRaw === 'high' || sevRaw === 'medium' || sevRaw === 'low'
      ? sevRaw
      : score >= 75
        ? 'critical'
        : score >= 50
          ? 'high'
          : score >= 25
            ? 'medium'
            : 'low';

  return {
    fileName,
    fileSizeBytes: buffer.length,
    packageNameGuess,
    signedCertFiles,
    entryCount: entryNames.length,
    hasNativeLibs,
    flaggedPermissions,
    suspiciousIndicators,
    riskScore: score,
    severity,
    summary: String(aiParsed.summary || 'Static APK inspection finished.'),
    recommendations: Array.isArray(aiParsed.recommendations)
      ? aiParsed.recommendations.slice(0, 8).map(String)
      : [],
  };
}

export interface VoiceScamAnalysisResult {
  transcript: string;
  riskScore: number;
  severity: 'low' | 'medium' | 'high' | 'critical';
  impersonationDetected: string;
  authenticityWarning: string;
  scamPhrases: string[];
  findings: string[];
  recommendations: string[];
}

export async function analyzeVoiceRecording(params: {
  audioBuffer: Buffer;
  mimeType: string;
  targetLanguage: string;
}): Promise<VoiceScamAnalysisResult> {
  const ai = getAiClient();
  const base64AudioString = params.audioBuffer.toString('base64');

  const transcribeRes = await generateContentWithResilience(
    ai,
    ['gemini-3.5-transcribe', 'gemini-4-hydrogen', 'gemini-3.5-flash-lite'],
    (model) => ({
      model,
      contents: {
        parts: [
          {
            inlineData: {
              mimeType: params.mimeType,
              data: base64AudioString,
            },
          },
          {
            text: 'Transcribe this audio recording verbatim, preserving English, Hindi, Kannada, or mixed-language speech accurately.',
          },
        ],
      },
    }),
  );

  const transcript = (transcribeRes.text ?? '').trim();
  if (!transcript) {
    throw new Error('No intelligible speech could be transcribed from the uploaded recording.');
  }

  const langName = LANGUAGE_LABELS[params.targetLanguage] || 'English';

  const analysisRes = await generateContentWithResilience(
    ai,
    ['gemini-4-hydrogen', 'gemini-3.5-flash-lite'],
    (model) => ({
      model,
      contents: `Preferred Explanation Language: ${langName}\n\nVoice Call Transcript:\n${transcript}`,
      config: {
        systemInstruction: `You are an AI Voice Scam & Deepfake Awareness analyst. Inspect the call transcript for Digital Arrest scams, police/CBI/customs/RBI impersonation, relative-in-distress voice cloning scams, and urgent payment/OTP/UPI demands.
Always populate authenticityWarning clearly stating why voice authenticity cannot be cryptographically established from an unverified audio recording and advising out-of-band callback verification.
Provide findings and recommendations clearly (tailored to ${langName} where helpful).`,
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            riskScore: { type: Type.INTEGER },
            severity: { type: Type.STRING },
            impersonationDetected: { type: Type.STRING },
            authenticityWarning: { type: Type.STRING },
            scamPhrases: { type: Type.ARRAY, items: { type: Type.STRING } },
            findings: { type: Type.ARRAY, items: { type: Type.STRING } },
            recommendations: { type: Type.ARRAY, items: { type: Type.STRING } },
          },
          required: [
            'riskScore',
            'severity',
            'impersonationDetected',
            'authenticityWarning',
            'scamPhrases',
            'findings',
            'recommendations',
          ],
        },
      },
    }),
  );

  const parsed = JSON.parse((analysisRes.text ?? '{}').trim());
  const score = Math.max(0, Math.min(100, Number(parsed.riskScore) || 0));
  const sevRaw = String(parsed.severity || '').toLowerCase();
  const severity: VoiceScamAnalysisResult['severity'] =
    sevRaw === 'critical' || sevRaw === 'high' || sevRaw === 'medium' || sevRaw === 'low'
      ? sevRaw
      : score >= 75
        ? 'critical'
        : score >= 50
          ? 'high'
          : score >= 25
            ? 'medium'
            : 'low';

  return {
    transcript,
    riskScore: score,
    severity,
    impersonationDetected: String(parsed.impersonationDetected || 'Unverified caller identity'),
    authenticityWarning: String(
      parsed.authenticityWarning ||
        'Voice authenticity cannot be verified from this recording. AI voice cloning can mimic relatives or officials—always verify via an independent official number.',
    ),
    scamPhrases: Array.isArray(parsed.scamPhrases) ? parsed.scamPhrases.slice(0, 10).map(String) : [],
    findings: Array.isArray(parsed.findings) ? parsed.findings.slice(0, 10).map(String) : [],
    recommendations: Array.isArray(parsed.recommendations) ? parsed.recommendations.slice(0, 8).map(String) : [],
  };
}

export async function synthesizeSpeech(params: {
  text: string;
  language: string;
  slowPace?: boolean;
}): Promise<{ audioBase64: string; mimeType: string; spokenText: string }> {
  const cleanText = params.text.trim().slice(0, 2000);
  const langName = LANGUAGE_LABELS[params.language] || 'English';
  let textToSpeak = cleanText;

  // If prescribed language is non-English and input is pure ASCII/English, translate concisely first
  const hasNonAscii = /[^\u0000-\u007F]/.test(cleanText);
  if (params.language !== 'en' && !hasNonAscii) {
    const ai = getAiClient();
    const translationResp = await generateContentWithResilience(
      ai,
      ['gemini-4-hydrogen', 'gemini-3.5-flash-lite'],
      (model) => ({
        model,
        contents: `Translate this cybersecurity warning cleanly and naturally into ${langName} for an elderly listener. Output ONLY the translated text without quotes or commentary:\n\n${cleanText}`,
      }),
    );
    const translated = (translationResp.text ?? '').trim();
    if (translated) {
      textToSpeak = translated;
    }
  }

  const ttsAi = getTtsClient();
  const speechStyle = params.slowPace
    ? `Clear, loud, calm, slightly slow public-safety voice speaking ${langName} for elderly and non-reading listeners`
    : `Clear, loud, natural public-safety voice speaking ${langName}`;

  let lastParsed: { statusCode: number; message: string; transient: boolean } = {
    statusCode: 503,
    message: 'Voice synthesis service is temporarily unavailable.',
    transient: true,
  };

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const response = await ttsAi.models.generateContent({
        model: 'gemini-3.8-flash-lite-tts',
        contents: [
          {
            role: 'user',
            parts: [
              {
                text: textToSpeak,
                speechMetadata: {
                  style: speechStyle,
                },
              },
            ],
          },
        ],
        config: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: 'Kore' },
            },
          },
        },
      });

      const inlineData = response.candidates?.[0]?.content?.parts?.[0]?.inlineData;
      if (!inlineData?.data) {
        throw new Error('Voice synthesis returned empty audio data.');
      }
      return {
        audioBase64: inlineData.data,
        mimeType: inlineData.mimeType || 'audio/wav',
        spokenText: textToSpeak,
      };
    } catch (err) {
      lastParsed = parseGeminiError(err);
      if (!lastParsed.transient) {
        throw new UpstreamApiError(lastParsed.message, lastParsed.statusCode);
      }
      await delay(600 * Math.pow(2, attempt));
    }
  }

  throw new UpstreamApiError(lastParsed.message, lastParsed.statusCode);
}
