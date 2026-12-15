import React, { useState } from 'react';
import {
  Award,
  CheckCircle2,
  Gamepad2,
  Play,
  ShieldCheck,
  Trophy,
  XCircle,
} from 'lucide-react';
import { updateUserProfileFields } from '../lib/firestoreService';
import { UserProfile } from '../types';

interface TrainingArenaViewProps {
  userProfile: UserProfile | null;
  leaderboard: UserProfile[];
  onProfileUpdated: (next: Partial<UserProfile>) => void;
  onNotify: (msg: string, tone?: 'info' | 'danger' | 'success') => void;
}

interface SimulationScenario {
  id: string;
  title: string;
  vector: string;
  image?: string;
  brief: string;
  prompt: string;
  options: Array<{
    label: string;
    correct: boolean;
    feedback: string;
  }>;
  points: number;
  badge: string;
}

const TRAINING_MODULES: SimulationScenario[] = [
  {
    id: 'sim_digital_arrest',
    title: '01. Digital Arrest Video-Call Extortion',
    vector: 'Impersonation & Psychological Coercion',
    image: '/src/assets/images/module_digital_arrest_1796907296467.jpg',
    brief: 'A caller wearing a police uniform on Skype claims your Aadhaar was used in a drug parcel and forbids you from hanging up.',
    prompt: 'The caller demands Rs. 50,000 transferred to a "Supreme Court Escrow UPI" within 15 minutes to clear your name. What is the safest action?',
    options: [
      {
        label: 'Stay on video call and pay to avoid immediate police arrival',
        correct: false,
        feedback: 'No Indian law enforcement agency conducts "Digital Arrest" on video calls or collects escrow bail via UPI. Staying on the call lets scammers escalate panic.',
      },
      {
        label: 'Disconnect immediately, block the caller, and verify via Helpline 1930',
        correct: true,
        feedback: 'Correct! Hanging up breaks their psychological hold. Official notices are served in person or via registered legal channels—never Skype extortion.',
      },
      {
        label: 'Share your Aadhaar and bank balance screenshot to prove innocence',
        correct: false,
        feedback: 'Sharing ID documents and bank balances gives scammers leverage for identity theft and higher extortion demands.',
      },
    ],
    points: 150,
    badge: 'Digital Arrest Breaker',
  },
  {
    id: 'sim_qr_phishing',
    title: '02. QR Code Quishing & UPI Collect Trap',
    vector: 'Payment Redirection & Shortened URLs',
    image: '/src/assets/images/module_qr_phishing_1796907294746.jpg',
    brief: 'You receive a QR code on WhatsApp from a marketplace buyer claiming you must scan it and enter your UPI PIN to receive Rs. 12,000.',
    prompt: 'When you preview the QR string, it starts with upi://pay?pa=claim@okaxis&am=12000. What does scanning and entering your PIN do?',
    options: [
      {
        label: 'Credits Rs. 12,000 instantly into your bank account',
        correct: false,
        feedback: 'Receiving money via UPI NEVER requires scanning a QR code or entering your UPI PIN.',
      },
      {
        label: 'Authorizes an outbound payment of Rs. 12,000 from your account to the scammer',
        correct: true,
        feedback: 'Correct! Entering a UPI PIN always authorizes funds leaving your account. Refuse the QR and report the buyer.',
      },
    ],
    points: 120,
    badge: 'Quishing Spotter',
  },
  {
    id: 'sim_apk_malware',
    title: '03. Malicious APK Permission Audit',
    vector: 'Android Banking Trojan & SMS Hijack',
    brief: 'A message claiming to be a traffic e-Challan attaches "RTO_Challan_v2.apk" and asks you to enable Accessibility Services after installing.',
    prompt: 'Why is granting BIND_ACCESSIBILITY_SERVICE and RECEIVE_SMS to a sideloaded APK dangerous?',
    options: [
      {
        label: 'It lets the app read your banking OTPs and automate hidden transfers on screen',
        correct: true,
        feedback: 'Correct! Accessibility + SMS permissions allow banking trojans to steal OTPs and control banking apps silently.',
      },
      {
        label: 'It only improves screen brightness for reading PDF challans',
        correct: false,
        feedback: 'Traffic challans are checked on official parivahan.gov.in websites and never require Accessibility or SMS permissions.',
      },
    ],
    points: 130,
    badge: 'Malware Gatekeeper',
  },
];

const DAILY_QUIZ = [
  {
    id: 'q1',
    question: 'Which domain is an example of a Punycode / IDN homograph lookalike attack?',
    choices: ['cybercrime.gov.in', 'xn--sbi-verfy-k9a.top', 'onlinesbi.sbi'],
    answerIndex: 1,
    explanation: 'Domains beginning with xn-- encode non-ASCII lookalike characters (homographs) to mimic trusted brands.',
  },
  {
    id: 'q2',
    question: 'A friend’s voice calls asking for urgent UPI money because of an accident, but sounds slightly robotic. What should you do?',
    choices: [
      'Send half the money immediately',
      'Hang up and call your friend back on their saved phone number or ask your Family Safe Word',
      'Reply to the unknown number with your ATM PIN',
    ],
    answerIndex: 1,
    explanation: 'AI voice cloning can mimic familiar voices from short social media clips. Always verify via an independent callback.',
  },
  {
    id: 'q3',
    question: 'Under GDPR Art. 33, within how many hours should organizations document and notify regulators of a qualifying personal data breach?',
    choices: ['72 hours', '30 days', '7 days'],
    answerIndex: 0,
    explanation: 'GDPR requires breach assessment and supervisory notification within 72 hours of becoming aware.',
  },
  {
    id: 'q4',
    question: 'You spot a shortened bit.ly link inside a "Bank KYC Suspended" SMS. What is the safest way to check your account?',
    choices: [
      'Click the bit.ly link in incognito mode',
      'Open your official bank app directly or type the official domain manually',
      'Forward the link to family to test',
    ],
    answerIndex: 1,
    explanation: 'URL shorteners mask malicious destinations. Always navigate via your bank’s official app or known bookmark.',
  },
];

export const TrainingArenaView: React.FC<TrainingArenaViewProps> = ({
  userProfile,
  leaderboard,
  onProfileUpdated,
  onNotify,
}) => {
  const [activeSim, setActiveSim] = useState<SimulationScenario>(TRAINING_MODULES[0]);
  const [selectedOptionIdx, setSelectedOptionIdx] = useState<number | null>(null);
  const [quizAnswers, setQuizAnswers] = useState<Record<string, number>>({});
  const [quizSubmitted, setQuizSubmitted] = useState(false);

  const awardProgress = async (addedPoints: number, moduleId?: string, badgeName?: string) => {
    if (!userProfile) {
      onNotify(`Simulation completed! Sign in to save +${addedPoints} points and badges.`, 'info');
      return;
    }
    const alreadyDone = moduleId ? userProfile.completedModules.includes(moduleId) : false;
    const nextPoints = userProfile.points + (alreadyDone ? 25 : addedPoints);
    const nextBadges =
      badgeName && !userProfile.badges.includes(badgeName)
        ? [...userProfile.badges, badgeName]
        : userProfile.badges;
    const nextModules =
      moduleId && !alreadyDone
        ? [...userProfile.completedModules, moduleId]
        : userProfile.completedModules;

    try {
      await updateUserProfileFields(userProfile.uid, {
        points: nextPoints,
        badges: nextBadges,
        completedModules: nextModules,
      });
      onProfileUpdated({
        points: nextPoints,
        badges: nextBadges,
        completedModules: nextModules,
      });
      onNotify(
        alreadyDone
          ? '+25 practice points added to your score.'
          : `+${addedPoints} points and "${badgeName}" badge unlocked!`,
        'success',
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to save progress.', 'danger');
    }
  };

  const handleOptionSelect = async (idx: number) => {
    setSelectedOptionIdx(idx);
    const opt = activeSim.options[idx];
    if (opt.correct) {
      await awardProgress(activeSim.points, activeSim.id, activeSim.badge);
    }
  };

  const handleSubmitQuiz = async () => {
    setQuizSubmitted(true);
    const correctCount = DAILY_QUIZ.filter((q, idx) => quizAnswers[q.id] === q.answerIndex && idx >= 0).length;
    const earned = correctCount * 40;
    if (earned > 0) {
      await awardProgress(
        earned,
        `daily_quiz_${new Date().toISOString().slice(0, 10)}`,
        correctCount === DAILY_QUIZ.length ? 'Daily Quiz Master' : 'Cyber Aware',
      );
    }
  };

  return (
    <div className="space-y-8">
      {/* Header & Player Profile Summary */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center bg-[#0D1320] border border-slate-800/90 rounded-xl p-6">
        <div className="lg:col-span-8 space-y-2">
          <div className="flex items-center gap-2 text-cyan-400 text-xs font-semibold">
            <Gamepad2 className="w-4 h-4" />
            <span>Interactive Simulations &amp; Cyber Awareness Game</span>
          </div>
          <h1 className="text-2xl font-bold text-slate-50">
            Attack Vector Training &amp; Defender Arena
          </h1>
          <p className="text-sm text-slate-300 max-w-2xl">
            Practice spotting Digital Arrest scripts, Quishing QR traps, and Malicious APK permissions in realistic simulations to earn points, badges, and climb the team leaderboard.
          </p>
        </div>
        <div className="lg:col-span-4 flex items-center gap-4 bg-slate-950 border border-slate-800 rounded-xl p-4">
          <img
            src="/src/assets/images/badge_sentinel_emblem_1796907296938.jpg"
            alt="Cyber defender emblem"
            referrerPolicy="no-referrer"
            className="w-16 h-16 rounded-lg object-cover shrink-0 border border-slate-700"
          />
          <div className="space-y-1 min-w-0">
            <p className="text-xs text-slate-400">Your Defender Score</p>
            <p className="text-2xl font-bold text-cyan-400 font-mono tabular-nums">
              {userProfile ? userProfile.points : 0} pts
            </p>
            <p className="text-xs text-slate-300 truncate">
              {userProfile ? `${userProfile.badges.length} Badges · ${userProfile.completedModules.length} Modules` : 'Sign in to save score'}
            </p>
          </div>
        </div>
      </div>

      {/* Interactive Simulations */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-5 space-y-3">
          <h2 className="text-lg font-semibold text-slate-100">01. Interactive Attack Simulations</h2>
          {TRAINING_MODULES.map((mod) => {
            const isSelected = activeSim.id === mod.id;
            const isCompleted = userProfile?.completedModules.includes(mod.id);
            return (
              <button
                key={mod.id}
                type="button"
                onClick={() => {
                  setActiveSim(mod);
                  setSelectedOptionIdx(null);
                }}
                className={`w-full text-left rounded-xl border transition-colors overflow-hidden ${
                  isSelected
                    ? 'bg-[#131B2E] border-cyan-500/60'
                    : 'bg-[#0D1320] border-slate-800 hover:border-slate-700'
                }`}
              >
                {mod.image && (
                  <div className="h-32 w-full bg-slate-950 overflow-hidden">
                    <img
                      src={mod.image}
                      alt={mod.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  </div>
                )}
                <div className="p-4 space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-xs text-slate-400">
                    <span>{mod.vector}</span>
                    <span className="font-mono text-cyan-400">+{mod.points} pts</span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold text-slate-100">{mod.title}</h3>
                    {isCompleted && <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />}
                  </div>
                </div>
              </button>
            );
          })}
        </div>

        {/* Active Simulation Stage */}
        <div className="lg:col-span-7 bg-[#0D1320] border border-slate-800/90 rounded-xl p-6 space-y-5">
          <div className="flex items-center justify-between gap-3 pb-4 border-b border-slate-800">
            <div>
              <p className="text-xs text-cyan-400">{activeSim.vector}</p>
              <h3 className="text-xl font-bold text-slate-50 mt-0.5">{activeSim.title}</h3>
            </div>
            <span className="inline-flex items-center gap-1.5 text-xs font-mono text-amber-300">
              <Award className="w-4 h-4" />
              {activeSim.badge}
            </span>
          </div>

          <div className="p-4 bg-slate-950 border border-slate-800 rounded-lg space-y-2">
            <p className="text-xs font-semibold text-slate-400">Scenario Briefing</p>
            <p className="text-sm text-slate-200 leading-relaxed">{activeSim.brief}</p>
          </div>

          <p className="text-sm font-semibold text-slate-100">{activeSim.prompt}</p>

          <div className="space-y-2.5">
            {activeSim.options.map((opt, idx) => {
              const picked = selectedOptionIdx === idx;
              return (
                <button
                  key={idx}
                  type="button"
                  onClick={() => handleOptionSelect(idx)}
                  className={`w-full text-left p-4 rounded-lg border text-sm transition-colors flex items-start gap-3 ${
                    picked
                      ? opt.correct
                        ? 'bg-emerald-950/30 border-emerald-500/60 text-emerald-200'
                        : 'bg-red-950/30 border-red-500/60 text-red-200'
                      : 'bg-slate-950 border-slate-800 hover:border-slate-700 text-slate-200'
                  }`}
                >
                  <Play className="w-4 h-4 shrink-0 mt-0.5 text-cyan-400" />
                  <span>{opt.label}</span>
                </button>
              );
            })}
          </div>

          {selectedOptionIdx !== null && (
            <div
              className={`p-4 rounded-lg border text-xs leading-relaxed flex items-start gap-2.5 ${
                activeSim.options[selectedOptionIdx].correct
                  ? 'bg-emerald-950/25 border-emerald-500/40 text-emerald-200'
                  : 'bg-red-950/25 border-red-500/40 text-red-200'
              }`}
            >
              {activeSim.options[selectedOptionIdx].correct ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              ) : (
                <XCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
              )}
              <span>{activeSim.options[selectedOptionIdx].feedback}</span>
            </div>
          )}
        </div>
      </section>

      {/* Daily Quiz + Live Leaderboard */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 bg-[#0D1320] border border-slate-800/90 rounded-xl p-6 space-y-5">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold text-slate-100">02. Daily Cybersecurity Quiz</h2>
            <span className="text-xs font-mono text-cyan-400">+40 pts / answer</span>
          </div>

          <div className="space-y-5">
            {DAILY_QUIZ.map((q, qIdx) => (
              <div key={q.id} className="space-y-2.5 pb-4 border-b border-slate-800/70 last:border-b-0">
                <p className="text-sm font-medium text-slate-100">
                  {qIdx + 1}. {q.question}
                </p>
                <div className="space-y-1.5">
                  {q.choices.map((c, cIdx) => {
                    const selected = quizAnswers[q.id] === cIdx;
                    const isRight = quizSubmitted && cIdx === q.answerIndex;
                    const isWrong = quizSubmitted && selected && cIdx !== q.answerIndex;
                    return (
                      <button
                        key={cIdx}
                        type="button"
                        disabled={quizSubmitted}
                        onClick={() => setQuizAnswers((prev) => ({ ...prev, [q.id]: cIdx }))}
                        className={`w-full text-left px-3.5 py-2 rounded-lg border text-xs transition-colors ${
                          isRight
                            ? 'bg-emerald-950/30 border-emerald-500/60 text-emerald-200'
                            : isWrong
                              ? 'bg-red-950/30 border-red-500/60 text-red-200'
                              : selected
                                ? 'bg-cyan-500/15 border-cyan-500/60 text-cyan-200'
                                : 'bg-slate-950 border-slate-800 text-slate-300 hover:border-slate-700'
                        }`}
                      >
                        {c}
                      </button>
                    );
                  })}
                </div>
                {quizSubmitted && (
                  <p className="text-xs text-slate-400">{q.explanation}</p>
                )}
              </div>
            ))}
          </div>

          <div className="flex justify-end gap-3">
            {quizSubmitted ? (
              <button
                type="button"
                onClick={() => {
                  setQuizSubmitted(false);
                  setQuizAnswers({});
                }}
                className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-medium text-slate-200"
              >
                Retry Practice Round
              </button>
            ) : (
              <button
                type="button"
                onClick={handleSubmitQuiz}
                className="px-5 py-2.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-semibold"
              >
                Submit Daily Quiz
              </button>
            )}
          </div>
        </div>

        {/* Live Leaderboard & Earned Badges */}
        <div className="lg:col-span-5 space-y-6">
          <div className="bg-[#0D1320] border border-slate-800/90 rounded-xl p-6 space-y-4">
            <div className="flex items-center gap-2 text-amber-400">
              <Trophy className="w-4 h-4" />
              <h2 className="text-base font-semibold text-slate-100">03. Live Cyber Defender Leaderboard</h2>
            </div>

            {leaderboard.length === 0 ? (
              <p className="text-xs text-slate-400 py-4">
                Sign in to view and compete on the live team &amp; community leaderboard.
              </p>
            ) : (
              <div className="divide-y divide-slate-800/80">
                {leaderboard.slice(0, 10).map((player, idx) => (
                  <div key={player.uid} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="font-mono tabular-nums text-slate-400 w-5">#{idx + 1}</span>
                      <span className="font-medium text-slate-100 truncate">
                        {player.displayName}
                        {userProfile?.uid === player.uid ? ' (You)' : ''}
                      </span>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <span className="text-slate-400">{player.badges.length} badges</span>
                      <span className="font-mono tabular-nums font-semibold text-cyan-400">
                        {player.points} pts
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="bg-[#0D1320] border border-slate-800/90 rounded-xl p-6 space-y-3">
            <div className="flex items-center gap-2 text-emerald-400">
              <ShieldCheck className="w-4 h-4" />
              <h3 className="text-base font-semibold text-slate-100">Earned Badges</h3>
            </div>
            {userProfile && userProfile.badges.length > 0 ? (
              <ul className="space-y-1.5 text-xs text-slate-200">
                {userProfile.badges.map((b) => (
                  <li key={b} className="flex items-center gap-2 py-1">
                    <Award className="w-3.5 h-3.5 text-amber-400" />
                    <span>{b}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-slate-400">Complete simulations and quizzes to unlock badges.</p>
            )}
          </div>
        </div>
      </section>
    </div>
  );
};
