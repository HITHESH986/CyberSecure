import React, { useState } from 'react';
import { Download, Smartphone, Usb, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  return (
    <>
      {isInstallable ? (
        <button
          type="button"
          onClick={install}
          className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/40 px-3 py-2 text-xs font-semibold text-cyan-200 transition-colors"
        >
          <Download className="w-3.5 h-3.5 shrink-0" />
          Install Mobile App
        </button>
      ) : isIOS ? (
        <button
          type="button"
          onClick={() => setShowGuide(true)}
          className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 px-3 py-2 text-xs font-medium text-slate-200 transition-colors"
        >
          <Smartphone className="w-3.5 h-3.5 shrink-0 text-cyan-400" />
          Install on iOS
        </button>
      ) : (
        <button
          type="button"
          onClick={() => setShowGuide(true)}
          className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 px-3 py-2 text-xs font-medium text-slate-200 transition-colors"
        >
          <Usb className="w-3.5 h-3.5 shrink-0 text-cyan-400" />
          Mobile &amp; USB Install
        </button>
      )}

      {showGuide && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-xl bg-[#0D1320] border border-slate-800 p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-base font-semibold text-slate-100">
                {isIOS ? 'Install CyberSecure on iPhone / iPad' : 'Install CyberSecure on Mobile (USB or Web)'}
              </h3>
              <button
                type="button"
                aria-label="Close install guide"
                onClick={() => setShowGuide(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isIOS ? (
              <div className="space-y-2 text-xs text-slate-300 leading-relaxed">
                <p>1. Open this page in Safari on your iPhone or iPad.</p>
                <p>2. Tap the <strong className="text-slate-100">Share</strong> button in the Safari toolbar.</p>
                <p>3. Scroll down and tap <strong className="text-slate-100">Add to Home Screen</strong>.</p>
              </div>
            ) : (
              <div className="space-y-3 text-xs text-slate-300 leading-relaxed">
                <div className="p-3 rounded-lg bg-[#080C16] border border-slate-800 space-y-1.5">
                  <p className="font-semibold text-cyan-300">Option 1: Install Directly on Phone (No Cable)</p>
                  <p>
                    Open this app&apos;s URL in Chrome on Android (or Safari on iOS) and tap{' '}
                    <strong className="text-slate-100">Install App</strong> or{' '}
                    <strong className="text-slate-100">Add to Home Screen</strong>.
                  </p>
                </div>

                <div className="p-3 rounded-lg bg-[#080C16] border border-slate-800 space-y-1.5">
                  <p className="font-semibold text-cyan-300">Option 2: Install via USB Cable (Android ADB)</p>
                  <p>1. Download/export the project to your computer and run <code className="text-cyan-200">npm install &amp;&amp; npm run dev</code>.</p>
                  <p>2. Connect your Android phone via USB with <strong className="text-slate-100">USB Debugging</strong> enabled.</p>
                  <p>
                    3. Run <code className="text-cyan-200">adb reverse tcp:3000 tcp:3000</code>, open{' '}
                    <code className="text-cyan-200">http://localhost:3000</code> in Android Chrome, and install to your home screen.
                  </p>
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="w-full rounded-lg bg-slate-800 hover:bg-slate-700 py-2 text-xs font-medium text-slate-100 transition-colors"
            >
              Close
            </button>
          </div>
        </div>
      )}
    </>
  );
};
