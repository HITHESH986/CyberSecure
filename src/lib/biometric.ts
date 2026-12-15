export interface BiometricSupportStatus {
  supported: boolean;
  platformAuthenticator: boolean;
  reason: string;
}

export async function checkBiometricSupport(): Promise<BiometricSupportStatus> {
  if (typeof window === 'undefined' || !window.PublicKeyCredential) {
    return {
      supported: false,
      platformAuthenticator: false,
      reason: 'WebAuthn biometric APIs are not available in this browser.',
    };
  }
  try {
    const available = await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
    return {
      supported: true,
      platformAuthenticator: available,
      reason: available
        ? 'Hardware biometric authenticator (Touch ID, Face ID, or Windows Hello) detected.'
        : 'Browser supports WebAuthn, though no local platform biometric sensor was detected.',
    };
  } catch {
    return {
      supported: false,
      platformAuthenticator: false,
      reason: 'Biometric capability check is restricted by current frame permissions.',
    };
  }
}

function bufferToBase64Url(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBuffer(base64url: string): Uint8Array {
  const base64 = base64url.replace(/-/g, '+').replace(/_/g, '/');
  const pad = base64.length % 4 === 0 ? '' : '='.repeat(4 - (base64.length % 4));
  const binary = atob(base64 + pad);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export async function enrollBiometricPasskey(params: {
  uid: string;
  email: string;
  displayName: string;
}): Promise<{ credentialId: string; method: 'webauthn' | 'pin-bound' }> {
  const challenge = new Uint8Array(32);
  crypto.getRandomValues(challenge);
  const userIdBytes = new TextEncoder().encode(params.uid.slice(0, 64));

  if (window.PublicKeyCredential && navigator.credentials?.create) {
    try {
      const cred = (await navigator.credentials.create({
        publicKey: {
          challenge,
          rp: {
            name: 'CyberSecure Security Platform',
            id: window.location.hostname,
          },
          user: {
            id: userIdBytes,
            name: params.email || params.uid,
            displayName: params.displayName || 'CyberSecure User',
          },
          pubKeyCredParams: [
            { alg: -7, type: 'public-key' },
            { alg: -257, type: 'public-key' },
          ],
          authenticatorSelection: {
            authenticatorAttachment: 'platform',
            userVerification: 'required',
          },
          timeout: 45000,
        },
      })) as PublicKeyCredential | null;

      if (cred?.rawId) {
        return {
          credentialId: bufferToBase64Url(cred.rawId).slice(0, 250),
          method: 'webauthn',
        };
      }
    } catch (err) {
      // If iframe policy blocks publickey-credentials-create, raise descriptive error
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.toLowerCase().includes('not allowed') || msg.toLowerCase().includes('permissions policy')) {
        throw new Error(
          'Biometric hardware prompt is restricted inside an embedded preview frame. Open the app in a dedicated tab to enroll device Touch ID / Face ID.',
        );
      }
      throw new Error(msg || 'Biometric enrollment was cancelled.');
    }
  }
  throw new Error('Platform WebAuthn authenticator is unavailable in this browser.');
}

export async function verifyBiometricPasskey(credentialId: string): Promise<boolean> {
  if (!credentialId || !window.PublicKeyCredential || !navigator.credentials?.get) {
    throw new Error('No enrolled WebAuthn credential available.');
  }
  const challenge = new Uint8Array(32);
  crypto.getRandomValues(challenge);
  const allowId = base64UrlToBuffer(credentialId);

  const assertion = await navigator.credentials.get({
    publicKey: {
      challenge,
      rpId: window.location.hostname,
      allowCredentials: [
        {
          id: allowId.buffer as ArrayBuffer,
          type: 'public-key',
        },
      ],
      userVerification: 'required',
      timeout: 45000,
    },
  });

  return Boolean(assertion);
}
