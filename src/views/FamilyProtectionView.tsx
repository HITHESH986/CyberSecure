import React, { useEffect, useState } from 'react';
import {
  CheckSquare,
  Copy,
  Download,
  HeartHandshake,
  ShieldAlert,
  ShieldCheck,
  Square,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { updateUserPrivateSettings } from '../lib/firestoreService';
import { useVoiceAssistant } from '../lib/voiceAssistant';
import {
  LANGUAGE_OPTIONS,
  LanguageCode,
  ThreatAnalysisResult,
  UserPrivateInfo,
  UserProfile,
} from '../types';

interface FamilyProtectionViewProps {
  userProfile: UserProfile | null;
  privateInfo: UserPrivateInfo | null;
  onNotify: (msg: string, tone?: 'info' | 'danger' | 'success') => void;
  onChecklistUpdated: (nextChecklist: string[]) => void;
}

interface VoicePrecautionPreset {
  id: string;
  title: string;
  actionBanner: string;
  severityLabel: string;
  scripts: Record<LanguageCode, string>;
}

const VOICE_ALERT_PRECAUTIONS: VoicePrecautionPreset[] = [
  {
    id: 'digital_arrest',
    title: 'Fake Police or "Digital Arrest" Video Call',
    actionBanner: 'STOP · HANG UP · CALL 1930',
    severityLabel: 'Critical Scam',
    scripts: {
      en: 'Attention! Real Police, CBI, Customs, or Judges NEVER arrest anyone on a WhatsApp or Skype video call and never ask you to transfer money for verification. If someone threatens you on a video call, hang up immediately and talk to your family or call 1930.',
      kn: 'ಎಚ್ಚರಿಕೆ! ನಿಜವಾದ ಪೊಲೀಸ್, ಸಿಬಿಐ ಅಥವಾ ನ್ಯಾಯಾಧೀಶರು ವೀಡಿಯೊ ಕರೆಯಲ್ಲಿ ಯಾರನ್ನೂ ಬಂಧಿಸುವುದಿಲ್ಲ ಮತ್ತು ಹಣ ಕಳುಹಿಸಲು ಕೇಳುವುದಿಲ್ಲ. ಯಾರಾದರೂ ವೀಡಿಯೊ ಕರೆಯಲ್ಲಿ ಬೆದರಿಸಿದರೆ ತಕ್ಷಣ ಕರೆ ಕಡಿತಗೊಳಿಸಿ ಮತ್ತು ಕುಟುಂಬದವರೊಂದಿಗೆ ಮಾತನಾಡಿ ಅಥವಾ 1930 ಗೆ ಕರೆ ಮಾಡಿ.',
      hi: 'सावधान! असली पुलिस, सीबीआई या जज कभी भी वीडियो कॉल पर गिरफ्तार नहीं करते और न ही पैसे भेजने को कहते हैं। अगर कोई वीडियो कॉल पर डराए, तो तुरंत फोन काट दें, परिवार से बात करें या 1930 पर कॉल करें।',
      ta: 'கவனம்! உண்மையான காவல்துறை, சிபிஐ அல்லது நீதிபதிகள் வீடியோ அழைப்பில் யாரையும் கைது செய்ய மாட்டார்கள், பணம் அனுப்பச் சொல்ல மாட்டார்கள். யாராவது மிரட்டினால் உடனே அழைப்பைத் துண்டித்து குடும்பத்தினரிடம் பேசுங்கள் அல்லது 1930 ஐ அழைக்கவும்.',
      te: 'జాగ్రత్త! నిజమైన పోలీసులు, సీబీఐ లేదా న్యాయమూర్తులు వీడియో కాల్‌లో ఎవరినీ అరెస్టు చేయరు మరియు డబ్బు పంపమని అడగరు. ఎవరైనా వీడియో కాల్‌లో బెదిరిస్తే వెంటనే ఫోన్ కట్ చేసి కుటుంబ సభ్యులతో మాట్లాడండి లేదా 1930 కు కాల్ చేయండి.',
      mr: 'सावधान! खरे पोलीस, सीबीआय किंवा न्यायाधीश कधीही व्हिडिओ कॉलवर अटक करत नाहीत आणि पैसे पाठवायला सांगत नाहीत. कोणी व्हिडिओ कॉलवर घाबरवले तर लगेच फोन कट करा आणि कुटुंबाशी बोला किंवा 1930 वर कॉल करा.',
    },
  },
  {
    id: 'upi_qr_trap',
    title: 'Prize Money, Refund, or QR Code UPI Scam',
    actionBanner: 'NO PIN NEEDED TO RECEIVE MONEY',
    severityLabel: 'High Risk',
    scripts: {
      en: 'Remember this golden rule: You NEVER need to enter your UPI PIN or scan a QR code to receive money, cashback, or a pension refund. Entering your UPI PIN always sends money OUT of your bank account. Do not scan unknown QR codes.',
      kn: 'ಈ ನಿಯಮವನ್ನು ನೆನಪಿಡಿ: ಹಣ ಅಥವಾ ಬಹುಮಾನ ಪಡೆಯಲು ನೀವು ಎಂದಿಗೂ UPI ಪಿನ್ ನಮೂದಿಸಬೇಕಾಗಿಲ್ಲ ಅಥವಾ QR ಕೋಡ್ ಸ್ಕ್ಯಾನ್ ಮಾಡಬೇಕಾಗಿಲ್ಲ. UPI ಪಿನ್ ಹಾಕಿದರೆ ನಿಮ್ಮ ಖಾತೆಯಿಂದ ಹಣ ಹೊರಗೆ ಹೋಗುತ್ತದೆ.',
      hi: 'यह जरूरी नियम याद रखें: पैसे, इनाम या रिफंड पाने के लिए कभी भी UPI पिन नहीं डालना पड़ता और न ही QR कोड स्कैन करना होता है। पिन डालने से हमेशा आपके खाते से पैसे कटते हैं।',
      ta: 'இந்த விதியை நினைவில் கொள்ளுங்கள்: பணம் அல்லது பரிசு பெற நீங்கள் ஒருபோதும் UPI பின் எண்ணை உள்ளிடவோ QR குறியீட்டை ஸ்கேன் செய்யவோ தேவையில்லை. பின் எண்ணை உள்ளிட்டால் உங்கள் கணக்கிலிருந்து பணம் வெளியே செல்லும்.',
      te: 'ఈ నియమాన్ని గుర్తుంచుకోండి: డబ్బు లేదా బహుమతి పొందడానికి మీరు ఎప్పుడూ UPI పిన్ నమోదు చేయనవసరం లేదు లేదా QR కోడ్ స్కాన్ చేయనవసరం లేదు. పిన్ నొక్కితే మీ ఖాతా నుండి డబ్బు కట్ అవుతుంది.',
      mr: 'हा नियम लक्षात ठेवा: पैसे किंवा बक्षीस मिळवण्यासाठी कधीही UPI पिन टाकावा लागत नाही किंवा QR कोड स्कॅन करावा लागत नाही. पिन टाकल्यास तुमच्या खात्यातून पैसे बाहेर जातात.',
    },
  },
  {
    id: 'whatsapp_apk',
    title: 'Unknown Wedding Card, Challan, or Bank APK File',
    actionBanner: 'DO NOT INSTALL BLUE .APK FILES',
    severityLabel: 'Malware Alert',
    scripts: {
      en: 'Danger! Never tap or install files ending in dot APK sent on WhatsApp, even if they look like a wedding invitation, electricity bill, traffic challan, or bank KYC update. They can steal your OTP messages and empty your bank account.',
      kn: 'ಅಪಾಯ! ವಾಟ್ಸಾಪ್‌ನಲ್ಲಿ ಬರುವ ಮದುವೆ ಆಮಂತ್ರಣ, ಕರೆಂಟ್ ಬಿಲ್, ಚಲನ್ ಅಥವಾ ಬ್ಯಾಂಕ್ ಕೆವೈಸಿ ಹೆಸರಿನ dot APK ಫೈಲ್‌ಗಳನ್ನು ಎಂದಿಗೂ ಇನ್‌ಸ್ಟಾಲ್ ಮಾಡಬೇಡಿ. ಅವು ನಿಮ್ಮ OTP ಕದಿಯುತ್ತವೆ.',
      hi: 'खतरा! व्हाट्सएप पर शादी के कार्ड, बिजली बिल, चालान या बैंक केवाईसी के नाम पर आने वाली dot APK फाइल को कभी डाउनलोड या इंस्टॉल न करें। ये आपके OTP चुराकर बैंक खाता खाली कर सकती हैं।',
      ta: 'ஆபத்து! வாட்ஸ்அப்பில் திருமண அழைப்பிதழ், மின்கட்டணம் அல்லது வங்கி KYC பெயரில் வரும் dot APK கோப்புகளை ஒருபோதும் நிறுவ வேண்டாம். அவை உங்கள் OTP தகவல்களைத் திருடும்.',
      te: 'ప్రమాదం! వాట్సాప్‌లో పెళ్లి కార్డు, కరెంట్ బిల్లు, చలాన్ లేదా బ్యాంక్ KYC పేరుతో వచ్చే dot APK ఫైళ్లను ఎప్పుడూ ఇన్‌స్టాల్ చేయకండి. అవి మీ OTPలను దొంగిలిస్తాయి.',
      mr: 'धोका! व्हॉट्सॲपवर लग्नपत्रिका, वीज बिल, चलन किंवा बँक केवायसीच्या नावाखाली येणाऱ्या dot APK फाइल्स कधीही इन्स्टॉल करू नका. त्या तुमचे OTP चोरू शकतात.',
    },
  },
  {
    id: 'otp_kyc_call',
    title: 'Urgent Bank KYC Block, SIM Off, or OTP Phone Call',
    actionBanner: 'NEVER READ OTP TO ANY CALLER',
    severityLabel: 'High Risk',
    scripts: {
      en: 'Warning! Never share a 4-digit or 6-digit OTP number, Aadhaar number, or ATM PIN with anyone on the phone, even if they say your SIM card or bank account will stop today. Hang up and ask your family or visit your bank branch directly.',
      kn: 'ಎಚ್ಚರಿಕೆ! ನಿಮ್ಮ ಸಿಮ್ ಕಾರ್ಡ್ ಅಥವಾ ಬ್ಯಾಂಕ್ ಖಾತೆ ಬಂದ್ ಆಗುತ್ತದೆ ಎಂದು ಯಾರಾದರೂ ಹೇಳಿದರೂ, ಫೋನ್‌ನಲ್ಲಿ 4 ಅಥವಾ 6 ಅಂಕಿಯ OTP ಅಥವಾ ATM ಪಿನ್ ಅನ್ನು ಯಾರಿಗೂ ಹೇಳಬೇಡಿ. ಕರೆ ಕಟ್ ಮಾಡಿ ಕುಟುಂಬದವರನ್ನು ಕೇಳಿ.',
      hi: 'सावधान! चाहे कोई कहे कि आपका सिम कार्ड या बैंक खाता आज बंद हो जाएगा, फोन पर कभी भी किसी को 4 या 6 अंकों का OTP या एटीएम पिन न बताएं। फोन काटें और अपने परिवार या बैंक शाखा से जांच करें।',
      ta: 'எச்சரிக்கை! உங்கள் சிம் கார்டு அல்லது வங்கிக் கணக்கு இன்று மூடப்படும் என்று சொன்னாலும், தொலைபேசியில் 4 அல்லது 6 இலக்க OTP அல்லது ATM பின் எண்ணை யாரிடமும் சொல்லாதீர்கள். உடனே குடும்பத்தினரிடம் கேளுங்கள்.',
      te: 'హెచ్చరిక! మీ సిమ్ కార్డు లేదా బ్యాంక్ ఖాతా ఈరోజే ఆగిపోతుందని చెప్పినా, ఫోన్‌లో ఎవరికీ 4 లేదా 6 అంకెల OTP లేదా ATM పిన్ చెప్పకండి. ఫోన్ కట్ చేసి మీ కుటుంబ సభ్యులను అడగండి.',
      mr: 'सावधान! तुमचे सिम कार्ड किंवा बँक खाते आज बंद होईल असे कोणी सांगितले तरी, फोनवर कोणालाही 4 किंवा 6 अंकी OTP किंवा ATM पिन सांगू नका. फोन कट करून कुटुंबाशी बोला.',
    },
  },
  {
    id: 'voice_clone_family',
    title: 'Fake Relative Emergency / AI Voice Clone Call',
    actionBanner: 'VERIFY WITH FAMILY SAFE WORD',
    severityLabel: 'Voice Scam',
    scripts: {
      en: 'Be careful! Scammers can copy your child or grandchild’s voice using AI and call pretending there is an accident or arrest. Never send urgent money right away. Hang up, call your relative on their saved phone number, and ask your secret Family Safe Word.',
      kn: 'ಎಚ್ಚರಿಕೆ! ವಂಚಕರು AI ಬಳಸಿ ನಿಮ್ಮ ಮಕ್ಕಳ ಧ್ವನಿಯನ್ನು ನಕಲು ಮಾಡಿ ಅಪಘಾತ ಅಥವಾ ತುರ್ತು ಹಣ ಬೇಕೆಂದು ಕರೆ ಮಾಡಬಹುದು. ತಕ್ಷಣ ಹಣ ಕಳುಹಿಸಬೇಡಿ. ಕರೆ ಕಡಿತಗೊಳಿಸಿ ನಿಮ್ಮ ಬಳಿ ಇರುವ ಅವರ ನಂಬರ್‌ಗೆ ಮತ್ತೆ ಕರೆ ಮಾಡಿ ಖಚಿತಪಡಿಸಿಕೊಳ್ಳಿ.',
      hi: 'सावधान रहें! ठग AI से आपके बच्चों या पोते-पोती की आवाज की नकल करके एक्सीडेंट या पुलिस का बहाना बनाकर तुरंत पैसे मांग सकते हैं। घबराकर पैसे न भेजें, पहले फोन काटें और अपने सेव किए हुए नंबर पर कॉल करके पक्का करें।',
      ta: 'கவனமாக இருங்கள்! மோசடியாளர்கள் AI மூலம் உங்கள் பிள்ளைகளின் குரலைப் போலப் பேசி அவசர பணம் கேட்கலாம். உடனே பணம் அனுப்பாதீர்கள். அழைப்பைத் துண்டித்து உங்கள் உறவினரின் சேமித்த எண்ணிற்கு மீண்டும் அழைத்து உறுதி செய்யுங்கள்.',
      te: 'జాగ్రత్తగా ఉండండి! మోసగాళ్లు AI తో మీ పిల్లల గొంతును అనుకరించి ప్రమాదం జరిగిందని వెంటనే డబ్బు అడగవచ్చు. కంగారుపడి డబ్బు పంపకండి. ఫోన్ కట్ చేసి మీ వద్ద ఉన్న వారి నంబర్‌కు తిరిగి కాల్ చేసి నిర్ధారించుకోండి.',
      mr: 'सावध राहा! फसवणूक करणारे AI वापरून तुमच्या मुलांचा आवाज काढून अपघात झाल्याचे सांगत तातडीने पैसे मागू शकतात. घाबरून पैसे पाठवू नका; फोन कट करून तुमच्याकडे सेव्ह केलेल्या नंबरवर कॉल करून खात्री करा.',
    },
  },
];

interface LocalizedChecklistItem {
  id: string;
  translations: Record<LanguageCode, { title: string; detail: string }>;
}

const FAMILY_CHECKLIST_ITEMS: LocalizedChecklistItem[] = [
  {
    id: 'verify_caller_1930',
    translations: {
      en: {
        title: 'Never stay on a "Digital Arrest" video call',
        detail: 'Real Police, CBI, ED, or Customs officers never conduct video arrests or ask for bail/escrow money online.',
      },
      kn: {
        title: '"ಡಿಜಿಟಲ್ ಅರೆಸ್ಟ್" ವೀಡಿಯೊ ಕರೆಯಲ್ಲಿ ಇರಬೇಡಿ',
        detail: 'ನಿಜವಾದ ಪೊಲೀಸ್, ಸಿಬಿಐ ಅಥವಾ ಕಸ್ಟಮ್ಸ್ ಅಧಿಕಾರಿಗಳು ವೀಡಿಯೊ ಕರೆಯಲ್ಲಿ ಬಂಧಿಸುವುದಿಲ್ಲ ಅಥವಾ ಆನ್‌ಲೈನ್‌ನಲ್ಲಿ ಹಣ ಕೇಳುವುದಿಲ್ಲ.',
      },
      hi: {
        title: '"डिजिटल अरेस्ट" वीडियो कॉल पर कभी न रुकें',
        detail: 'असली पुलिस, सीबीआई या कस्टम अधिकारी वीडियो कॉल पर गिरफ्तारी नहीं करते और न ही ऑनलाइन पैसे मांगते हैं।',
      },
      ta: {
        title: '"டிஜிட்டல் கைது" வீடியோ அழைப்பில் இருக்க வேண்டாம்',
        detail: 'உண்மையான காவல்துறை அல்லது சிபிஐ அதிகாரிகள் வீடியோ அழைப்பில் கைது செய்ய மாட்டார்கள், பணமும் கேட்க மாட்டார்கள்.',
      },
      te: {
        title: '"డిజిటల్ అరెస్ట్" వీడియో కాల్‌లో ఉండకండి',
        detail: 'నిజమైన పోలీసులు, సీబీఐ అధికారులు వీడియో కాల్‌లో అరెస్టు చేయరు మరియు ఆన్‌లైన్‌లో డబ్బు అడగరు.',
      },
      mr: {
        title: '"डिजिटल अरेस्ट" व्हिडिओ कॉलवर कधीही थांबू नका',
        detail: 'खरे पोलीस, सीबीआय किंवा कस्टम अधिकारी व्हिडिओ कॉलवर अटक करत नाहीत आणि ऑनलाइन पैसे मागत नाहीत.',
      },
    },
  },
  {
    id: 'enable_2fa',
    translations: {
      en: {
        title: 'Turn on PIN / Biometric lock on WhatsApp & UPI apps',
        detail: 'Protects banking and family chats even if a phone is temporarily unattended or SIM-swapped.',
      },
      kn: {
        title: 'ವಾಟ್ಸಾಪ್ ಮತ್ತು ಯುಪಿಐ ಆ್ಯಪ್‌ಗಳಿಗೆ ಪಿನ್ / ಫಿಂಗರ್‌ಪ್ರಿಂಟ್ ಲಾಕ್ ಹಾಕಿ',
        detail: 'ಫೋನ್ ಬೇರೆಯವರ ಕೈಗೆ ಸಿಕ್ಕರೂ ನಿಮ್ಮ ಬ್ಯಾಂಕಿಂಗ್ ಮತ್ತು ಕುಟುಂಬದ ಚಾಟ್‌ಗಳು ಸುರಕ್ಷಿತವಾಗಿರುತ್ತವೆ.',
      },
      hi: {
        title: 'व्हाट्सएप और UPI ऐप पर पिन या फिंगरप्रिंट लॉक चालू करें',
        detail: 'फोन किसी के हाथ लगने या सिम स्वैप होने पर भी आपके बैंक और चैट सुरक्षित रहते हैं।',
      },
      ta: {
        title: 'வாட்ஸ்அப் மற்றும் UPI செயலிகளில் பின் / கைரேகை பூட்டை இயக்கவும்',
        detail: 'தொலைபேசி மற்றவர்கள் கையில் கிடைத்தாலும் வங்கி மற்றும் குடும்ப உரையாடல்கள் பாதுகாப்பாக இருக்கும்.',
      },
      te: {
        title: 'వాట్సాప్ మరియు UPI యాప్‌లకు పిన్ / ఫింగర్‌ప్రింట్ లాక్ ఆన్ చేయండి',
        detail: 'ఫోన్ ఇతరుల చేతికి వెళ్లినా మీ బ్యాంకింగ్ మరియు కుటుంబ చాట్‌లు సురక్షితంగా ఉంటాయి.',
      },
      mr: {
        title: 'व्हॉट्सॲप आणि UPI ॲप्सवर पिन / फिंगरप्रिंट लॉक सुरू करा',
        detail: 'फोन इतरांच्या हातात गेला तरी तुमचे बँकिंग आणि कौटुंबिक चॅट्स सुरक्षित राहतात.',
      },
    },
  },
  {
    id: 'no_apk_whatsapp',
    translations: {
      en: {
        title: 'Block APK installs from WhatsApp & Telegram',
        detail: 'Only install apps from Google Play Store or Apple App Store. Never install .apk files sent as wedding invites or challans.',
      },
      kn: {
        title: 'ವಾಟ್ಸಾಪ್ ಮತ್ತು ಟೆಲಿಗ್ರಾಮ್‌ನಿಂದ ಬರುವ APK ಫೈಲ್‌ಗಳನ್ನು ತಡೆಯಿರಿ',
        detail: 'ಗೂಗಲ್ ಪ್ಲೇ ಸ್ಟೋರ್ ಅಥವಾ ಆ್ಯಪಲ್ ಸ್ಟೋರ್‌ನಿಂದ ಮಾತ್ರ ಆ್ಯಪ್ ಇನ್‌ಸ್ಟಾಲ್ ಮಾಡಿ. ಮದುವೆ ಕಾರ್ಡ್ ಅಥವಾ ಚಲನ್ ಹೆಸರಿನ .apk ಫೈಲ್‌ಗಳನ್ನು ತೆರೆಯಬೇಡಿ.',
      },
      hi: {
        title: 'व्हाट्सएप और टेलीग्राम से आने वाली APK फाइलें इंस्टॉल न करें',
        detail: 'ऐप केवल Google Play Store या Apple App Store से ही डाउनलोड करें। शादी कार्ड या चालान वाली .apk फाइल न खोलें।',
      },
      ta: {
        title: 'வாட்ஸ்அப் மற்றும் டெலிகிராமில் வரும் APK கோப்புகளை நிறுவ வேண்டாம்',
        detail: 'Google Play Store அல்லது Apple App Store இல் இருந்து மட்டுமே செயலிகளைப் பதிவிறக்கவும்.',
      },
      te: {
        title: 'వాట్సాప్ మరియు టెలిగ్రామ్ నుండి వచ్చే APK ఫైళ్లను ఇన్‌స్టాల్ చేయకండి',
        detail: 'Google Play Store లేదా Apple App Store నుండి మాత్రమే యాప్‌లను డౌన్‌లోడ్ చేయండి.',
      },
      mr: {
        title: 'व्हॉट्सॲप आणि टेलिग्रामवरून येणाऱ्या APK फाइल्स ब्लॉक करा',
        detail: 'फक्त Google Play Store किंवा Apple App Store मधूनच ॲप्स डाउनलोड करा. लग्नपत्रिका किंवा चलन नावाची .apk फाइल उघडू नका.',
      },
    },
  },
  {
    id: 'family_codeword',
    translations: {
      en: {
        title: 'Set a secret Family Safe Word for emergencies',
        detail: 'Protects parents against AI voice-cloning calls pretending a child or grandchild is in trouble.',
      },
      kn: {
        title: 'ತುರ್ತು ಪರಿಸ್ಥಿತಿಗಾಗಿ ರಹಸ್ಯ ಕುಟುಂಬದ ಕೋಡ್ ಪದ ಇಟ್ಟುಕೊಳ್ಳಿ',
        detail: 'AI ಧ್ವನಿ ನಕಲು ಮಾಡಿ ಮಕ್ಕಳಿಗೆ ಅಪಾಯವಾಗಿದೆ ಎಂದು ಬರುವ ವಂಚನೆ ಕರೆಗಳಿಂದ ಪೋಷಕರನ್ನು ರಕ್ಷಿಸುತ್ತದೆ.',
      },
      hi: {
        title: 'आपात स्थिति के लिए परिवार का एक गुप्त कोड शब्द तय करें',
        detail: 'AI से बच्चों की आवाज की नकल करने वाले धोखाधड़ी कॉल से माता-पिता की रक्षा करता है।',
      },
      ta: {
        title: 'அவசர நிலைக்கு குடும்பத்தின் ரகசிய பாதுகாப்பு வார்த்தையை அமைக்கவும்',
        detail: 'AI குரல் போலியான அழைப்புகளில் இருந்து பெற்றோரைப் பாதுகாக்கிறது.',
      },
      te: {
        title: 'అత్యవసర పరిస్థితుల కోసం కుటుంబ రహస్య కోడ్ పదాన్ని పెట్టుకోండి',
        detail: 'AI వాయిస్ క్లోనింగ్ మోసపూరిత కాల్స్ నుండి తల్లిదండ్రులను రక్షిస్తుంది.',
      },
      mr: {
        title: 'तातडीच्या प्रसंगासाठी कुटुंबाचा गुप्त पासवर्ड शब्द ठरवा',
        detail: 'AI द्वारे मुलांचा आवाज काढून केलेल्या फसव्या कॉल्सपासून आई-वडिलांचे रक्षण होते.',
      },
    },
  },
  {
    id: 'upi_pin_rule',
    translations: {
      en: {
        title: 'Remember: You NEVER enter UPI PIN to receive money',
        detail: 'Entering your UPI PIN or scanning a QR code always sends money OUT of your account.',
      },
      kn: {
        title: 'ನೆನಪಿಡಿ: ಹಣ ಪಡೆಯಲು ಎಂದಿಗೂ UPI ಪಿನ್ ಹಾಕಬೇಕಾಗಿಲ್ಲ',
        detail: 'UPI ಪಿನ್ ಹಾಕಿದರೆ ಅಥವಾ QR ಕೋಡ್ ಸ್ಕ್ಯಾನ್ ಮಾಡಿದರೆ ನಿಮ್ಮ ಖಾತೆಯಿಂದ ಹಣ ಹೊರಗೆ ಹೋಗುತ್ತದೆ.',
      },
      hi: {
        title: 'याद रखें: पैसे पाने के लिए कभी भी UPI पिन नहीं डालना होता',
        detail: 'UPI पिन डालने या QR कोड स्कैन करने से हमेशा आपके खाते से पैसे कटते हैं।',
      },
      ta: {
        title: 'நினைவில் கொள்ளுங்கள்: பணம் பெற ஒருபோதும் UPI பின் போடத் தேவையில்லை',
        detail: 'UPI பின் போட்டால் அல்லது QR ஸ்கேன் செய்தால் உங்கள் கணக்கிலிருந்து பணம் வெளியே செல்லும்.',
      },
      te: {
        title: 'గుర్తుంచుకోండి: డబ్బు తీసుకోవడానికి ఎప్పుడూ UPI పిన్ కొట్టనవసరం లేదు',
        detail: 'UPI పిన్ నమోదు చేసినా లేదా QR కోడ్ స్కాన్ చేసినా మీ ఖాతా నుండి డబ్బు పోతుంది.',
      },
      mr: {
        title: 'लक्षात ठेवा: पैसे मिळवण्यासाठी कधीही UPI पिन टाकावा लागत नाही',
        detail: 'UPI पिन टाकल्यास किंवा QR कोड स्कॅन केल्यास नेहमी तुमच्या खात्यातून पैसे बाहेर जातात.',
      },
    },
  },
  {
    id: 'save_1930',
    translations: {
      en: {
        title: 'Save Cyber Helpline 1930 in parents’ speed dial',
        detail: 'Calling 1930 within the first hour helps freeze stolen bank funds before scammers cash out.',
      },
      kn: {
        title: 'ಪೋಷಕರ ಫೋನ್‌ನಲ್ಲಿ ಸೈಬರ್ ಸಹಾಯವಾಣಿ 1930 ಸೇವ್ ಮಾಡಿ',
        detail: 'ಮೊದಲ ಒಂದು ಗಂಟೆಯೊಳಗೆ 1930 ಗೆ ಕರೆ ಮಾಡಿದರೆ ಕದ್ದ ಹಣವನ್ನು ಬ್ಯಾಂಕ್‌ನಲ್ಲಿ ತಡೆಯಲು ಸಹಾಯವಾಗುತ್ತದೆ.',
      },
      hi: {
        title: 'माता-पिता के फोन में साइबर हेल्पलाइन 1930 सेव करें',
        detail: 'पहले एक घंटे के भीतर 1930 पर कॉल करने से चोरी हुए पैसे को फ्रीज करने में मदद मिलती है।',
      },
      ta: {
        title: 'பெற்றோர் தொலைபேசியில் சைபர் உதவி எண் 1930 ஐ சேமிக்கவும்',
        detail: 'முதல் ஒரு மணி நேரத்தில் 1930 ஐ அழைப்பது திருடப்பட்ட பணத்தை முடக்க உதவுகிறது.',
      },
      te: {
        title: 'తల్లిదండ్రుల ఫోన్‌లో సైబర్ హెల్ప్‌లైన్ 1930 సేవ్ చేయండి',
        detail: 'మొదటి గంటలోనే 1930 కు కాల్ చేస్తే దొంగిలించిన డబ్బును ఫ్రీజ్ చేయవచ్చు.',
      },
      mr: {
        title: 'आई-वडिलांच्या फोनमध्ये सायबर हेल्पलाइन 1930 सेव्ह करा',
        detail: 'पहिल्या एक तासात 1930 वर कॉल केल्यास चोरी झालेले पैसे गोठवण्यास मदत होते.',
      },
    },
  },
];

export const FamilyProtectionView: React.FC<FamilyProtectionViewProps> = ({
  userProfile,
  privateInfo,
  onNotify,
  onChecklistUpdated,
}) => {
  const voice = useVoiceAssistant();
  const [language, setLanguage] = useState<LanguageCode>(
    voice.prescribedLanguage || userProfile?.preferredLanguage || 'en',
  );
  const [messageInput, setMessageInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [analysis, setAnalysis] = useState<ThreatAnalysisResult | null>(null);
  const [checkedIds, setCheckedIds] = useState<string[]>(
    privateInfo?.familyChecklist || ['verify_caller_1930', 'enable_2fa'],
  );

  useEffect(() => {
    if (privateInfo?.familyChecklist) {
      setCheckedIds(privateInfo.familyChecklist);
    }
  }, [privateInfo]);

  useEffect(() => {
    if (voice.prescribedLanguage !== language) {
      voice.setPrescribedLanguage(language);
    }
  }, [language, voice]);

  const handleLanguageChange = (nextLang: LanguageCode) => {
    voice.stop();
    setLanguage(nextLang);
    voice.setPrescribedLanguage(nextLang);
  };

  const speakSingle = (id: string, text: string) => {
    if (!voice.supported) {
      onNotify('Voice reading is not supported in this browser.', 'danger');
      return;
    }
    voice.speak(id, text, language);
  };

  const readAllPrecautionsAloud = () => {
    if (!voice.supported) {
      onNotify('Voice reading is not supported in this browser.', 'danger');
      return;
    }
    const queue = VOICE_ALERT_PRECAUTIONS.map((preset) => ({
      itemId: `preset_${preset.id}`,
      text: preset.scripts[language] || preset.scripts.en,
    }));
    voice.speakQueue('all_precautions', queue, language, 'Reading all scam precautions');
  };

  const readAllChecklistAloud = () => {
    if (!voice.supported) {
      onNotify('Voice reading is not supported in this browser.', 'danger');
      return;
    }
    const queue = FAMILY_CHECKLIST_ITEMS.map((item) => {
      const t = item.translations[language] || item.translations.en;
      return {
        itemId: `chk_${item.id}`,
        text: `${t.title}. ${t.detail}`,
      };
    });
    voice.speakQueue('all_checklist', queue, language, 'Reading all safety checklist rules');
  };

  const speakAnalysisResult = (resData: ThreatAnalysisResult, langToUse: LanguageCode) => {
    if (!voice.supported) return;
    const queue = [
      { itemId: 'analysis_explanation', text: resData.regionalExplanation },
      ...resData.recommendations.slice(0, 4).map((step, i) => ({
        itemId: `analysis_step_${i}`,
        text: step,
      })),
      ...(resData.familyAlertMessage
        ? [{ itemId: 'analysis_alert', text: resData.familyAlertMessage }]
        : []),
    ];
    voice.speakQueue('analysis_result', queue, langToUse, 'Reading scanned message risk');
  };

  const explainSimply = async () => {
    if (messageInput.trim().length < 4) {
      onNotify('Paste a message your parents or family received first.', 'danger');
      return;
    }
    setLoading(true);
    try {
      const res = await fetch('/api/analyze/threat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          content: messageInput.trim(),
          mode: 'regional',
          targetLanguage: language,
          familyMode: true,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Unable to explain message.');
      const parsed = data as ThreatAnalysisResult;
      setAnalysis(parsed);
      if (voice.autoRead && voice.supported) {
        speakAnalysisResult(parsed, language);
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Explanation failed.', 'danger');
    } finally {
      setLoading(false);
    }
  };

  const toggleChecklistItem = async (id: string) => {
    const next = checkedIds.includes(id)
      ? checkedIds.filter((item) => item !== id)
      : [...checkedIds, id];
    setCheckedIds(next);
    onChecklistUpdated(next);

    if (userProfile && privateInfo) {
      try {
        await updateUserPrivateSettings(userProfile.uid, privateInfo.email, {
          gdprConsent: privateInfo.gdprConsent,
          hipaaAck: privateInfo.hipaaAck,
          familyChecklist: next,
        });
      } catch (err) {
        onNotify(err instanceof Error ? err.message : 'Could not sync checklist.', 'danger');
      }
    }
  };

  const copyTextAlert = (text: string) => {
    navigator.clipboard.writeText(text);
    onNotify('Family safety alert copied! Ready to paste into family WhatsApp groups.', 'success');
  };

  const copyShareableAlert = () => {
    const fallbackAlert = VOICE_ALERT_PRECAUTIONS[0].scripts[language] || VOICE_ALERT_PRECAUTIONS[0].scripts.en;
    const text = analysis?.familyAlertMessage || fallbackAlert;
    copyTextAlert(text);
  };

  const downloadAlertCard = () => {
    const canvas = document.createElement('canvas');
    canvas.width = 960;
    canvas.height = 540;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = '#060911';
    ctx.fillRect(0, 0, 960, 540);
    ctx.strokeStyle = '#06B6D4';
    ctx.lineWidth = 4;
    ctx.strokeRect(24, 24, 912, 492);

    ctx.fillStyle = '#22D3EE';
    ctx.font = 'bold 26px sans-serif';
    ctx.fillText('CYBERSECURE · FAMILY CYBER SAFETY ALERT', 60, 88);

    ctx.fillStyle = '#F8FAFC';
    ctx.font = 'bold 34px sans-serif';
    ctx.fillText(analysis ? `Warning: ${analysis.category}` : 'Stop & Verify Before You Tap or Pay', 60, 148);

    const bodyText =
      analysis?.familyAlertMessage ||
      'Real Police, CBI, and Banks NEVER arrest people on video calls or ask for money via UPI/QR/APK files. Hang up immediately and call 1930.';

    ctx.fillStyle = '#CBD5E1';
    ctx.font = '24px sans-serif';
    const words = bodyText.split(' ');
    let line = '';
    let y = 215;
    for (const word of words) {
      const test = line + word + ' ';
      if (ctx.measureText(test).width > 820) {
        ctx.fillText(line, 60, y);
        line = word + ' ';
        y += 38;
      } else {
        line = test;
      }
    }
    ctx.fillText(line, 60, y);

    ctx.fillStyle = '#10B981';
    ctx.font = 'bold 22px sans-serif';
    ctx.fillText('National Cyber Helpline: Dial 1930 · Report at cybercrime.gov.in', 60, 470);

    const url = canvas.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    a.download = 'family-cyber-safety-alert.png';
    a.click();
    onNotify('Shareable family safety card downloaded as PNG.', 'success');
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4 bg-[#0D1320] border border-slate-800/90 rounded-xl p-6">
        <div className="space-y-1.5 max-w-2xl">
          <div className="flex items-center gap-2 text-emerald-400 text-xs font-semibold">
            <HeartHandshake className="w-4 h-4" />
            <span>Senior-Friendly, Voice-Assisted &amp; Multilingual Protection</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-50">
            Family Protection Mode
          </h1>
          <p className="text-base text-slate-300 leading-relaxed">
            Clear explanations and loud voice assistance in your prescribed language (English, Kannada, Hindi, Tamil, Telugu, or Marathi) for elderly and non-reading family members.
          </p>
        </div>

        <div className="flex flex-wrap items-end gap-3">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="family-lang" className="text-xs text-slate-400">
              Prescribed Language
            </label>
            <select
              id="family-lang"
              value={language}
              onChange={(e) => handleLanguageChange(e.target.value as LanguageCode)}
              className="px-3.5 py-2.5 rounded-lg bg-slate-950 border border-slate-700 text-sm font-medium text-slate-100"
            >
              {LANGUAGE_OPTIONS.map((opt) => (
                <option key={opt.code} value={opt.code}>
                  {opt.label} ({opt.nativeLabel})
                </option>
              ))}
            </select>
          </div>

          {voice.supported && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => voice.setAutoRead(!voice.autoRead)}
                className={`px-3.5 py-2.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap ${
                  voice.autoRead
                    ? 'bg-cyan-500/15 border-cyan-500/40 text-cyan-300'
                    : 'bg-slate-950 border-slate-700 text-slate-400'
                }`}
              >
                {voice.autoRead ? 'Auto-Read Scans: ON' : 'Auto-Read Scans: OFF'}
              </button>
              <button
                type="button"
                onClick={() => voice.setSlowPace(!voice.slowPace)}
                className={`px-3.5 py-2.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap ${
                  voice.slowPace
                    ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                    : 'bg-slate-950 border-slate-700 text-slate-300'
                }`}
              >
                {voice.slowPace ? 'Voice Speed: Slow & Clear' : 'Voice Speed: Normal'}
              </button>
              {(voice.speakingId || voice.loadingId) && (
                <button
                  type="button"
                  onClick={voice.stop}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-lg bg-red-500/20 hover:bg-red-500/30 border border-red-500/40 text-xs font-semibold text-red-200 whitespace-nowrap"
                >
                  <VolumeX className="w-4 h-4" />
                  Stop Audio
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Voice-Assisted Alert Precautions for Non-Readable & Elderly Members */}
      <section className="bg-[#0D1320] border border-slate-800/90 rounded-xl p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-amber-400 text-xs font-semibold">
              <ShieldAlert className="w-4 h-4" />
              <span>Loud Voice Assistance for Non-Readers &amp; Senior Citizens</span>
            </div>
            <h2 className="text-xl font-semibold text-slate-100">
              01. Tap &amp; Listen: Spoken Scam Precautions
            </h2>
            <p className="text-sm text-slate-300">
              Press <strong className="text-slate-100">Read All Messages</strong> to hear every warning in sequence, or tap <strong className="text-slate-100">Listen Aloud</strong> on any card.
            </p>
          </div>

          <button
            type="button"
            onClick={readAllPrecautionsAloud}
            className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm font-semibold transition-colors whitespace-nowrap shrink-0 ${
              voice.speakingId === 'all_precautions' || voice.loadingId === 'all_precautions'
                ? 'bg-red-500 hover:bg-red-400 text-slate-950'
                : 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
            }`}
          >
            {voice.loadingId === 'all_precautions' ? (
              <>
                <Volume2 className="w-4 h-4 animate-pulse" />
                Preparing Audio...
              </>
            ) : voice.speakingId === 'all_precautions' ? (
              <>
                <VolumeX className="w-4 h-4" />
                Stop Reading All
              </>
            ) : (
              <>
                <Volume2 className="w-4 h-4" />
                Read All Messages ({LANGUAGE_OPTIONS.find((l) => l.code === language)?.nativeLabel})
              </>
            )}
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {VOICE_ALERT_PRECAUTIONS.map((preset) => {
            const cardId = `preset_${preset.id}`;
            const isLoading = voice.loadingId === cardId || (voice.loadingId === 'all_precautions' && voice.activeItemId === cardId);
            const isPlaying =
              voice.speakingId === cardId || voice.activeItemId === cardId;
            const spokenScript = preset.scripts[language] || preset.scripts.en;
            return (
              <div
                key={preset.id}
                className={`p-5 rounded-xl border flex flex-col justify-between gap-4 transition-colors ${
                  isPlaying || isLoading
                    ? 'bg-[#091B26] border-cyan-400'
                    : 'bg-slate-950 border-slate-800'
                }`}
              >
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-mono font-semibold uppercase tracking-wide text-amber-400">
                      {preset.severityLabel}
                    </span>
                    <span className="text-[11px] font-mono font-semibold text-emerald-400">
                      {preset.actionBanner}
                    </span>
                  </div>
                  <h3 className="text-base font-bold text-slate-50 leading-snug">
                    {preset.title}
                  </h3>
                  <p className="text-sm text-slate-300 leading-relaxed">
                    {spokenScript}
                  </p>
                </div>

                <div className="flex items-center gap-2 pt-2 border-t border-slate-800/80">
                  <button
                    type="button"
                    onClick={() => speakSingle(cardId, spokenScript)}
                    className={`flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-sm font-semibold transition-colors ${
                      isPlaying || isLoading
                        ? 'bg-red-500 hover:bg-red-400 text-slate-950'
                        : 'bg-cyan-500 hover:bg-cyan-400 text-slate-950'
                    }`}
                  >
                    {isLoading ? (
                      <>
                        <Volume2 className="w-4 h-4 shrink-0 animate-pulse" />
                        Loading Voice...
                      </>
                    ) : isPlaying ? (
                      <>
                        <VolumeX className="w-4 h-4 shrink-0" />
                        Stop Voice
                      </>
                    ) : (
                      <>
                        <Volume2 className="w-4 h-4 shrink-0" />
                        Listen Aloud
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    aria-label={`Copy ${preset.title} alert`}
                    onClick={() => copyTextAlert(spokenScript)}
                    className="p-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 transition-colors"
                  >
                    <Copy className="w-4 h-4 text-cyan-400" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Simple Scam Explainer & Shareable Alert */}
        <div className="lg:col-span-7 bg-[#0D1320] border border-slate-800/90 rounded-xl p-6 space-y-5">
          <h2 className="text-xl font-semibold text-slate-100">
            02. Check &amp; Read Aloud a Suspicious Message
          </h2>
          <textarea
            rows={5}
            value={messageInput}
            onChange={(e) => setMessageInput(e.target.value)}
            placeholder="Paste any confusing WhatsApp forward, SMS, courier link, or call script here..."
            className="w-full px-4 py-3 rounded-lg bg-slate-950 border border-slate-800 text-base text-slate-100 placeholder-slate-500 focus:outline-none focus:border-cyan-500 leading-relaxed"
          />
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  const sampleText =
                    VOICE_ALERT_PRECAUTIONS[4].scripts[language] ||
                    VOICE_ALERT_PRECAUTIONS[4].scripts.kn;
                  setMessageInput(sampleText);
                }}
                className="text-xs text-cyan-400 hover:underline"
              >
                Load Sample {LANGUAGE_OPTIONS.find((l) => l.code === language)?.label} Warning
              </button>
              {messageInput.trim().length > 0 && (
                <button
                  type="button"
                  onClick={() => speakSingle('raw_input_msg', messageInput.trim())}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-xs font-semibold text-emerald-300"
                >
                  <Volume2 className="w-3.5 h-3.5" />
                  {voice.loadingId === 'raw_input_msg'
                    ? 'Preparing Voice...'
                    : voice.speakingId === 'raw_input_msg'
                      ? 'Stop Reading Input'
                      : 'Read Message Loudly'}
                </button>
              )}
            </div>
            <button
              type="button"
              disabled={loading}
              onClick={explainSimply}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-sm transition-colors whitespace-nowrap shrink-0"
            >
              <ShieldCheck className="w-4 h-4" />
              {loading ? 'Translating Risk...' : 'Explain & Read Aloud'}
            </button>
          </div>

          {analysis && (
            <div className="p-5 bg-slate-950 border border-slate-800 rounded-xl space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <span className="text-sm font-bold text-slate-100">{analysis.category}</span>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => speakAnalysisResult(analysis, language)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                      voice.speakingId === 'analysis_result'
                        ? 'bg-red-500 text-slate-950'
                        : 'bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-500/40 text-cyan-200'
                    }`}
                  >
                    {voice.speakingId === 'analysis_result' ? (
                      <>
                        <VolumeX className="w-3.5 h-3.5" />
                        Stop Voice
                      </>
                    ) : (
                      <>
                        <Volume2 className="w-3.5 h-3.5" />
                        Read All Result Aloud
                      </>
                    )}
                  </button>
                  <span
                    className={`text-base font-bold font-mono tabular-nums ${
                      analysis.riskScore >= 50 ? 'text-red-400' : 'text-emerald-400'
                    }`}
                  >
                    Risk: {analysis.riskScore} / 100
                  </span>
                </div>
              </div>
              <p className="text-base text-slate-100 leading-relaxed">
                {analysis.regionalExplanation}
              </p>
              <div className="space-y-1.5 pt-2 border-t border-slate-800">
                <p className="text-xs font-semibold text-emerald-400">Simple Steps for Family</p>
                <ol className="text-sm text-slate-200 space-y-1.5 list-decimal list-inside">
                  {analysis.recommendations.slice(0, 4).map((step, i) => (
                    <li key={i}>{step}</li>
                  ))}
                </ol>
              </div>
            </div>
          )}

          {/* Shareable Safety Alert Card */}
          <div className="pt-4 border-t border-slate-800 space-y-3">
            <h3 className="text-base font-semibold text-slate-100">Shareable Family Safety Alert</h3>
            <p className="text-xs text-slate-400">
              Share a clear warning image or WhatsApp message with relatives right away.
            </p>
            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                onClick={copyShareableAlert}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-medium text-slate-200 whitespace-nowrap shrink-0"
              >
                <Copy className="w-4 h-4 text-cyan-400" />
                Copy WhatsApp Alert
              </button>
              <button
                type="button"
                onClick={downloadAlertCard}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-medium text-slate-200 whitespace-nowrap shrink-0"
              >
                <Download className="w-4 h-4 text-emerald-400" />
                Download Alert Card (PNG)
              </button>
            </div>
          </div>
        </div>

        {/* Interactive Family Cyber Safety Checklist (Localized + Read All) */}
        <div className="lg:col-span-5 bg-[#0D1320] border border-slate-800/90 rounded-xl p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold text-slate-100">03. Family Safety Checklist</h2>
              <span className="text-xs font-mono tabular-nums text-cyan-400">
                {checkedIds.length} / {FAMILY_CHECKLIST_ITEMS.length} Done
              </span>
            </div>
            <button
              type="button"
              onClick={readAllChecklistAloud}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                voice.speakingId === 'all_checklist'
                  ? 'bg-red-500 text-slate-950'
                  : 'bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/40 text-cyan-200'
              }`}
            >
              {voice.speakingId === 'all_checklist' ? (
                <>
                  <VolumeX className="w-3.5 h-3.5" />
                  Stop All
                </>
              ) : (
                <>
                  <Volume2 className="w-3.5 h-3.5" />
                  Read All Rules
                </>
              )}
            </button>
          </div>
          <p className="text-xs text-slate-400">
            Complete these essential safeguards on your parents&apos; and grandparents&apos; phones, or tap the speaker button to hear each rule in {LANGUAGE_OPTIONS.find((l) => l.code === language)?.label}.
          </p>

          <div className="divide-y divide-slate-800/80">
            {FAMILY_CHECKLIST_ITEMS.map((item) => {
              const checked = checkedIds.includes(item.id);
              const localized = item.translations[language] || item.translations.en;
              const chkId = `chk_${item.id}`;
              const isPlaying = voice.speakingId === chkId || voice.activeItemId === chkId;
              return (
                <div
                  key={item.id}
                  className={`py-3.5 flex items-start gap-3 rounded-lg px-2 transition-colors ${
                    isPlaying ? 'bg-[#091B26]' : 'hover:bg-slate-900/40'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => toggleChecklistItem(item.id)}
                    className="flex-1 text-left flex items-start gap-3"
                  >
                    {checked ? (
                      <CheckSquare className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
                    ) : (
                      <Square className="w-5 h-5 text-slate-500 shrink-0 mt-0.5" />
                    )}
                    <div className="space-y-1">
                      <p className={`text-sm font-semibold ${checked ? 'text-emerald-300' : 'text-slate-100'}`}>
                        {localized.title}
                      </p>
                      <p className="text-xs text-slate-400 leading-relaxed">{localized.detail}</p>
                    </div>
                  </button>
                  <button
                    type="button"
                    aria-label={`Listen to ${localized.title}`}
                    onClick={() => speakSingle(chkId, `${localized.title}. ${localized.detail}`)}
                    className={`p-2 rounded-lg border shrink-0 transition-colors ${
                      isPlaying
                        ? 'bg-red-500/20 border-red-500/40 text-red-300'
                        : 'bg-slate-900 hover:bg-slate-800 border-slate-700 text-cyan-400'
                    }`}
                  >
                    {isPlaying ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
