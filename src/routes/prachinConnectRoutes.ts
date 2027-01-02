import express from 'express';
import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { and, desc, eq, ilike, ne, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { chatMessages, chatThreads, users } from '../db/schema.ts';
import { KV_KEYS, kvGet, kvSet } from '../lib/kvStore.ts';
import { getUserSecurityFlagsMap } from '../lib/accountOpeningService.ts';
import {
  isSuperAdminUser,
  optionalAuth,
  requireAuth,
  requireSuperAdmin,
  type AuthRequest,
} from '../middleware/auth.ts';
import { UPLOADS_ROOT } from './platformRoutes.ts';
import {
  DEFAULT_CHAT_DISPLAY_NAME,
  DEFAULT_CHAT_THEME_ID,
  VALID_CHAT_THEME_IDS,
  sanitizeChatLogoUrl,
} from '../lib/chatThemes.ts';

export interface RingtoneItem {
  id: string;
  name: string;
  nameBn: string;
  category: 'natural' | 'islamic' | 'nasheed' | 'gojol' | 'quran' | 'notification' | 'custom' | 'default' | 'silent';
  audioUrl: string | null;
  synthPreset: string;
  target: 'call' | 'notification' | 'both';
  published: boolean;
  requiresConsent: boolean;
  createdAt: string;
}

export interface ConnectUserPrefs {
  username: string;
  bio: string;
  mobilePublic: boolean;
  mobileNumber: string;
  showOnline: boolean;
  showLastSeen: boolean;
  callRingtoneId: string;
  messageSoundId: string;
  vibrateOnCall: boolean;
  vibrateOnMessage: boolean;
  flashAlertEnabled: boolean; // Always OFF by default
  nightModeEnabled: boolean;
  nightCallRingtoneId: string;
  nightMessageSoundId: string;
  nightVibrateOnly: boolean;
  wakeScreenOnCall: boolean;
  proximityDimEnabled: boolean;
  quranRecitationConsent: boolean; // Strictly opt-in; NEVER auto-play without explicit consent
  silentMode: boolean;
  avatarUrl: string;
}

export interface ConnectDeviceRecord {
  deviceId: string;
  label: string;
  platform: string;
  lastActiveAt: string;
}

export interface ConnectAdminSettings {
  chatEnabled: boolean;
  testerEmails: string[];
  chatDisplayName: string;
  chatLogoUrl: string;
  chatThemeId: string;
  callingEnabled: boolean;
  videoCallingEnabled: boolean;
  multiDeviceEnabled: boolean;
  maxDevicesPerUser: number;
  allowCustomRingtonePlayback: boolean;
  allowQuranToneOptIn: boolean;
  maxAttachmentMb: number;
}

export const DEFAULT_CONNECT_PREFS: ConnectUserPrefs = {
  username: '',
  bio: '',
  mobilePublic: false,
  mobileNumber: '',
  showOnline: true,
  showLastSeen: true,
  callRingtoneId: 'rt-natural-breeze',
  messageSoundId: 'rt-msg-ping',
  vibrateOnCall: true,
  vibrateOnMessage: true,
  flashAlertEnabled: false,
  nightModeEnabled: false,
  nightCallRingtoneId: 'rt-islamic-soft',
  nightMessageSoundId: 'rt-silent',
  nightVibrateOnly: false,
  wakeScreenOnCall: true,
  proximityDimEnabled: true,
  quranRecitationConsent: false,
  silentMode: false,
  avatarUrl: '',
};

export const DEFAULT_CONNECT_ADMIN_SETTINGS: ConnectAdminSettings = {
  chatEnabled: false,
  testerEmails: [],
  chatDisplayName: DEFAULT_CHAT_DISPLAY_NAME,
  chatLogoUrl: '',
  chatThemeId: DEFAULT_CHAT_THEME_ID,
  callingEnabled: true,
  videoCallingEnabled: true,
  multiDeviceEnabled: true,
  maxDevicesPerUser: 4,
  allowCustomRingtonePlayback: true,
  allowQuranToneOptIn: true,
  maxAttachmentMb: 15,
};

export const DEFAULT_RINGTONES: RingtoneItem[] = [
  {
    id: 'rt-natural-breeze',
    name: 'Natural Morning Breeze',
    nameBn: 'প্রাকৃতিক সকালের সুর',
    category: 'natural',
    audioUrl: null,
    synthPreset: 'natural_breeze',
    target: 'call',
    published: true,
    requiresConsent: false,
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'rt-islamic-soft',
    name: 'Peaceful Islamic Chime',
    nameBn: 'শান্ত ইসলামিক টিউন',
    category: 'islamic',
    audioUrl: null,
    synthPreset: 'islamic_chime',
    target: 'call',
    published: true,
    requiresConsent: false,
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'rt-nasheed-hum',
    name: 'Calm Nasheed Hum',
    nameBn: 'সৌম্য নাশিদ সুর',
    category: 'nasheed',
    audioUrl: null,
    synthPreset: 'nasheed_hum',
    target: 'call',
    published: true,
    requiresConsent: false,
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'rt-gojol-melody',
    name: 'Serene Gojol Melody',
    nameBn: 'স্নিগ্ধ গজল মেলোডি',
    category: 'gojol',
    audioUrl: null,
    synthPreset: 'gojol_melody',
    target: 'call',
    published: true,
    requiresConsent: false,
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'rt-quran-tone',
    name: 'Quran Recitation Alert (Opt-In Only)',
    nameBn: 'কুরআন তিলাওয়াত অ্যালার্ট (সম্মতি সাপেক্ষে)',
    category: 'quran',
    audioUrl: null,
    synthPreset: 'quran_calm',
    target: 'call',
    published: true,
    requiresConsent: true,
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'rt-msg-ping',
    name: 'Soft Message Ping',
    nameBn: 'মৃদু মেসেজ পিং',
    category: 'notification',
    audioUrl: null,
    synthPreset: 'msg_ping',
    target: 'notification',
    published: true,
    requiresConsent: false,
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'rt-msg-drop',
    name: 'Natural Water Drop',
    nameBn: 'পানির ফোঁটা (নোটিফিকেশন)',
    category: 'natural',
    audioUrl: null,
    synthPreset: 'water_drop',
    target: 'notification',
    published: true,
    requiresConsent: false,
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'rt-device-default',
    name: 'Device Default Tone',
    nameBn: 'ডিভাইস ডিফল্ট টোন',
    category: 'default',
    audioUrl: null,
    synthPreset: 'device_default',
    target: 'both',
    published: true,
    requiresConsent: false,
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'rt-silent',
    name: 'Silent Mode',
    nameBn: 'সাইলেন্ট মোড (শব্দবিহীন)',
    category: 'silent',
    audioUrl: null,
    synthPreset: 'silent',
    target: 'both',
    published: true,
    requiresConsent: false,
    createdAt: '2026-01-01T00:00:00.000Z',
  },
];

const CONNECT_UPLOAD_DIR = path.join(UPLOADS_ROOT, 'connect');
const RINGTONE_UPLOAD_DIR = path.join(UPLOADS_ROOT, 'ringtones');

function ensureDir(dir: string) {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
}

const MIME_EXT_MAP: Record<string, { ext: string; kind: 'image' | 'video' | 'audio' | 'pdf' | 'file' }> = {
  'image/jpeg': { ext: 'jpg', kind: 'image' },
  'image/png': { ext: 'png', kind: 'image' },
  'image/webp': { ext: 'webp', kind: 'image' },
  'image/gif': { ext: 'gif', kind: 'image' },
  'video/mp4': { ext: 'mp4', kind: 'video' },
  'video/webm': { ext: 'webm', kind: 'video' },
  'audio/mpeg': { ext: 'mp3', kind: 'audio' },
  'audio/mp3': { ext: 'mp3', kind: 'audio' },
  'audio/wav': { ext: 'wav', kind: 'audio' },
  'audio/ogg': { ext: 'ogg', kind: 'audio' },
  'audio/webm': { ext: 'webm', kind: 'audio' },
  'audio/mp4': { ext: 'm4a', kind: 'audio' },
  'application/pdf': { ext: 'pdf', kind: 'pdf' },
  'text/plain': { ext: 'txt', kind: 'file' },
  'application/msword': { ext: 'doc', kind: 'file' },
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': { ext: 'docx', kind: 'file' },
};

function parseAndSaveBase64Upload(
  dataUrlOrBase64: string,
  mimeHint: string | undefined,
  targetDir: string,
  urlPrefix: string,
  maxBytes: number,
  allowedKinds?: Array<'image' | 'video' | 'audio' | 'pdf' | 'file'>,
): { url: string; kind: string; mime: string; size: number } {
  let mime = String(mimeHint || '').trim().toLowerCase();
  let b64 = String(dataUrlOrBase64 || '').trim();
  const dataUrlMatch = b64.match(/^data:([^;]+);base64,(.+)$/s);
  if (dataUrlMatch) {
    mime = dataUrlMatch[1].trim().toLowerCase();
    b64 = dataUrlMatch[2].trim();
  }
  const meta = MIME_EXT_MAP[mime];
  if (!meta) {
    throw new Error('অসমর্থিত ফাইল ফরম্যাট।');
  }
  if (allowedKinds && !allowedKinds.includes(meta.kind)) {
    throw new Error('এই ধরনের ফাইল এখানে আপলোড করা যাবে না।');
  }
  const buf = Buffer.from(b64, 'base64');
  if (buf.length === 0) {
    throw new Error('ফাইল খালি।');
  }
  if (buf.length > maxBytes) {
    throw new Error(`ফাইলের আকার সর্বোচ্চ ${Math.round(maxBytes / (1024 * 1024))}MB হতে পারে।`);
  }
  ensureDir(targetDir);
  const fileName = `${crypto.randomUUID()}.${meta.ext}`;
  const fullPath = path.join(targetDir, fileName);
  fs.writeFileSync(fullPath, buf);
  return {
    url: `${urlPrefix}/${fileName}`,
    kind: meta.kind,
    mime,
    size: buf.length,
  };
}

export interface ConnectRouterDeps {
  broadcastEvent: (event: Record<string, unknown>, targetThreadId?: number | null) => void;
  sendToUser: (targetUid: string, event: Record<string, unknown>) => boolean;
  isUserOnline: (uid: string) => boolean;
  getOnlineUids: () => string[];
}

function actorUidFromReq(req: AuthRequest): string {
  if (req.user?.uid) return req.user.uid;
  const h = req.headers['x-guest-id'];
  const raw = typeof h === 'string' && h ? h : String(req.body?.guestId || '');
  const clean = raw.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48);
  return clean ? `guest_${clean}` : 'guest_default';
}

function mergePrefs(raw: Partial<ConnectUserPrefs> | null | undefined): ConnectUserPrefs {
  return {
    ...DEFAULT_CONNECT_PREFS,
    ...(raw && typeof raw === 'object' ? raw : {}),
    flashAlertEnabled: Boolean(raw?.flashAlertEnabled ?? false),
    quranRecitationConsent: Boolean(raw?.quranRecitationConsent ?? false),
  };
}

async function getAllRingtones(): Promise<RingtoneItem[]> {
  const stored = await kvGet<RingtoneItem[]>(KV_KEYS.CONNECT_RINGTONES, []);
  if (!Array.isArray(stored) || stored.length === 0) {
    return DEFAULT_RINGTONES;
  }
  return stored;
}

function sanitizeTesterEmails(raw: unknown): string[] {
  const arr = Array.isArray(raw)
    ? raw
    : typeof raw === 'string'
      ? raw.split(/[\n,;]+/)
      : [];
  const cleaned = arr
    .map((e) => String(e || '').trim().toLowerCase())
    .filter((e) => e.length >= 5 && e.length <= 120 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e));
  return Array.from(new Set(cleaned)).slice(0, 50);
}

export async function getConnectAdminSettings(): Promise<ConnectAdminSettings> {
  const stored = await kvGet<Partial<ConnectAdminSettings>>(KV_KEYS.CONNECT_ADMIN_SETTINGS, {});
  const themeCandidate = String(stored?.chatThemeId || DEFAULT_CHAT_THEME_ID);
  return {
    ...DEFAULT_CONNECT_ADMIN_SETTINGS,
    ...(stored && typeof stored === 'object' ? stored : {}),
    chatEnabled: Boolean(stored?.chatEnabled ?? false),
    testerEmails: sanitizeTesterEmails(stored?.testerEmails),
    chatDisplayName: String(stored?.chatDisplayName || DEFAULT_CHAT_DISPLAY_NAME).trim().slice(0, 60) || DEFAULT_CHAT_DISPLAY_NAME,
    chatLogoUrl: sanitizeChatLogoUrl(stored?.chatLogoUrl),
    chatThemeId: VALID_CHAT_THEME_IDS.has(themeCandidate) ? themeCandidate : DEFAULT_CHAT_THEME_ID,
    maxDevicesPerUser: Math.min(10, Math.max(1, Number(stored?.maxDevicesPerUser ?? 4))),
    maxAttachmentMb: Math.min(25, Math.max(1, Number(stored?.maxAttachmentMb ?? 15))),
  };
}

export function canAccessPrachinChat(
  user: AuthRequest['user'],
  settings: ConnectAdminSettings,
): boolean {
  if (settings.chatEnabled) return true;
  if (isSuperAdminUser(user)) return true;
  const email = user?.email?.toLowerCase();
  if (email && user?.email_verified && settings.testerEmails.includes(email)) return true;
  return false;
}

export function createPrachinConnectRouter(deps: ConnectRouterDeps): express.Router {
  const router = express.Router();

  // ==================== PUBLIC CONFIG (NO SECRETS / NO TESTER EMAILS) ====================
  router.get('/public-config', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const settings = await getConnectAdminSettings();
      const isAdmin = isSuperAdminUser(req.user);
      const email = req.user?.email?.toLowerCase();
      const isTester = Boolean(email && req.user?.email_verified && settings.testerEmails.includes(email));
      const canAccess = settings.chatEnabled || isAdmin || isTester;
      res.json({
        chatEnabled: settings.chatEnabled,
        canAccess,
        isTesterOrAdmin: isAdmin || isTester,
        chatDisplayName: settings.chatDisplayName,
        chatLogoUrl: settings.chatLogoUrl,
        chatThemeId: settings.chatThemeId,
      });
    } catch (err) {
      console.error('GET /api/connect/public-config error:', err);
      res.json({
        chatEnabled: false,
        canAccess: false,
        isTesterOrAdmin: false,
        chatDisplayName: DEFAULT_CHAT_DISPLAY_NAME,
        chatLogoUrl: '',
        chatThemeId: DEFAULT_CHAT_THEME_ID,
      });
    }
  });

  // Gate all non-admin /api/connect/* endpoints when chatEnabled is false
  const requireChatAccess = async (
    req: AuthRequest,
    res: express.Response,
    next: express.NextFunction,
  ): Promise<void> => {
    if (req.path === '/public-config' || req.path.startsWith('/admin/')) {
      next();
      return;
    }
    try {
      const settings = await getConnectAdminSettings();
      if (!canAccessPrachinChat(req.user, settings)) {
        res.status(403).json({
          error: 'চ্যাট সিস্টেম বর্তমানে প্রাইভেট/বন্ধ আছে। কেবল সুপার অ্যাডমিন ও অনুমোদিত টেস্টার ব্যবহার করতে পারবেন।',
          code: 'CHAT_DISABLED',
        });
        return;
      }
      // Enforce card-number double verification for Prachin WhatsApp APIs
      if (req.user?.uid && !isSuperAdminUser(req.user)) {
        const flagsMap = await getUserSecurityFlagsMap();
        if (!flagsMap[req.user.uid]?.whatsappUnlocked) {
          res.status(403).json({
            error: 'প্রাচীন হোয়াটসঅ্যাপ চালু করতে আগে আপনার ১৬-ডিজিট কার্ড নম্বর দিয়ে যাচাই করুন।',
            code: 'WHATSAPP_CARD_LOCKED',
          });
          return;
        }
      }
      next();
    } catch {
      res.status(503).json({ error: 'চ্যাট স্ট্যাটাস যাচাই করা যায়নি।', code: 'CHAT_DISABLED' });
    }
  };

  router.use(optionalAuth, requireChatAccess);

  // ==================== PUBLIC / AUTH: RINGTONE LIBRARY ====================
  router.get('/ringtones', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const [ringtones, adminSettings] = await Promise.all([
        getAllRingtones(),
        getConnectAdminSettings(),
      ]);
      const isAdmin = isSuperAdminUser(req.user);
      const visible = isAdmin ? ringtones : ringtones.filter((r) => r.published);
      res.json({ ringtones: visible, adminSettings });
    } catch (err) {
      console.error('GET /api/connect/ringtones error:', err);
      res.status(500).json({ error: 'রিংটোন লাইব্রেরি লোড করা যায়নি।' });
    }
  });

  // ==================== SUPER ADMIN: RINGTONE CRUD ====================
  router.post('/admin/ringtones', requireAuth, requireSuperAdmin, async (req: AuthRequest, res) => {
    try {
      const b = req.body || {};
      const name = String(b.name || '').trim().slice(0, 80);
      const nameBn = String(b.nameBn || name).trim().slice(0, 100);
      if (!name) {
        res.status(400).json({ error: 'রিংটোনের নাম লিখুন।' });
        return;
      }
      const allowedCats = ['natural', 'islamic', 'nasheed', 'gojol', 'quran', 'notification', 'custom', 'default', 'silent'];
      const category = (allowedCats.includes(b.category) ? b.category : 'custom') as RingtoneItem['category'];
      const target = (['call', 'notification', 'both'].includes(b.target) ? b.target : 'call') as RingtoneItem['target'];
      const requiresConsent = category === 'quran' ? true : Boolean(b.requiresConsent);

      let audioUrl: string | null = typeof b.audioUrl === 'string' && b.audioUrl.startsWith('/uploads/') ? b.audioUrl : null;
      if (b.audioDataUrl && typeof b.audioDataUrl === 'string') {
        const saved = parseAndSaveBase64Upload(
          b.audioDataUrl,
          b.mimeType,
          RINGTONE_UPLOAD_DIR,
          '/uploads/ringtones',
          10 * 1024 * 1024,
          ['audio'],
        );
        audioUrl = saved.url;
      }

      const list = await getAllRingtones();
      const item: RingtoneItem = {
        id: `rt-${crypto.randomBytes(4).toString('hex')}`,
        name,
        nameBn,
        category,
        audioUrl,
        synthPreset: String(b.synthPreset || 'islamic_chime').slice(0, 40),
        target,
        published: b.published !== false,
        requiresConsent,
        createdAt: new Date().toISOString(),
      };
      const next = [item, ...list];
      await kvSet(KV_KEYS.CONNECT_RINGTONES, next, 'Prachin Connect Ringtones', req.user!.uid);
      res.status(201).json({ ringtone: item, ringtones: next });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'রিংটোন যোগ করা যায়নি।' });
    }
  });

  router.patch('/admin/ringtones/:id', requireAuth, requireSuperAdmin, async (req: AuthRequest, res) => {
    try {
      const id = String(req.params.id || '').trim();
      const list = await getAllRingtones();
      const idx = list.findIndex((r) => r.id === id);
      if (idx === -1) {
        res.status(404).json({ error: 'রিংটোন পাওয়া যায়নি।' });
        return;
      }
      const b = req.body || {};
      const curr = list[idx];
      const nextCat = (b.category ? String(b.category) : curr.category) as RingtoneItem['category'];
      const updated: RingtoneItem = {
        ...curr,
        name: b.name ? String(b.name).trim().slice(0, 80) : curr.name,
        nameBn: b.nameBn ? String(b.nameBn).trim().slice(0, 100) : curr.nameBn,
        category: nextCat,
        target: ['call', 'notification', 'both'].includes(b.target) ? b.target : curr.target,
        published: typeof b.published === 'boolean' ? b.published : curr.published,
        requiresConsent: nextCat === 'quran' ? true : typeof b.requiresConsent === 'boolean' ? b.requiresConsent : curr.requiresConsent,
      };
      if (b.audioDataUrl && typeof b.audioDataUrl === 'string') {
        const saved = parseAndSaveBase64Upload(
          b.audioDataUrl,
          b.mimeType,
          RINGTONE_UPLOAD_DIR,
          '/uploads/ringtones',
          10 * 1024 * 1024,
          ['audio'],
        );
        updated.audioUrl = saved.url;
      }
      const next = [...list];
      next[idx] = updated;
      await kvSet(KV_KEYS.CONNECT_RINGTONES, next, 'Prachin Connect Ringtones', req.user!.uid);
      res.json({ ringtone: updated, ringtones: next });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'রিংটোন আপডেট করা যায়নি।' });
    }
  });

  router.delete('/admin/ringtones/:id', requireAuth, requireSuperAdmin, async (req: AuthRequest, res) => {
    try {
      const id = String(req.params.id || '').trim();
      const list = await getAllRingtones();
      const target = list.find((r) => r.id === id);
      if (!target) {
        res.status(404).json({ error: 'রিংটোন পাওয়া যায়নি।' });
        return;
      }
      const next = list.filter((r) => r.id !== id);
      await kvSet(KV_KEYS.CONNECT_RINGTONES, next, 'Prachin Connect Ringtones', req.user!.uid);
      res.json({ deletedId: id, ringtones: next });
    } catch (err) {
      console.error('DELETE /api/connect/admin/ringtones/:id error:', err);
      res.status(500).json({ error: 'রিংটোন মুছে ফেলা যায়নি।' });
    }
  });

  // ==================== SUPER ADMIN: CONNECT SETTINGS ====================
  router.get('/admin/settings', requireAuth, requireSuperAdmin, async (_req: AuthRequest, res) => {
    try {
      const [settings, ringtones] = await Promise.all([getConnectAdminSettings(), getAllRingtones()]);
      res.json({ settings, ringtones, onlineCount: deps.getOnlineUids().length });
    } catch (err) {
      console.error('GET /api/connect/admin/settings error:', err);
      res.status(500).json({ error: 'কানেক্ট সেটিংস লোড করা যায়নি।' });
    }
  });

  const handleUpdateAdminSettings = async (req: AuthRequest, res: express.Response) => {
    try {
      const b = req.body || {};
      const curr = await getConnectAdminSettings();
      const rawTheme = b.chatThemeId !== undefined ? String(b.chatThemeId).trim() : curr.chatThemeId;
      if (b.chatThemeId !== undefined && !VALID_CHAT_THEME_IDS.has(rawTheme)) {
        res.status(400).json({ error: 'সঠিক চ্যাট ডিজাইন থিম নির্বাচন করুন।' });
        return;
      }
      const next: ConnectAdminSettings = {
        chatEnabled: typeof b.chatEnabled === 'boolean' ? b.chatEnabled : curr.chatEnabled,
        testerEmails: b.testerEmails !== undefined ? sanitizeTesterEmails(b.testerEmails) : curr.testerEmails,
        chatDisplayName:
          b.chatDisplayName !== undefined
            ? String(b.chatDisplayName).trim().slice(0, 60) || DEFAULT_CHAT_DISPLAY_NAME
            : curr.chatDisplayName,
        chatLogoUrl: b.chatLogoUrl !== undefined ? sanitizeChatLogoUrl(b.chatLogoUrl) : curr.chatLogoUrl,
        chatThemeId: rawTheme,
        callingEnabled: typeof b.callingEnabled === 'boolean' ? b.callingEnabled : curr.callingEnabled,
        videoCallingEnabled: typeof b.videoCallingEnabled === 'boolean' ? b.videoCallingEnabled : curr.videoCallingEnabled,
        multiDeviceEnabled: typeof b.multiDeviceEnabled === 'boolean' ? b.multiDeviceEnabled : curr.multiDeviceEnabled,
        maxDevicesPerUser: Math.min(10, Math.max(1, Number(b.maxDevicesPerUser ?? curr.maxDevicesPerUser))),
        allowCustomRingtonePlayback:
          typeof b.allowCustomRingtonePlayback === 'boolean'
            ? b.allowCustomRingtonePlayback
            : curr.allowCustomRingtonePlayback,
        allowQuranToneOptIn:
          typeof b.allowQuranToneOptIn === 'boolean' ? b.allowQuranToneOptIn : curr.allowQuranToneOptIn,
        maxAttachmentMb: Math.min(25, Math.max(1, Number(b.maxAttachmentMb ?? curr.maxAttachmentMb))),
      };
      await kvSet(KV_KEYS.CONNECT_ADMIN_SETTINGS, next, 'Prachin Connect Admin Settings', req.user!.uid);
      res.json({ settings: next });
    } catch (err) {
      console.error('update /api/connect/admin/settings error:', err);
      res.status(500).json({ error: 'কানেক্ট সেটিংস সংরক্ষণ করা যায়নি।' });
    }
  };

  router.put('/admin/settings', requireAuth, requireSuperAdmin, handleUpdateAdminSettings);
  router.patch('/admin/settings', requireAuth, requireSuperAdmin, handleUpdateAdminSettings);

  // ==================== USER PROFILE, PREFS & DEVICES ====================
  router.get('/me', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const uid = actorUidFromReq(req);
      const [prefsRaw, devices, contacts, adminSettings, lastSeenMap] = await Promise.all([
        kvGet<Partial<ConnectUserPrefs>>(`connect.prefs.${uid}`, {}),
        kvGet<ConnectDeviceRecord[]>(`connect.devices.${uid}`, []),
        kvGet<string[]>(`connect.contacts.${uid}`, []),
        getConnectAdminSettings(),
        kvGet<Record<string, string>>(KV_KEYS.CONNECT_LAST_SEEN, {}),
      ]);

      let identity: Record<string, unknown> | null = null;
      if (req.user?.uid) {
        const [u] = await db
          .select({
            uid: users.uid,
            displayName: users.displayName,
            companyUserId: users.companyUserId,
            digitalCommNumber: users.digitalCommNumber,
            qrToken: users.qrToken,
            hierarchyTier: users.hierarchyTier,
            avatarColor: users.avatarColor,
            verified: sql<boolean>`true`,
          })
          .from(users)
          .where(eq(users.uid, req.user.uid))
          .limit(1);
        if (u) identity = u;
      }

      res.json({
        uid,
        identity,
        prefs: mergePrefs(prefsRaw),
        devices: Array.isArray(devices) ? devices : [],
        contactsCount: Array.isArray(contacts) ? contacts.length : 0,
        adminSettings,
        online: deps.isUserOnline(uid),
        lastSeen: lastSeenMap[uid] || null,
      });
    } catch (err) {
      console.error('GET /api/connect/me error:', err);
      res.status(500).json({ error: 'প্রোফাইল তথ্য লোড করা যায়নি।' });
    }
  });

  router.put('/prefs', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const uid = actorUidFromReq(req);
      const curr = mergePrefs(await kvGet<Partial<ConnectUserPrefs>>(`connect.prefs.${uid}`, {}));
      const b = req.body || {};

      let username = curr.username;
      if (typeof b.username === 'string') {
        username = b.username
          .toLowerCase()
          .replace(/[^a-z0-9._-]/g, '')
          .slice(0, 32);
      }

      const next: ConnectUserPrefs = {
        username,
        bio: typeof b.bio === 'string' ? b.bio.trim().slice(0, 160) : curr.bio,
        mobilePublic: typeof b.mobilePublic === 'boolean' ? b.mobilePublic : curr.mobilePublic,
        mobileNumber:
          typeof b.mobileNumber === 'string'
            ? b.mobileNumber.replace(/[^0-9+]/g, '').slice(0, 20)
            : curr.mobileNumber,
        showOnline: typeof b.showOnline === 'boolean' ? b.showOnline : curr.showOnline,
        showLastSeen: typeof b.showLastSeen === 'boolean' ? b.showLastSeen : curr.showLastSeen,
        callRingtoneId: typeof b.callRingtoneId === 'string' ? b.callRingtoneId.slice(0, 60) : curr.callRingtoneId,
        messageSoundId: typeof b.messageSoundId === 'string' ? b.messageSoundId.slice(0, 60) : curr.messageSoundId,
        vibrateOnCall: typeof b.vibrateOnCall === 'boolean' ? b.vibrateOnCall : curr.vibrateOnCall,
        vibrateOnMessage: typeof b.vibrateOnMessage === 'boolean' ? b.vibrateOnMessage : curr.vibrateOnMessage,
        flashAlertEnabled: typeof b.flashAlertEnabled === 'boolean' ? b.flashAlertEnabled : curr.flashAlertEnabled,
        nightModeEnabled: typeof b.nightModeEnabled === 'boolean' ? b.nightModeEnabled : curr.nightModeEnabled,
        nightCallRingtoneId:
          typeof b.nightCallRingtoneId === 'string' ? b.nightCallRingtoneId.slice(0, 60) : curr.nightCallRingtoneId,
        nightMessageSoundId:
          typeof b.nightMessageSoundId === 'string' ? b.nightMessageSoundId.slice(0, 60) : curr.nightMessageSoundId,
        nightVibrateOnly: typeof b.nightVibrateOnly === 'boolean' ? b.nightVibrateOnly : curr.nightVibrateOnly,
        wakeScreenOnCall: typeof b.wakeScreenOnCall === 'boolean' ? b.wakeScreenOnCall : curr.wakeScreenOnCall,
        proximityDimEnabled:
          typeof b.proximityDimEnabled === 'boolean' ? b.proximityDimEnabled : curr.proximityDimEnabled,
        quranRecitationConsent:
          typeof b.quranRecitationConsent === 'boolean' ? b.quranRecitationConsent : curr.quranRecitationConsent,
        silentMode: typeof b.silentMode === 'boolean' ? b.silentMode : curr.silentMode,
        avatarUrl:
          typeof b.avatarUrl === 'string' && (b.avatarUrl === '' || b.avatarUrl.startsWith('/uploads/') || b.avatarUrl.startsWith('https://'))
            ? b.avatarUrl.slice(0, 400)
            : curr.avatarUrl,
      };

      await kvSet(`connect.prefs.${uid}`, next, 'Connect User Prefs', uid);
      res.json({ prefs: next });
    } catch (err) {
      console.error('PUT /api/connect/prefs error:', err);
      res.status(500).json({ error: 'সেটিংস সংরক্ষণ করা যায়নি।' });
    }
  });

  router.post('/devices/heartbeat', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const uid = actorUidFromReq(req);
      const deviceId = String(req.body?.deviceId || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
      if (!deviceId) {
        res.status(400).json({ error: 'ডিভাইস আইডি প্রয়োজন।' });
        return;
      }
      const label = String(req.body?.label || 'ওয়েব ব্রাউজার').trim().slice(0, 80);
      const platform = String(req.body?.platform || 'Web').trim().slice(0, 40);
      const adminSettings = await getConnectAdminSettings();
      const existing = await kvGet<ConnectDeviceRecord[]>(`connect.devices.${uid}`, []);
      const list = Array.isArray(existing) ? existing.filter((d) => d.deviceId !== deviceId) : [];
      const maxAllowed = adminSettings.multiDeviceEnabled ? adminSettings.maxDevicesPerUser : 1;
      const updated: ConnectDeviceRecord[] = [
        { deviceId, label, platform, lastActiveAt: new Date().toISOString() },
        ...list,
      ].slice(0, maxAllowed);
      await kvSet(`connect.devices.${uid}`, updated, 'Connect Devices', uid);
      res.json({ devices: updated, multiDeviceEnabled: adminSettings.multiDeviceEnabled, maxAllowed });
    } catch (err) {
      console.error('POST /api/connect/devices/heartbeat error:', err);
      res.status(500).json({ error: 'ডিভাইস তথ্য আপডেট করা যায়নি।' });
    }
  });

  router.delete('/devices/:deviceId', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const uid = actorUidFromReq(req);
      const deviceId = String(req.params.deviceId || '').trim();
      const existing = await kvGet<ConnectDeviceRecord[]>(`connect.devices.${uid}`, []);
      const next = (Array.isArray(existing) ? existing : []).filter((d) => d.deviceId !== deviceId);
      await kvSet(`connect.devices.${uid}`, next, 'Connect Devices', uid);
      deps.sendToUser(uid, { type: 'device:revoked', deviceId });
      res.json({ devices: next, revokedDeviceId: deviceId });
    } catch (err) {
      console.error('DELETE /api/connect/devices/:deviceId error:', err);
      res.status(500).json({ error: 'ডিভাইস লগআউট করা যায়নি।' });
    }
  });

  // ==================== PRIVACY-SAFE SEARCH & PUBLIC PROFILE ====================
  router.get('/search', requireAuth, async (req: AuthRequest, res) => {
    try {
      const q = String(req.query.q || '').trim().slice(0, 80);
      if (!q || q.length < 2) {
        res.json({ results: [] });
        return;
      }

      const [rows, lastSeenMap] = await Promise.all([
        db
          .select({
            uid: users.uid,
            displayName: users.displayName,
            companyUserId: users.companyUserId,
            digitalCommNumber: users.digitalCommNumber,
            qrToken: users.qrToken,
            hierarchyTier: users.hierarchyTier,
            avatarColor: users.avatarColor,
            role: users.role,
          })
          .from(users)
          .where(
            sql`lower(${users.companyUserId}) = lower(${q})
              OR lower(${users.digitalCommNumber}) = lower(${q})
              OR lower(${users.qrToken}) = lower(${q})
              OR ${users.companyUserId} ILIKE ${'%' + q + '%'}
              OR ${users.displayName} ILIKE ${'%' + q + '%'}`,
          )
          .limit(20),
        kvGet<Record<string, string>>(KV_KEYS.CONNECT_LAST_SEEN, {}),
      ]);

      // Strictly NO broad 100-user fallback scan. Only return matched rows and respect mobilePublic consent.
      const results = [];
      for (const u of rows) {
        const prefs = mergePrefs(await kvGet<Partial<ConnectUserPrefs>>(`connect.prefs.${u.uid}`, {}));
        results.push({
          uid: u.uid,
          displayName: u.displayName,
          companyUserId: u.companyUserId || '',
          digitalCommNumber: u.digitalCommNumber || '',
          qrToken: u.qrToken || '',
          username: prefs.username || '',
          bio: prefs.bio || '',
          avatarUrl: prefs.avatarUrl || '',
          avatarColor: u.avatarColor || '#0f766e',
          verified: Boolean(u.companyUserId),
          hierarchyTier: u.hierarchyTier || 'customer',
          mobilePublic: Boolean(prefs.mobilePublic),
          publicMobile: prefs.mobilePublic ? prefs.mobileNumber : null,
          online: prefs.showOnline ? deps.isUserOnline(u.uid) : false,
          lastSeen: prefs.showLastSeen ? lastSeenMap[u.uid] || null : null,
        });
      }

      res.json({ results });
    } catch (err) {
      console.error('GET /api/connect/search error:', err);
      res.status(500).json({ error: 'সার্চ করা যায়নি।' });
    }
  });

  // ==================== CONTACTS ====================
  router.get('/contacts', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const uid = actorUidFromReq(req);
      const [contactUids, lastSeenMap] = await Promise.all([
        kvGet<string[]>(`connect.contacts.${uid}`, []),
        kvGet<Record<string, string>>(KV_KEYS.CONNECT_LAST_SEEN, {}),
      ]);
      const list = Array.isArray(contactUids) ? contactUids : [];
      if (list.length === 0) {
        res.json({ contacts: [] });
        return;
      }

      const contacts = [];
      for (const targetUid of list.slice(0, 100)) {
        const [u] = await db
          .select({
            uid: users.uid,
            displayName: users.displayName,
            companyUserId: users.companyUserId,
            digitalCommNumber: users.digitalCommNumber,
            qrToken: users.qrToken,
            hierarchyTier: users.hierarchyTier,
            avatarColor: users.avatarColor,
          })
          .from(users)
          .where(eq(users.uid, targetUid))
          .limit(1);
        if (!u) continue;
        const prefs = mergePrefs(await kvGet<Partial<ConnectUserPrefs>>(`connect.prefs.${u.uid}`, {}));
        contacts.push({
          uid: u.uid,
          displayName: u.displayName,
          companyUserId: u.companyUserId || '',
          digitalCommNumber: u.digitalCommNumber || '',
          qrToken: u.qrToken || '',
          username: prefs.username || '',
          avatarUrl: prefs.avatarUrl || '',
          avatarColor: u.avatarColor || '#0f766e',
          verified: Boolean(u.companyUserId),
          publicMobile: prefs.mobilePublic ? prefs.mobileNumber : null,
          online: prefs.showOnline ? deps.isUserOnline(u.uid) : false,
          lastSeen: prefs.showLastSeen ? lastSeenMap[u.uid] || null : null,
        });
      }
      res.json({ contacts });
    } catch (err) {
      console.error('GET /api/connect/contacts error:', err);
      res.status(500).json({ error: 'কন্টাক্ট তালিকা লোড করা যায়নি।' });
    }
  });

  router.post('/contacts', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const uid = actorUidFromReq(req);
      const targetUid = String(req.body?.targetUid || '').trim().slice(0, 120);
      if (!targetUid || targetUid === uid) {
        res.status(400).json({ error: 'সঠিক সদস্য নির্বাচন করুন।' });
        return;
      }
      const existing = await kvGet<string[]>(`connect.contacts.${uid}`, []);
      const list = Array.isArray(existing) ? existing : [];
      if (!list.includes(targetUid)) {
        list.unshift(targetUid);
        await kvSet(`connect.contacts.${uid}`, list.slice(0, 200), 'Connect Contacts', uid);
      }
      res.json({ ok: true, count: list.length });
    } catch (err) {
      console.error('POST /api/connect/contacts error:', err);
      res.status(500).json({ error: 'কন্টাক্ট যোগ করা যায়নি।' });
    }
  });

  router.delete('/contacts/:targetUid', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const uid = actorUidFromReq(req);
      const targetUid = String(req.params.targetUid || '').trim();
      const existing = await kvGet<string[]>(`connect.contacts.${uid}`, []);
      const next = (Array.isArray(existing) ? existing : []).filter((id) => id !== targetUid);
      await kvSet(`connect.contacts.${uid}`, next, 'Connect Contacts', uid);
      res.json({ ok: true, count: next.length });
    } catch (err) {
      console.error('DELETE /api/connect/contacts/:targetUid error:', err);
      res.status(500).json({ error: 'কন্টাক্ট মুছে ফেলা যায়নি।' });
    }
  });

  // ==================== MEDIA / FILE / VOICE / PDF UPLOAD ====================
  router.post('/upload', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const adminSettings = await getConnectAdminSettings();
      const dataUrl = String(req.body?.dataUrl || '');
      const fileName = String(req.body?.fileName || 'file').replace(/[^a-zA-Z0-9._\-\u0980-\u09FF ]/g, '').slice(0, 120);
      if (!dataUrl) {
        res.status(400).json({ error: 'ফাইল ডেটা পাওয়া যায়নি।' });
        return;
      }
      const saved = parseAndSaveBase64Upload(
        dataUrl,
        req.body?.mimeType,
        CONNECT_UPLOAD_DIR,
        '/uploads/connect',
        adminSettings.maxAttachmentMb * 1024 * 1024,
      );
      res.status(201).json({ ...saved, fileName });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'ফাইল আপলোড ব্যর্থ হয়েছে।' });
    }
  });

  // ==================== ADVANCED CHAT ACTIONS (ZERO-DDL via meta_json) ====================
  router.patch('/chat/messages/:id', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      const body = String(req.body?.body || '').trim().slice(0, 2000);
      if (!Number.isInteger(id) || !body) {
        res.status(400).json({ error: 'সঠিক মেসেজ লিখুন।' });
        return;
      }
      const actorUid = actorUidFromReq(req);
      const [existing] = await db.select().from(chatMessages).where(eq(chatMessages.id, id)).limit(1);
      if (!existing) {
        res.status(404).json({ error: 'মেসেজ পাওয়া যায়নি।' });
        return;
      }
      if (existing.senderUid !== actorUid && !isSuperAdminUser(req.user)) {
        res.status(403).json({ error: 'শুধু নিজের মেসেজ এডিট করা যাবে।' });
        return;
      }
      const nextMeta = {
        ...((existing.metaJson as Record<string, unknown>) || {}),
        edited: true,
        editedAt: new Date().toISOString(),
      };
      const [updated] = await db
        .update(chatMessages)
        .set({ body, metaJson: nextMeta })
        .where(eq(chatMessages.id, id))
        .returning();

      deps.broadcastEvent({ type: 'message:updated', threadId: existing.threadId, message: updated }, existing.threadId);
      res.json({ message: updated });
    } catch (err) {
      console.error('PATCH /api/connect/chat/messages/:id error:', err);
      res.status(500).json({ error: 'মেসেজ এডিট করা যায়নি।' });
    }
  });

  router.delete('/chat/messages/:id', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id)) {
        res.status(400).json({ error: 'সঠিক মেসেজ আইডি নয়।' });
        return;
      }
      const actorUid = actorUidFromReq(req);
      const [existing] = await db.select().from(chatMessages).where(eq(chatMessages.id, id)).limit(1);
      if (!existing) {
        res.status(404).json({ error: 'মেসেজ পাওয়া যায়নি।' });
        return;
      }
      if (existing.senderUid !== actorUid && !isSuperAdminUser(req.user)) {
        res.status(403).json({ error: 'শুধু নিজের মেসেজ মুছে ফেলা যাবে।' });
        return;
      }
      const nextMeta = {
        ...((existing.metaJson as Record<string, unknown>) || {}),
        deleted: true,
        deletedAt: new Date().toISOString(),
      };
      const [updated] = await db
        .update(chatMessages)
        .set({ body: 'এই মেসেজটি মুছে ফেলা হয়েছে', msgType: 'system', metaJson: nextMeta })
        .where(eq(chatMessages.id, id))
        .returning();

      deps.broadcastEvent({ type: 'message:updated', threadId: existing.threadId, message: updated }, existing.threadId);
      res.json({ message: updated });
    } catch (err) {
      console.error('DELETE /api/connect/chat/messages/:id error:', err);
      res.status(500).json({ error: 'মেসেজ মুছে ফেলা যায়নি।' });
    }
  });

  router.post('/chat/messages/:id/react', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      const emoji = String(req.body?.emoji || '').trim().slice(0, 12);
      if (!Number.isInteger(id) || !emoji) {
        res.status(400).json({ error: 'সঠিক রিয়্যাকশন দিন।' });
        return;
      }
      const actorUid = actorUidFromReq(req);
      const [existing] = await db.select().from(chatMessages).where(eq(chatMessages.id, id)).limit(1);
      if (!existing) {
        res.status(404).json({ error: 'মেসেজ পাওয়া যায়নি।' });
        return;
      }
      const meta = { ...((existing.metaJson as Record<string, unknown>) || {}) };
      const reactions = { ...((meta.reactions as Record<string, string[]>) || {}) };
      const list = Array.isArray(reactions[emoji]) ? [...reactions[emoji]] : [];
      if (list.includes(actorUid)) {
        reactions[emoji] = list.filter((u) => u !== actorUid);
        if (reactions[emoji].length === 0) delete reactions[emoji];
      } else {
        reactions[emoji] = [...list, actorUid];
      }
      meta.reactions = reactions;
      const [updated] = await db
        .update(chatMessages)
        .set({ metaJson: meta })
        .where(eq(chatMessages.id, id))
        .returning();

      deps.broadcastEvent({ type: 'message:updated', threadId: existing.threadId, message: updated }, existing.threadId);
      res.json({ message: updated });
    } catch (err) {
      console.error('POST /api/connect/chat/messages/:id/react error:', err);
      res.status(500).json({ error: 'রিয়্যাকশন যোগ করা যায়নি।' });
    }
  });

  router.post('/chat/messages/:id/pin', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      const [existing] = await db.select().from(chatMessages).where(eq(chatMessages.id, id)).limit(1);
      if (!existing) {
        res.status(404).json({ error: 'মেসেজ পাওয়া যায়নি।' });
        return;
      }
      const meta = { ...((existing.metaJson as Record<string, unknown>) || {}) };
      meta.pinned = !Boolean(meta.pinned);
      const [updated] = await db
        .update(chatMessages)
        .set({ metaJson: meta })
        .where(eq(chatMessages.id, id))
        .returning();
      deps.broadcastEvent({ type: 'message:updated', threadId: existing.threadId, message: updated }, existing.threadId);
      res.json({ message: updated });
    } catch (err) {
      console.error('POST /api/connect/chat/messages/:id/pin error:', err);
      res.status(500).json({ error: 'পিন আপডেট করা যায়নি।' });
    }
  });

  router.post('/chat/messages/:id/star', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      const actorUid = actorUidFromReq(req);
      const [existing] = await db.select().from(chatMessages).where(eq(chatMessages.id, id)).limit(1);
      if (!existing) {
        res.status(404).json({ error: 'মেসেজ পাওয়া যায়নি।' });
        return;
      }
      const meta = { ...((existing.metaJson as Record<string, unknown>) || {}) };
      const starredBy = Array.isArray(meta.starredBy) ? [...(meta.starredBy as string[])] : [];
      meta.starredBy = starredBy.includes(actorUid)
        ? starredBy.filter((u) => u !== actorUid)
        : [...starredBy, actorUid];
      const [updated] = await db
        .update(chatMessages)
        .set({ metaJson: meta })
        .where(eq(chatMessages.id, id))
        .returning();
      deps.broadcastEvent({ type: 'message:updated', threadId: existing.threadId, message: updated }, existing.threadId);
      res.json({ message: updated });
    } catch (err) {
      console.error('POST /api/connect/chat/messages/:id/star error:', err);
      res.status(500).json({ error: 'স্টার আপডেট করা যায়নি।' });
    }
  });

  router.post('/chat/messages/:id/forward', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      const targetThreadId = Number(req.body?.targetThreadId);
      if (!Number.isInteger(id) || !Number.isInteger(targetThreadId)) {
        res.status(400).json({ error: 'সঠিক চ্যাট নির্বাচন করুন।' });
        return;
      }
      const actorUid = actorUidFromReq(req);
      const senderName = String(req.user?.name || req.body?.senderName || 'আপনি').slice(0, 60);
      const [source] = await db.select().from(chatMessages).where(eq(chatMessages.id, id)).limit(1);
      if (!source) {
        res.status(404).json({ error: 'মূল মেসেজ পাওয়া যায়নি।' });
        return;
      }
      const srcMeta = (source.metaJson as Record<string, unknown>) || {};
      const [created] = await db
        .insert(chatMessages)
        .values({
          threadId: targetThreadId,
          clientMsgId: `fwd-${crypto.randomUUID()}`,
          senderUid: actorUid,
          senderName,
          msgType: source.msgType,
          body: source.body,
          metaJson: { ...srcMeta, forwarded: true, forwardedFrom: source.senderName },
          status: 'delivered',
        })
        .returning();

      await db
        .update(chatThreads)
        .set({ lastMessageText: `ফরওয়ার্ড: ${source.body}`.slice(0, 120), lastMessageAt: new Date() })
        .where(eq(chatThreads.id, targetThreadId));

      deps.broadcastEvent({ type: 'message:new', threadId: targetThreadId, message: created }, targetThreadId);
      res.status(201).json({ message: created });
    } catch (err) {
      console.error('POST /api/connect/chat/messages/:id/forward error:', err);
      res.status(500).json({ error: 'মেসেজ ফরওয়ার্ড করা যায়নি।' });
    }
  });

  router.post('/chat/threads/:id/read', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const threadId = Number(req.params.id);
      if (!Number.isInteger(threadId)) {
        res.status(400).json({ error: 'সঠিক চ্যাট আইডি নয়।' });
        return;
      }
      const readerUid = actorUidFromReq(req);
      await db
        .update(chatMessages)
        .set({ status: 'read' })
        .where(
          and(
            eq(chatMessages.threadId, threadId),
            ne(chatMessages.senderUid, readerUid),
            ne(chatMessages.status, 'read'),
          ),
        );
      deps.broadcastEvent({ type: 'messages:read', threadId, readerUid }, threadId);
      res.json({ ok: true });
    } catch (err) {
      console.error('POST /api/connect/chat/threads/:id/read error:', err);
      res.status(500).json({ error: 'রিড স্ট্যাটাস আপডেট করা যায়নি।' });
    }
  });

  router.get('/chat/threads/:id/search', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const threadId = Number(req.params.id);
      const q = String(req.query.q || '').trim().slice(0, 100);
      if (!Number.isInteger(threadId) || !q) {
        res.json({ messages: [] });
        return;
      }
      const rows = await db
        .select()
        .from(chatMessages)
        .where(and(eq(chatMessages.threadId, threadId), ilike(chatMessages.body, `%${q}%`)))
        .orderBy(desc(chatMessages.createdAt))
        .limit(50);
      res.json({ messages: rows });
    } catch (err) {
      console.error('GET /api/connect/chat/threads/:id/search error:', err);
      res.status(500).json({ error: 'মেসেজ সার্চ করা যায়নি।' });
    }
  });

  return router;
}
