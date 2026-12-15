import 'dotenv/config';
import express from 'express';
import http from 'node:http';
import multer from 'multer';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  analyzeApkBuffer,
  analyzeThreatContent,
  analyzeVoiceRecording,
  inspectWebsiteUrl,
  synthesizeSpeech,
  UpstreamApiError,
} from './server/analyzer.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.set('trust proxy', 1);
app.use(express.json({ limit: '4mb' }));

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 25 * 1024 * 1024, // 25MB max for APKs and voice recordings
  },
});

app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

app.post('/api/analyze/threat', async (req, res) => {
  try {
    const { content, mode, targetLanguage, familyMode } = req.body ?? {};
    if (typeof content !== 'string' || content.trim().length < 3) {
      return res.status(400).json({ error: 'Please provide suspected text, email, or link content to analyze.' });
    }
    const validMode =
      mode === 'email' || mode === 'qr_code' || mode === 'regional' ? mode : 'text_link';
    const lang = typeof targetLanguage === 'string' ? targetLanguage : 'en';

    const result = await analyzeThreatContent({
      content: content.trim(),
      mode: validMode,
      targetLanguage: lang,
      familyMode: Boolean(familyMode),
    });
    return res.json(result);
  } catch (err) {
    const status = err instanceof UpstreamApiError ? err.statusCode : 500;
    const message = err instanceof Error ? err.message : 'Threat analysis failed.';
    return res.status(status).json({ error: message });
  }
});

app.post('/api/analyze/website', async (req, res) => {
  try {
    const { url } = req.body ?? {};
    if (typeof url !== 'string' || url.trim().length < 3 || url.length > 1000) {
      return res.status(400).json({ error: 'Please enter a valid website URL or domain.' });
    }
    const result = await inspectWebsiteUrl(url.trim());
    return res.json(result);
  } catch (err) {
    const status = err instanceof UpstreamApiError ? err.statusCode : 400;
    const message = err instanceof Error ? err.message : 'Website inspection failed.';
    return res.status(status).json({ error: message });
  }
});

app.post('/api/analyze/apk', upload.single('apk'), async (req, res) => {
  try {
    const file = req.file;
    if (!file) {
      return res.status(400).json({ error: 'No APK file uploaded.' });
    }
    if (!file.originalname.toLowerCase().endsWith('.apk')) {
      return res.status(400).json({ error: 'Uploaded file must have a .apk extension.' });
    }
    const result = await analyzeApkBuffer(path.basename(file.originalname), file.buffer);
    return res.json(result);
  } catch (err) {
    const status = err instanceof UpstreamApiError ? err.statusCode : 400;
    const message = err instanceof Error ? err.message : 'APK risk scan failed.';
    return res.status(status).json({ error: message });
  }
});

app.post('/api/analyze/voice', upload.single('audio'), async (req, res) => {
  try {
    const file = req.file;
    if (!file) {
      return res.status(400).json({ error: 'No audio recording uploaded.' });
    }
    const allowedMime = [
      'audio/mpeg',
      'audio/mp3',
      'audio/wav',
      'audio/wave',
      'audio/x-wav',
      'audio/webm',
      'audio/ogg',
      'audio/mp4',
      'audio/x-m4a',
      'audio/aac',
    ];
    const mimeType = allowedMime.includes(file.mimetype) ? file.mimetype : 'audio/mpeg';
    const targetLanguage = typeof req.body?.targetLanguage === 'string' ? req.body.targetLanguage : 'en';

    const result = await analyzeVoiceRecording({
      audioBuffer: file.buffer,
      mimeType,
      targetLanguage,
    });
    return res.json(result);
  } catch (err) {
    const status = err instanceof UpstreamApiError ? err.statusCode : 500;
    const message = err instanceof Error ? err.message : 'Voice scam analysis failed.';
    return res.status(status).json({ error: message });
  }
});

app.post('/api/tts', async (req, res) => {
  try {
    const { text, language, slowPace } = req.body ?? {};
    if (typeof text !== 'string' || text.trim().length < 2) {
      return res.status(400).json({ error: 'Please provide text to read aloud.' });
    }
    const lang = typeof language === 'string' ? language : 'en';
    const result = await synthesizeSpeech({
      text: text.trim().slice(0, 2000),
      language: lang,
      slowPace: Boolean(slowPace),
    });
    return res.json(result);
  } catch (err) {
    const status = err instanceof UpstreamApiError ? err.statusCode : 500;
    const message = err instanceof Error ? err.message : 'Voice synthesis failed.';
    return res.status(status).json({ error: message });
  }
});

async function startServer() {
  const httpServer = http.createServer(app);

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
        ws: { server: httpServer },
        hmr: process.env.DISABLE_HMR === 'true' ? false : { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`CyberSecure server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
