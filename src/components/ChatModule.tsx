import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  CheckCheck,
  Copy,
  CreditCard,
  Edit3,
  Eye,
  EyeOff,
  FileText,
  Film,
  Forward,
  Image as ImageIcon,
  Lock,
  MapPin,
  MessageCircle,
  Mic,
  Paperclip,
  Phone,
  PhoneCall,
  Pin,
  Plus,
  QrCode,
  Reply,
  Search,
  Send,
  Settings,
  ShoppingBag,
  Smile,
  Square,
  Star,
  Trash2,
  UserPlus,
  UserSearch,
  Users,
  Video,
  X,
} from 'lucide-react';
import type {
  CallLogDTO,
  ChatMessageDTO,
  ChatStatusDTO,
  ChatThreadDTO,
  ProductDTO,
} from '../data/services.ts';
import { auth, optionalAuthFetch } from '../lib/firebase.ts';
import {
  DEFAULT_CHAT_DISPLAY_NAME,
  getChatTheme,
  type ChatPublicConfig,
} from '../lib/chatThemes.ts';
import { ringtoneEngine, type RingtoneDef } from '../lib/ringtoneEngine.ts';
import {
  PrachinConnectCallOverlay,
  type ActiveCallSession,
  type WaitingCallNotice,
} from './connect/PrachinConnectCallOverlay.tsx';
import {
  PrachinConnectPanel,
  type ConnectPrefs,
  type ConnectPublicProfile,
} from './connect/PrachinConnectPanel.tsx';

interface ChatModuleProps {
  threads: ChatThreadDTO[];
  setThreads: React.Dispatch<React.SetStateAction<ChatThreadDTO[]>>;
  statuses: ChatStatusDTO[];
  setStatuses: React.Dispatch<React.SetStateAction<ChatStatusDTO[]>>;
  calls: CallLogDTO[];
  setCalls: React.Dispatch<React.SetStateAction<CallLogDTO[]>>;
  products: ProductDTO[];
  actorUid: string;
  actorName: string;
  guestId: string;
  initialSubTab?: 'chats' | 'status' | 'calls' | 'groups';
  pendingAutoMessage?: string | null;
  preferredThreadTitle?: string | null;
  onConsumeAutoMessage?: () => void;
  onOpenProductOrder?: (product: ProductDTO) => void;
  onStartCallType?: 'audio' | 'video' | null;
  onConsumeCallType?: () => void;
  chatConfig?: ChatPublicConfig | null;
}

const QUICK_EMOJIS = ['👍', '❤️', '😊', '🙏', '✅', '🎉', '📦', '💰', '📞', '🤝', '🌿', '🔥'];
const REACTION_EMOJIS = ['👍', '❤️', '😂', '😮', '🙏', '✅'];
const QUICK_GIFS = [
  { label: 'ধন্যবাদ', emoji: '🙏✨', tone: 'from-emerald-500 to-teal-600' },
  { label: 'স্বাগতম', emoji: '👋🌿', tone: 'from-sky-500 to-indigo-600' },
  { label: 'অর্ডার কনফার্মড', emoji: '📦✅', tone: 'from-amber-500 to-orange-600' },
  { label: 'শুভ সকাল', emoji: '☀️🌸', tone: 'from-rose-500 to-pink-600' },
];
const DEFAULT_PREFS: ConnectPrefs = {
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

export function ChatModule({
  threads,
  setThreads,
  statuses,
  setStatuses,
  calls,
  setCalls,
  products,
  actorUid,
  actorName,
  guestId,
  initialSubTab = 'chats',
  pendingAutoMessage,
  preferredThreadTitle,
  onConsumeAutoMessage,
  onOpenProductOrder,
  onStartCallType,
  onConsumeCallType,
  chatConfig,
}: ChatModuleProps) {
  const theme = getChatTheme(chatConfig?.chatThemeId);
  const brandName = (chatConfig?.chatDisplayName || '').trim() || DEFAULT_CHAT_DISPLAY_NAME;
  const brandLogo = (chatConfig?.chatLogoUrl || '').trim();
  const [subTab, setSubTab] = useState<'chats' | 'status' | 'calls' | 'groups'>(initialSubTab);
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<number | null>(threads[0]?.id ?? null);
  const [mobileShowPane, setMobileShowPane] = useState(false);
  const [messages, setMessages] = useState<ChatMessageDTO[]>([]);
  const [loadingMsgs, setLoadingMsgs] = useState(false);
  const [draft, setDraft] = useState('');
  const [replyTo, setReplyTo] = useState<ChatMessageDTO | null>(null);
  const [showEmoji, setShowEmoji] = useState(false);
  const [showAttach, setShowAttach] = useState(false);
  const [showNewThread, setShowNewThread] = useState(false);
  const [newThreadTitle, setNewThreadTitle] = useState('');
  const [newThreadType, setNewThreadType] = useState<'group' | 'channel' | 'direct'>('group');
  const [newStatusText, setNewStatusText] = useState('');
  const [newStatusColor, setNewStatusColor] = useState('#0f766e');
  const [onlineCount, setOnlineCount] = useState(1);
  const [typingUser, setTypingUser] = useState<string | null>(null);
  const [recording, setRecording] = useState(false);
  const [recordSecs, setRecordSecs] = useState(0);
  const [voiceTyping, setVoiceTyping] = useState(false);
  const [wsConnected, setWsConnected] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [toastMsg, setToastMsg] = useState('');

  // Prachin Connect states
  const [connectOpen, setConnectOpen] = useState(false);
  const [connectTab, setConnectTab] = useState<'search' | 'contacts' | 'settings'>('search');
  const [ringtones, setRingtones] = useState<RingtoneDef[]>([]);
  const [connectPrefs, setConnectPrefs] = useState<ConnectPrefs>(DEFAULT_PREFS);
  const [myIdentity, setMyIdentity] = useState<{
    displayName: string;
    companyUserId?: string;
    digitalCommNumber?: string;
    qrToken?: string;
  }>({ displayName: actorName });
  const [onlineUids, setOnlineUids] = useState<Set<string>>(new Set());

  // Real WebRTC Call states
  const [callSession, setCallSession] = useState<ActiveCallSession | null>(null);
  const [waitingCall, setWaitingCall] = useState<WaitingCallNotice | null>(null);
  const [incomingOfferSdp, setIncomingOfferSdp] = useState<RTCSessionDescriptionInit | null>(null);
  const [incomingAnswerSdp, setIncomingAnswerSdp] = useState<RTCSessionDescriptionInit | null>(null);
  const [incomingIceQueue, setIncomingIceQueue] = useState<RTCIceCandidateInit[]>([]);

  // Advanced Chat Feature states (24 features)
  const [editingMsg, setEditingMsg] = useState<ChatMessageDTO | null>(null);
  const [forwardingMsg, setForwardingMsg] = useState<ChatMessageDTO | null>(null);
  const [activeActionMsgId, setActiveActionMsgId] = useState<number | null>(null);
  const [showGifPicker, setShowGifPicker] = useState(false);
  const [showThreadSearch, setShowThreadSearch] = useState(false);
  const [threadSearchQ, setThreadSearchQ] = useState('');
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [chatDisabledNotice, setChatDisabledNotice] = useState('');
  const [showProductPicker, setShowProductPicker] = useState(false);
  const [productPickerQ, setProductPickerQ] = useState('');

  const [showDirectory, setShowDirectory] = useState(false);
  const [dirQuery, setDirQuery] = useState('');
  const [dirMembers, setDirMembers] = useState<
    Array<{
      uid: string;
      displayName: string;
      companyUserId: string;
      digitalCommNumber: string;
      qrToken: string;
      kycStatus: string;
      avatarColor: string;
      hierarchyTier: string;
      division: string;
      district: string;
      personalPhoneHidden: boolean;
      canMessage: boolean;
      blockReason: string;
    }>
  >([]);
  const [dirLoading, setDirLoading] = useState(false);
  const [dirError, setDirError] = useState('');
  const [dirBusyUid, setDirBusyUid] = useState('');

  const wsRef = useRef<WebSocket | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const mediaInputRef = useRef<HTMLInputElement | null>(null);
  const docInputRef = useRef<HTMLInputElement | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const recordChunksRef = useRef<Blob[]>([]);
  const recordTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const typingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const callSessionRef = useRef<ActiveCallSession | null>(null);
  const ringtonesRef = useRef<RingtoneDef[]>([]);
  const prefsRef = useRef<ConnectPrefs>(DEFAULT_PREFS);

  useEffect(() => {
    callSessionRef.current = callSession;
  }, [callSession]);
  useEffect(() => {
    ringtonesRef.current = ringtones;
  }, [ringtones]);
  useEffect(() => {
    prefsRef.current = connectPrefs;
  }, [connectPrefs]);

  const connectFetch = (path: string, init: RequestInit = {}) =>
    optionalAuthFetch(path, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        'x-guest-id': guestId,
        ...(init.headers || {}),
      },
    });

  // Load ringtone library, user prefs, and register device heartbeat
  useEffect(() => {
    const handleGateCheck = async (res: Response) => {
      const d = await res.json().catch(() => ({}));
      if (res.status === 403 && d?.code === 'CHAT_DISABLED') {
        setChatDisabledNotice(
          d.error || 'চ্যাট বর্তমানে বন্ধ (প্রাইভেট) রয়েছে। কেবল অনুমোদিত সুপার অ্যাডমিন ও টেস্টাররাই ব্যবহার করতে পারবেন।',
        );
        return null;
      }
      return d;
    };

    connectFetch('/api/connect/ringtones')
      .then(handleGateCheck)
      .then((d) => {
        if (d && Array.isArray(d.ringtones)) setRingtones(d.ringtones);
      })
      .catch(() => {});

    connectFetch('/api/connect/me')
      .then(handleGateCheck)
      .then((d) => {
        if (!d) return;
        if (d.prefs) setConnectPrefs({ ...DEFAULT_PREFS, ...d.prefs });
        if (d.identity) setMyIdentity(d.identity);
      })
      .catch(() => {});

    const storedDevId =
      localStorage.getItem('prachin_connect_device_id') ||
      `dev-${Math.random().toString(36).slice(2, 10)}`;
    localStorage.setItem('prachin_connect_device_id', storedDevId);
    connectFetch('/api/connect/devices/heartbeat', {
      method: 'POST',
      body: JSON.stringify({
        deviceId: storedDevId,
        label: /Mobi|Android/i.test(navigator.userAgent) ? 'মোবাইল ব্রাউজার' : 'ডেস্কটপ ব্রাউজার',
        platform: navigator.platform || 'Web',
      }),
    }).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [actorUid]);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => setToastMsg(''), 2500);
  };

  const selectedThread = useMemo(
    () => threads.find((t) => t.id === selectedId) ?? null,
    [threads, selectedId],
  );

  useEffect(() => {
    setSubTab(initialSubTab);
  }, [initialSubTab]);

  useEffect(() => {
    if (!selectedId && threads.length > 0) {
      setSelectedId(threads[0].id);
    }
  }, [threads, selectedId]);

  // WebSocket connection for real-time Chat, typing, presence & call signaling
  useEffect(() => {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const url = `${protocol}//${window.location.host}/ws`;
    let socket: WebSocket | null = null;
    let closedByUs = false;

    const connect = () => {
      try {
        socket = new WebSocket(url);
        wsRef.current = socket;

        socket.onopen = async () => {
          setWsConnected(true);
          const idToken = await auth.currentUser?.getIdToken().catch(() => undefined);
          socket?.send(
            JSON.stringify({
              type: 'hello',
              userUid: actorUid,
              displayName: actorName,
              idToken,
            }),
          );
          if (selectedId) {
            socket?.send(JSON.stringify({ type: 'thread:join', threadId: selectedId }));
          }
        };

        socket.onmessage = (ev) => {
          try {
            const payload = JSON.parse(ev.data);
            if (payload.type === 'chat:disabled') {
              setWsConnected(false);
              setChatDisabledNotice(
                payload.message || 'চ্যাট বর্তমানে বন্ধ (প্রাইভেট) রয়েছে। কেবল অনুমোদিত সুপার অ্যাডমিন ও টেস্টাররাই ব্যবহার করতে পারবেন।',
              );
              return;
            }
            if (payload.type === 'presence:update') {
              setChatDisabledNotice('');
              setOnlineCount(Number(payload.onlineCount) || 1);
              if (Array.isArray(payload.onlineUids)) {
                setOnlineUids(new Set(payload.onlineUids));
              }
            } else if (payload.type === 'message:new' && payload.message) {
              const incoming = payload.message as ChatMessageDTO;
              if (incoming.senderUid !== actorUid) {
                ringtoneEngine.playMessageAlert(ringtonesRef.current, prefsRef.current);
              }
              setThreads((prev) =>
                prev
                  .map((t) =>
                    t.id === incoming.threadId
                      ? {
                          ...t,
                          lastMessageText:
                            incoming.msgType === 'audio'
                              ? 'ভয়েস মেসেজ'
                              : incoming.msgType === 'image'
                                ? 'ছবি পাঠানো হয়েছে'
                                : incoming.msgType === 'video'
                                  ? 'ভিডিও পাঠানো হয়েছে'
                                  : incoming.msgType === 'pdf'
                                    ? `PDF: ${incoming.body}`
                                    : incoming.body,
                          lastMessageAt: incoming.createdAt,
                        }
                      : t,
                  )
                  .sort((a, b) => {
                    if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
                    return new Date(b.lastMessageAt).getTime() - new Date(a.lastMessageAt).getTime();
                  }),
              );
              if (incoming.threadId === selectedId) {
                setMessages((prev) =>
                  prev.some(
                    (m) => m.id === incoming.id || m.clientMsgId === incoming.clientMsgId,
                  )
                    ? prev
                    : [...prev, incoming],
                );
                if (incoming.senderUid !== actorUid) {
                  void connectFetch(`/api/connect/chat/threads/${selectedId}/read`, { method: 'POST' }).catch(() => {});
                }
              }
            } else if (payload.type === 'message:updated' && payload.message) {
              const upd = payload.message as ChatMessageDTO;
              if (upd.threadId === selectedId) {
                setMessages((prev) => prev.map((m) => (m.id === upd.id ? upd : m)));
              }
            } else if (payload.type === 'messages:read' && payload.threadId === selectedId) {
              if (payload.readerUid !== actorUid) {
                setMessages((prev) =>
                  prev.map((m) => (m.senderUid === actorUid ? { ...m, status: 'read' } : m)),
                );
              }
            } else if (payload.type === 'thread:created' && payload.thread) {
              const th = payload.thread as ChatThreadDTO;
              setThreads((prev) => (prev.some((t) => t.id === th.id) ? prev : [th, ...prev]));
            } else if (payload.type === 'status:new' && payload.status) {
              const st = payload.status as ChatStatusDTO;
              setStatuses((prev) => (prev.some((s) => s.id === st.id) ? prev : [st, ...prev]));
            } else if (payload.type === 'call:logged' && payload.call) {
              const c = payload.call as CallLogDTO;
              setCalls((prev) => (prev.some((x) => x.id === c.id) ? prev : [c, ...prev]));
            } else if (payload.type === 'typing:update') {
              if (payload.threadId === selectedId && payload.userUid !== actorUid) {
                setTypingUser(payload.isTyping ? payload.displayName : null);
              }
            } else if (payload.type === 'call:invite' && payload.fromUid !== actorUid) {
              if (callSessionRef.current) {
                setWaitingCall({
                  callId: String(payload.callId || Date.now()),
                  fromUid: String(payload.fromUid || ''),
                  fromName: String(payload.fromName || 'কলকারী'),
                  callType: payload.callType === 'video' ? 'video' : 'audio',
                });
              } else {
                setIncomingOfferSdp(null);
                setIncomingAnswerSdp(null);
                setIncomingIceQueue([]);
                setCallSession({
                  callId: String(payload.callId || Date.now()),
                  direction: 'incoming',
                  callType: payload.callType === 'video' ? 'video' : 'audio',
                  peerUid: String(payload.fromUid || ''),
                  peerName: String(payload.fromName || 'প্রাচীন ৩৬০ সদস্য'),
                  peerPrachinId: payload.fromPrachinId ? String(payload.fromPrachinId) : undefined,
                  threadId: typeof payload.threadId === 'number' ? payload.threadId : null,
                  status: 'ringing',
                });
              }
            } else if (payload.type === 'call:accept') {
              setCallSession((prev) =>
                prev && (!payload.callId || prev.callId === payload.callId)
                  ? { ...prev, status: 'connecting' }
                  : prev,
              );
            } else if (payload.type === 'call:reject' || payload.type === 'call:end') {
              setCallSession((prev) =>
                prev && (!payload.callId || prev.callId === payload.callId) ? null : prev,
              );
              setWaitingCall(null);
              if (payload.type === 'call:reject') showToast('কলটি প্রত্যাখ্যান করা হয়েছে।');
            } else if (payload.type === 'call:unreachable') {
              setCallSession((prev) =>
                prev && (!payload.callId || prev.callId === payload.callId)
                  ? { ...prev, status: 'unreachable' }
                  : prev,
              );
              window.setTimeout(() => setCallSession(null), 2500);
            } else if (payload.type === 'call:offer' && payload.sdp) {
              setIncomingOfferSdp(payload.sdp as RTCSessionDescriptionInit);
            } else if (payload.type === 'call:answer' && payload.sdp) {
              setIncomingAnswerSdp(payload.sdp as RTCSessionDescriptionInit);
              setCallSession((prev) => (prev ? { ...prev, status: 'connected' } : prev));
            } else if (payload.type === 'call:ice' && payload.candidate) {
              setIncomingIceQueue((q) => [...q, payload.candidate as RTCIceCandidateInit]);
            }
          } catch {
            // ignore bad frame
          }
        };

        socket.onclose = () => {
          setWsConnected(false);
          if (!closedByUs) {
            setTimeout(connect, 2500);
          }
        };

        socket.onerror = () => {
          setWsConnected(false);
        };
      } catch {
        setWsConnected(false);
      }
    };

    connect();
    return () => {
      closedByUs = true;
      socket?.close();
    };
  }, [actorUid, actorName, selectedId, setThreads, setStatuses]);

  // Load messages when thread changes
  useEffect(() => {
    if (!selectedId) return;
    let cancelled = false;
    setLoadingMsgs(true);
    setErrorMsg('');
    fetch(`/api/chat/threads/${selectedId}/messages`)
      .then((r) => r.json())
      .then((data) => {
        if (!cancelled) {
          setMessages(Array.isArray(data.messages) ? data.messages : []);
          void connectFetch(`/api/connect/chat/threads/${selectedId}/read`, { method: 'POST' }).catch(() => {});
        }
      })
      .catch(() => {
        if (!cancelled) setErrorMsg('মেসেজ লোড করা যায়নি।');
      })
      .finally(() => {
        if (!cancelled) setLoadingMsgs(false);
      });
    wsRef.current?.readyState === WebSocket.OPEN &&
      wsRef.current.send(JSON.stringify({ type: 'thread:join', threadId: selectedId }));
    return () => {
      cancelled = true;
    };
  }, [selectedId]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  // Select target vendor/shop thread when opened from Marketplace or Service Grid
  useEffect(() => {
    if (!preferredThreadTitle || threads.length === 0) return;
    const needle = preferredThreadTitle.trim().toLowerCase();
    const match = threads.find(
      (t) =>
        t.title.trim().toLowerCase() === needle ||
        t.title.toLowerCase().includes(needle) ||
        t.slug.toLowerCase().includes(needle.replace(/\s+/g, '-')),
    );
    if (match) {
      setSelectedId(match.id);
      setSubTab('chats');
      setMobileShowPane(true);
    }
  }, [preferredThreadTitle, threads]);

  // Auto-send message from Health Serial / vendor chat links
  useEffect(() => {
    if (pendingAutoMessage && selectedId) {
      sendMessage('text', pendingAutoMessage);
      onConsumeAutoMessage?.();
      setMobileShowPane(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingAutoMessage, selectedId]);

  // Auto-start call if triggered from service grid
  useEffect(() => {
    if (onStartCallType && selectedThread) {
      startCall(onStartCallType, selectedThread.title, selectedThread.id);
      onConsumeCallType?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onStartCallType]);

  const sendMessage = async (
    msgType: string,
    body: string,
    metaJson: Record<string, unknown> = {},
  ) => {
    if (!selectedId) return;
    if (msgType === 'text' && !body.trim()) return;

    // Handle Edit mode cleanly
    if (editingMsg && msgType === 'text') {
      const targetId = editingMsg.id;
      const nextText = body.trim();
      setEditingMsg(null);
      setDraft('');
      try {
        const resp = await connectFetch(`/api/connect/chat/messages/${targetId}`, {
          method: 'PATCH',
          body: JSON.stringify({ body: nextText }),
        });
        const data = await resp.json();
        if (resp.ok && data.message) {
          setMessages((prev) => prev.map((m) => (m.id === targetId ? data.message : m)));
          showToast('মেসেজ এডিট করা হয়েছে।');
        } else {
          setErrorMsg(data.error || 'মেসেজ এডিট করা যায়নি।');
        }
      } catch {
        setErrorMsg('মেসেজ এডিট করা যায়নি।');
      }
      return;
    }

    const clientMsgId = `c-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

    const optimistic: ChatMessageDTO = {
      id: -Date.now(),
      threadId: selectedId,
      clientMsgId,
      senderUid: actorUid,
      senderName: actorName,
      msgType,
      body: body.trim(),
      metaJson,
      replyToId: replyTo?.id ?? null,
      replySnippet: replyTo ? `${replyTo.senderName}: ${replyTo.body.slice(0, 60)}` : '',
      status: 'sent',
      createdAt: new Date().toISOString(),
    };

    setMessages((prev) => [...prev, optimistic]);
    setDraft('');
    setReplyTo(null);
    setShowEmoji(false);
    setShowGifPicker(false);
    setShowAttach(false);

    try {
      const resp = await optionalAuthFetch(`/api/chat/threads/${selectedId}/messages`, {
        method: 'POST',
        headers: { 'x-guest-id': guestId },
        body: JSON.stringify({
          guestId,
          senderName: actorName,
          msgType,
          body: body.trim(),
          metaJson,
          replyToId: optimistic.replyToId,
          replySnippet: optimistic.replySnippet,
          clientMsgId,
        }),
      });
      const data = await resp.json();
      if (resp.ok && data.message) {
        setMessages((prev) =>
          prev.map((m) => (m.clientMsgId === clientMsgId ? (data.message as ChatMessageDTO) : m)),
        );
      } else {
        setErrorMsg(data.error || 'মেসেজ পাঠানো যায়নি।');
        setMessages((prev) => prev.filter((m) => m.clientMsgId !== clientMsgId));
      }
    } catch {
      setErrorMsg('নেটওয়ার্ক সমস্যা: মেসেজ পাঠানো যায়নি।');
      setMessages((prev) => prev.filter((m) => m.clientMsgId !== clientMsgId));
    }
  };

  const handleTyping = (val: string) => {
    setDraft(val);
    if (wsRef.current?.readyState === WebSocket.OPEN && selectedId) {
      wsRef.current.send(
        JSON.stringify({ type: 'typing:update', threadId: selectedId, isTyping: true }),
      );
      if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
      typingTimerRef.current = setTimeout(() => {
        wsRef.current?.readyState === WebSocket.OPEN &&
          wsRef.current.send(
            JSON.stringify({ type: 'typing:update', threadId: selectedId, isTyping: false }),
          );
      }, 1200);
    }
  };

  const handleFileUpload = async (file: File, forcedType?: string) => {
    if (file.size > 15 * 1024 * 1024) {
      setErrorMsg('ফাইলের আকার সর্বোচ্চ ১৫MB হতে পারে।');
      return;
    }
    setUploadingMedia(true);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('read failed'));
        reader.readAsDataURL(file);
      });
      const resp = await connectFetch('/api/connect/upload', {
        method: 'POST',
        body: JSON.stringify({ dataUrl, mimeType: file.type, fileName: file.name }),
      });
      const data = await resp.json();
      if (!resp.ok || !data.url) {
        setErrorMsg(data.error || 'ফাইল আপলোড করা যায়নি।');
        return;
      }
      const kind = forcedType || data.kind || 'file';
      await sendMessage(kind, file.name, {
        url: data.url,
        fileName: file.name,
        mime: data.mime,
        size: data.size,
      });
    } catch {
      setErrorMsg('ফাইল আপলোড ব্যর্থ হয়েছে।');
    } finally {
      setUploadingMedia(false);
    }
  };

  const handleImagePick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    void handleFileUpload(file, file.type.startsWith('video/') ? 'video' : 'image');
    e.target.value = '';
  };

  const handleDocPick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const kind =
      file.type === 'application/pdf'
        ? 'pdf'
        : file.type.startsWith('audio/')
          ? 'audio'
          : 'file';
    void handleFileUpload(file, kind);
    e.target.value = '';
  };

  const handleVoiceTyping = () => {
    const SpeechRec =
      (window as unknown as { SpeechRecognition?: new () => unknown; webkitSpeechRecognition?: new () => unknown })
        .SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => unknown }).webkitSpeechRecognition;
    if (!SpeechRec) {
      setErrorMsg('এই ব্রাউজারে বাংলা ভয়েস টাইপিং সমর্থিত নয়। ভয়েস নোট ব্যবহার করুন।');
      return;
    }
    try {
      const rec = new SpeechRec() as {
        lang: string;
        interimResults: boolean;
        onresult: (ev: { results: ArrayLike<{ 0: { transcript: string } }> }) => void;
        onerror: () => void;
        onend: () => void;
        start: () => void;
      };
      rec.lang = 'bn-BD';
      rec.interimResults = false;
      setVoiceTyping(true);
      rec.onresult = (ev) => {
        const text = ev.results?.[0]?.[0]?.transcript || '';
        if (text) setDraft((d) => (d ? `${d} ${text}` : text));
      };
      rec.onerror = () => setVoiceTyping(false);
      rec.onend = () => setVoiceTyping(false);
      rec.start();
    } catch {
      setVoiceTyping(false);
    }
  };

  const handleMessageAction = async (
    action: 'copy' | 'delete' | 'react' | 'pin' | 'star' | 'edit' | 'forward',
    msg: ChatMessageDTO,
    extra?: string,
  ) => {
    setActiveActionMsgId(null);
    if (action === 'copy') {
      try {
        await navigator.clipboard.writeText(msg.body);
        showToast('কপি করা হয়েছে।');
      } catch {
        showToast('কপি করা যায়নি।');
      }
      return;
    }
    if (action === 'edit') {
      setEditingMsg(msg);
      setDraft(msg.body);
      return;
    }
    if (action === 'forward') {
      setForwardingMsg(msg);
      return;
    }
    if (msg.id < 0) return;
    try {
      if (action === 'delete') {
        const r = await connectFetch(`/api/connect/chat/messages/${msg.id}`, { method: 'DELETE' });
        const d = await r.json();
        if (r.ok && d.message) setMessages((prev) => prev.map((m) => (m.id === msg.id ? d.message : m)));
        else setErrorMsg(d.error || 'মেসেজ মুছে ফেলা যায়নি।');
      } else if (action === 'react' && extra) {
        const r = await connectFetch(`/api/connect/chat/messages/${msg.id}/react`, {
          method: 'POST',
          body: JSON.stringify({ emoji: extra }),
        });
        const d = await r.json();
        if (r.ok && d.message) setMessages((prev) => prev.map((m) => (m.id === msg.id ? d.message : m)));
      } else if (action === 'pin') {
        const r = await connectFetch(`/api/connect/chat/messages/${msg.id}/pin`, { method: 'POST' });
        const d = await r.json();
        if (r.ok && d.message) setMessages((prev) => prev.map((m) => (m.id === msg.id ? d.message : m)));
      } else if (action === 'star') {
        const r = await connectFetch(`/api/connect/chat/messages/${msg.id}/star`, { method: 'POST' });
        const d = await r.json();
        if (r.ok && d.message) setMessages((prev) => prev.map((m) => (m.id === msg.id ? d.message : m)));
      }
    } catch {
      setErrorMsg('কাজটি সম্পন্ন করা যায়নি।');
    }
  };

  const handleForwardSubmit = async (targetThreadId: number) => {
    if (!forwardingMsg) return;
    const msgId = forwardingMsg.id;
    setForwardingMsg(null);
    try {
      const r = await connectFetch(`/api/connect/chat/messages/${msgId}/forward`, {
        method: 'POST',
        body: JSON.stringify({ targetThreadId, senderName: actorName }),
      });
      if (r.ok) showToast('মেসেজ ফরওয়ার্ড হয়েছে।');
    } catch {
      setErrorMsg('ফরওয়ার্ড ব্যর্থ হয়েছে।');
    }
  };

  const handleToggleRecording = async () => {
    if (recording) {
      recorderRef.current?.stop();
      setRecording(false);
      if (recordTimerRef.current) clearInterval(recordTimerRef.current);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mr = new MediaRecorder(stream);
      recordChunksRef.current = [];
      setRecordSecs(0);
      mr.ondataavailable = (ev) => {
        if (ev.data.size > 0) recordChunksRef.current.push(ev.data);
      };
      mr.onstop = () => {
        stream.getTracks().forEach((tr) => tr.stop());
        const blob = new Blob(recordChunksRef.current, { type: 'audio/webm' });
        const reader = new FileReader();
        reader.onload = () => {
          const dataUrl = String(reader.result || '');
          sendMessage('audio', `ভয়েস নোট (${recordSecs || 1}s)`, { dataUrl });
        };
        reader.readAsDataURL(blob);
      };
      recorderRef.current = mr;
      mr.start();
      setRecording(true);
      recordTimerRef.current = setInterval(() => setRecordSecs((s) => s + 1), 1000);
    } catch {
      // Friendly fallback notice if mic unavailable in sandbox/browser
      setErrorMsg('মাইক্রোফোন অনুমতি পাওয়া যায়নি। টেক্সট বা ফাইল পাঠিয়ে চেষ্টা করুন।');
    }
  };

  const handleShareLocation = () => {
    if (!navigator.geolocation) {
      sendMessage('location', 'ঢাকা, বাংলাদেশ (ডেমো লোকেশন)', { lat: 23.8103, lng: 90.4125 });
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        sendMessage(
          'location',
          `${pos.coords.latitude.toFixed(4)}, ${pos.coords.longitude.toFixed(4)}`,
          { lat: pos.coords.latitude, lng: pos.coords.longitude },
        );
      },
      () => {
        sendMessage('location', 'ঢাকা, বাংলাদেশ (ডেমো লোকেশন)', { lat: 23.8103, lng: 90.4125 });
      },
      { timeout: 4000 },
    );
  };

  const handleCreateThread = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newThreadTitle.trim()) return;
    try {
      const resp = await optionalAuthFetch('/api/chat/threads', {
        method: 'POST',
        headers: { 'x-guest-id': guestId },
        body: JSON.stringify({
          guestId,
          displayName: actorName,
          title: newThreadTitle.trim(),
          threadType: newThreadType,
          avatarColor: newThreadType === 'channel' ? '#8e1b31' : '#0f766e',
        }),
      });
      const data = await resp.json();
      if (resp.ok && data.thread) {
        setThreads((prev) => [data.thread, ...prev.filter((t) => t.id !== data.thread.id)]);
        setSelectedId(data.thread.id);
        setShowNewThread(false);
        setNewThreadTitle('');
        setSubTab('chats');
        setMobileShowPane(true);
      }
    } catch {
      setErrorMsg('নতুন চ্যাট তৈরি করা যায়নি।');
    }
  };

  const searchDirectory = async (qStr: string) => {
    setDirLoading(true);
    setDirError('');
    try {
      const resp = await optionalAuthFetch(
        `/api/platform/directory/members${qStr.trim() ? `?q=${encodeURIComponent(qStr.trim())}` : ''}`,
      );
      const data = await resp.json();
      if (!resp.ok) {
        setDirError(data.error || 'সদস্য ডিরেক্টরি অনুসন্ধান করা যায়নি (সাইন ইন আবশ্যক)।');
        setDirMembers([]);
        return;
      }
      setDirMembers(Array.isArray(data.members) ? data.members : []);
    } catch {
      setDirError('নেটওয়ার্ক সমস্যা: ডিরেক্টরি লোড করা যায়নি।');
    } finally {
      setDirLoading(false);
    }
  };

  const handleOpenDirectMemberChat = async (memberUid: string) => {
    setDirBusyUid(memberUid);
    setDirError('');
    try {
      const resp = await optionalAuthFetch('/api/chat/direct', {
        method: 'POST',
        body: JSON.stringify({ identifier: memberUid }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        setDirError(data.error || 'সরাসরি চ্যাট শুরু করা যায়নি।');
        return;
      }
      if (data.thread) {
        setThreads((prev) => [data.thread, ...prev.filter((t) => t.id !== data.thread.id)]);
        setSelectedId(data.thread.id);
        setShowDirectory(false);
        setSubTab('chats');
        setMobileShowPane(true);
      }
    } catch {
      setDirError('সরাসরি চ্যাট শুরু করা যায়নি।');
    } finally {
      setDirBusyUid('');
    }
  };

  const handlePostStatus = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newStatusText.trim()) return;
    try {
      const resp = await optionalAuthFetch('/api/chat/statuses', {
        method: 'POST',
        headers: { 'x-guest-id': guestId },
        body: JSON.stringify({
          guestId,
          authorName: actorName,
          content: newStatusText.trim(),
          bgTone: newStatusColor,
        }),
      });
      const data = await resp.json();
      if (resp.ok && data.status) {
        setStatuses((prev) => [data.status, ...prev]);
        setNewStatusText('');
      }
    } catch {
      setErrorMsg('স্ট্যাটাস পোস্ট করা যায়নি।');
    }
  };

  const sendWsSignal = (payload: Record<string, unknown>) => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(payload));
    }
  };

  const startCall = (
    type: 'audio' | 'video',
    calleeName: string,
    threadId: number | null,
    targetUid = '',
    peerPrachinId?: string,
  ) => {
    const callId = `call-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setIncomingOfferSdp(null);
    setIncomingAnswerSdp(null);
    setIncomingIceQueue([]);
    setCallSession({
      callId,
      direction: 'outgoing',
      callType: type,
      peerUid: targetUid,
      peerName: calleeName,
      peerPrachinId,
      threadId,
      status: 'ringing',
    });
    sendWsSignal({
      type: 'call:invite',
      callId,
      targetUid,
      fromPrachinId: myIdentity.companyUserId,
      callType: type,
      threadId,
    });
  };

  const acceptIncomingCall = (session: ActiveCallSession) => {
    setCallSession({ ...session, status: 'connected' });
    sendWsSignal({
      type: 'call:accept',
      callId: session.callId,
      targetUid: session.peerUid,
      callType: session.callType,
      threadId: session.threadId ?? null,
    });
  };

  const rejectIncomingCall = async (session: ActiveCallSession) => {
    setCallSession(null);
    sendWsSignal({
      type: 'call:reject',
      callId: session.callId,
      targetUid: session.peerUid,
      callType: session.callType,
      threadId: session.threadId ?? null,
    });
    try {
      const resp = await optionalAuthFetch('/api/chat/calls', {
        method: 'POST',
        headers: { 'x-guest-id': guestId },
        body: JSON.stringify({
          guestId,
          callerName: session.peerName,
          calleeName: actorName,
          callType: session.callType,
          direction: 'missed',
          status: 'Rejected',
          durationSeconds: 0,
          threadId: session.threadId ?? null,
        }),
      });
      const data = await resp.json();
      if (resp.ok && data.call) setCalls((prev) => [data.call, ...prev]);
    } catch {
      // ignore
    }
  };

  const endCallSession = async (session: ActiveCallSession, durationSeconds: number) => {
    setCallSession(null);
    setWaitingCall(null);
    sendWsSignal({
      type: 'call:end',
      callId: session.callId,
      targetUid: session.peerUid,
      callType: session.callType,
      threadId: session.threadId ?? null,
    });
    try {
      const resp = await optionalAuthFetch('/api/chat/calls', {
        method: 'POST',
        headers: { 'x-guest-id': guestId },
        body: JSON.stringify({
          guestId,
          callerName: session.direction === 'outgoing' ? actorName : session.peerName,
          calleeName: session.direction === 'outgoing' ? session.peerName : actorName,
          callType: session.callType,
          direction: session.direction,
          durationSeconds,
          status: durationSeconds > 0 ? 'Completed' : 'Cancelled',
          threadId: session.threadId ?? null,
        }),
      });
      const data = await resp.json();
      if (resp.ok && data.call) {
        setCalls((prev) => [data.call, ...prev]);
      }
    } catch {
      // ignore call log failure
    }
  };

  const handleConnectStartDirectChat = async (profile: ConnectPublicProfile) => {
    setConnectOpen(false);
    await handleOpenDirectMemberChat(profile.uid);
  };

  const handleConnectStartCall = (profile: ConnectPublicProfile, callType: 'audio' | 'video') => {
    setConnectOpen(false);
    startCall(callType, profile.displayName, selectedId, profile.uid, profile.companyUserId);
  };

  const formatTime = (iso: string) => {
    try {
      return new Date(iso).toLocaleTimeString('bn-BD', { hour: '2-digit', minute: '2-digit' });
    } catch {
      return '';
    }
  };

  const formatDuration = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  const filteredThreads = useMemo(() => {
    const q = search.trim().toLowerCase();
    return threads.filter((t) => {
      if (subTab === 'groups' && t.threadType !== 'group' && t.threadType !== 'channel') return false;
      if (!q) return true;
      return (
        t.title.toLowerCase().includes(q) ||
        t.subtitle.toLowerCase().includes(q) ||
        t.lastMessageText.toLowerCase().includes(q)
      );
    });
  }, [threads, search, subTab]);

  const filteredCatalogProducts = useMemo(() => {
    const q = productPickerQ.trim().toLowerCase();
    const list = products.filter((p) => p.active !== false);
    if (!q) return list.slice(0, 40);
    return list
      .filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          (p.category || '').toLowerCase().includes(q) ||
          (p.slug || '').toLowerCase().includes(q) ||
          String(p.serialNumber || '').includes(q),
      )
      .slice(0, 40);
  }, [products, productPickerQ]);

  return (
    <div className={`relative z-10 w-full rounded-2xl border overflow-hidden shadow-sm flex flex-col h-[calc(100dvh-145px)] min-h-[540px] max-h-[860px] ${theme.shellBg}`}>
      {/* Chat App Header Strip */}
      <div className={`shrink-0 px-3 sm:px-5 py-2.5 sm:py-3 flex flex-wrap items-center justify-between gap-2 z-20 ${theme.headerBg}`}>
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-full bg-white/15 flex items-center justify-center font-bold shrink-0 overflow-hidden">
            {brandLogo ? (
              <img src={brandLogo} alt={brandName} referrerPolicy="no-referrer" className="w-full h-full object-cover" />
            ) : (
              <MessageCircle className="w-5 h-5" />
            )}
          </div>
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-bold leading-tight truncate">{brandName}</h2>
            <p className={`text-[11px] sm:text-xs truncate ${theme.headerSubText}`}>
              {chatDisabledNotice
                ? 'প্রাইভেট মোড — অ্যাক্সেস সীমিত'
                : wsConnected
                  ? `লাইভ সংযুক্ত · ${onlineCount} জন অনলাইনে`
                  : 'পুনরায় সংযোগ হচ্ছে...'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0 overflow-x-auto no-scrollbar max-w-full">
          <button
            type="button"
            onClick={() => {
              setConnectTab('search');
              setConnectOpen(true);
            }}
            className="p-2 rounded-lg bg-white/15 hover:bg-white/25 text-white"
            title="Prachin ID / QR দিয়ে খুঁজুন"
          >
            <QrCode className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => {
              setConnectTab('settings');
              setConnectOpen(true);
            }}
            className="p-2 rounded-lg bg-white/15 hover:bg-white/25 text-white mr-1"
            title="রিংটোন, ফ্ল্যাশ, নাইট মোড ও প্রাইভেসি সেটিংস"
          >
            <Settings className="w-4 h-4" />
          </button>
          <div className="flex items-center gap-1 bg-black/15 p-1 rounded-xl shrink-0">
          {(
            [
              ['chats', 'চ্যাট'],
              ['status', 'স্ট্যাটাস'],
              ['calls', 'কল'],
              ['groups', 'গ্রুপ'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                setSubTab(id);
                setMobileShowPane(false);
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
                subTab === id ? `bg-white ${theme.tabActiveText}` : 'text-white/90 hover:bg-white/10'
              }`}
            >
              {label}
            </button>
          ))}
          </div>
        </div>
      </div>

      {chatDisabledNotice && (
        <div className="bg-amber-50 border-b border-amber-200 px-4 py-2 text-xs font-semibold text-amber-900 flex items-center justify-center gap-2">
          <Lock className="w-4 h-4 shrink-0" />
          <span>{chatDisabledNotice}</span>
        </div>
      )}

      {toastMsg && (
        <div className="bg-emerald-50 border-b border-emerald-200 px-4 py-1.5 text-xs font-semibold text-emerald-800 text-center">
          {toastMsg}
        </div>
      )}

      {errorMsg && (
        <div className="bg-rose-50 border-b border-rose-200 px-4 py-2 text-xs text-rose-800 flex items-center justify-between">
          <span>{errorMsg}</span>
          <button type="button" onClick={() => setErrorMsg('')} className="p-1">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Main Split Workspace */}
      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-[340px_1fr] overflow-hidden">
        {/* Left Sidebar: Threads / Status / Calls */}
        <aside
          className={`min-h-0 h-full border-r flex flex-col overflow-hidden ${theme.sidebarBg} ${theme.sidebarBorder} ${
            mobileShowPane && (subTab === 'chats' || subTab === 'groups') ? 'hidden lg:flex' : 'flex'
          }`}
        >
          {(subTab === 'chats' || subTab === 'groups') && (
            <>
              <div className={`p-3 border-b flex items-center gap-2 shrink-0 ${theme.sidebarBorder}`}>
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="চ্যাট বা গ্রুপ খুঁজুন..."
                    className={`w-full rounded-xl pl-9 pr-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30 ${theme.searchInputBg}`}
                  />
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setShowDirectory(true);
                    void searchDirectory(dirQuery);
                  }}
                  className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 ${theme.accentSoftBtn}`}
                  title="ডিজিটাল নম্বর ও QR দিয়ে সদস্য খুঁজুন"
                >
                  <UserSearch className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setShowNewThread(true)}
                  className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${theme.primaryBtn}`}
                  title="নতুন চ্যাট বা গ্রুপ"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>

              <div className={`flex-1 overflow-y-auto thin-scroll divide-y ${theme.isDark ? 'divide-slate-800' : 'divide-slate-100'}`}>
                {filteredThreads.length === 0 ? (
                  <p className={`p-6 text-sm text-center ${theme.textMuted}`}>কোনো চ্যাট পাওয়া যায়নি।</p>
                ) : (
                  filteredThreads.map((t) => {
                    const active = t.id === selectedId;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => {
                          setSelectedId(t.id);
                          setMobileShowPane(true);
                        }}
                        className={`w-full px-4 py-3 text-left flex items-center gap-3 transition-colors ${
                          active ? theme.sidebarActiveRow : theme.sidebarHoverRow
                        }`}
                      >
                        <div
                          className="w-11 h-11 rounded-full text-white font-bold text-sm flex items-center justify-center shrink-0"
                          style={{ backgroundColor: t.avatarColor || theme.accentHex }}
                        >
                          {t.avatarText || t.title.slice(0, 2)}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-baseline justify-between gap-2">
                            <p className={`text-sm font-semibold truncate ${theme.textPrimary}`}>
                              {t.title}
                            </p>
                            <span className={`text-[11px] font-mono tabular-nums shrink-0 ${theme.textMuted}`}>
                              {formatTime(t.lastMessageAt)}
                            </span>
                          </div>
                          <p className={`text-xs truncate mt-0.5 ${theme.textMuted}`}>
                            {t.lastMessageText || t.subtitle}
                          </p>
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </>
          )}

          {subTab === 'status' && (
            <div className="flex-1 flex flex-col overflow-hidden">
              <form onSubmit={handlePostStatus} className="p-4 border-b border-slate-100 space-y-2.5">
                <label className="block text-xs font-semibold text-slate-600">নতুন স্ট্যাটাস দিন</label>
                <textarea
                  rows={2}
                  value={newStatusText}
                  onChange={(e) => setNewStatusText(e.target.value)}
                  placeholder="আজকের অফার বা আপডেট লিখুন..."
                  className="w-full border border-slate-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#0F766E]/30"
                />
                <div className="flex items-center justify-between">
                  <div className="flex gap-1.5">
                    {['#0f766e', '#8e1b31', '#1d4ed8', '#b45309', '#334155'].map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => setNewStatusColor(c)}
                        className={`w-6 h-6 rounded-full border-2 ${
                          newStatusColor === c ? 'border-slate-900 scale-110' : 'border-transparent'
                        }`}
                        style={{ backgroundColor: c }}
                        aria-label="রং নির্বাচন"
                      />
                    ))}
                  </div>
                  <button
                    type="submit"
                    className={`px-4 py-1.5 rounded-lg text-xs font-semibold ${theme.primaryBtn}`}
                  >
                    পোস্ট করুন
                  </button>
                </div>
              </form>
              <div className="flex-1 overflow-y-auto thin-scroll p-4 space-y-3">
                {statuses.map((st) => (
                  <div
                    key={st.id}
                    className="rounded-xl p-4 text-white space-y-2"
                    style={{ backgroundColor: st.bgTone || theme.accentHex }}
                  >
                    <p className="text-xs font-semibold text-white/90">{st.authorName}</p>
                    <p className="text-sm font-medium leading-relaxed">{st.content}</p>
                    <div className="flex items-center justify-between text-[11px] text-white/80 pt-1">
                      <span className="font-mono tabular-nums">{formatTime(st.createdAt)}</span>
                      <span className="flex items-center gap-1 font-mono tabular-nums">
                        <Eye className="w-3.5 h-3.5" /> {st.viewCount}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {subTab === 'calls' && (
            <div className={`flex-1 overflow-y-auto thin-scroll divide-y ${theme.isDark ? 'divide-slate-800' : 'divide-slate-100'}`}>
              <div className={`p-4 flex items-center justify-between ${theme.isDark ? 'bg-slate-800/70' : 'bg-slate-50'}`}>
                <span className={`text-xs font-semibold ${theme.textMuted}`}>কল ইতিহাস ও দ্রুত কল</span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => startCall('audio', selectedThread?.title || 'প্রাচীন ৩৬০ সাপোর্ট', selectedId)}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1 ${theme.primaryBtn}`}
                  >
                    <Phone className="w-3.5 h-3.5" /> অডিও
                  </button>
                  <button
                    type="button"
                    onClick={() => startCall('video', selectedThread?.title || 'প্রাচীন ৩৬০ সাপোর্ট', selectedId)}
                    className="px-2.5 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold flex items-center gap-1"
                  >
                    <Video className="w-3.5 h-3.5" /> ভিডিও
                  </button>
                </div>
              </div>
              {calls.map((c) => (
                <div key={c.id} className="px-4 py-3 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${theme.accentSoftBtn}`}>
                      {c.callType === 'video' ? (
                        <Video className="w-4 h-4" />
                      ) : (
                        <PhoneCall className="w-4 h-4" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className={`text-sm font-semibold truncate ${theme.textPrimary}`}>{c.calleeName}</p>
                      <p className={`text-xs font-mono tabular-nums ${theme.textMuted}`}>
                        {c.direction === 'incoming' ? 'ইনকামিং' : 'আউটগোয়িং'} · {formatDuration(c.durationSeconds)}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => startCall(c.callType === 'video' ? 'video' : 'audio', c.calleeName, c.threadId)}
                    className={`p-2 rounded-lg ${theme.accentText} ${theme.sidebarHoverRow}`}
                    title="আবার কল করুন"
                  >
                    {c.callType === 'video' ? <Video className="w-4 h-4" /> : <Phone className="w-4 h-4" />}
                  </button>
                </div>
              ))}
            </div>
          )}
        </aside>

        {/* Right Conversation Pane */}
        <section
          className={`min-h-0 h-full flex flex-col overflow-hidden ${theme.paneBg} ${
            !mobileShowPane ? 'hidden lg:flex' : 'flex'
          }`}
        >
          {selectedThread ? (
            <>
              {/* Thread Header */}
              <div className={`border-b px-4 py-3 flex items-center justify-between gap-3 shrink-0 ${theme.threadHeaderBg}`}>
                <div className="flex items-center gap-3 min-w-0">
                  <button
                    type="button"
                    onClick={() => setMobileShowPane(false)}
                    className={`lg:hidden p-2 -ml-2 rounded-lg ${theme.textMuted} ${theme.sidebarHoverRow}`}
                    aria-label="তালিকায় ফিরুন"
                  >
                    <ArrowLeft className="w-5 h-5" />
                  </button>
                  <div
                    className="w-10 h-10 rounded-full text-white font-bold text-sm flex items-center justify-center shrink-0"
                    style={{ backgroundColor: selectedThread.avatarColor || theme.accentHex }}
                  >
                    {selectedThread.avatarText || selectedThread.title.slice(0, 2)}
                  </div>
                  <div className="min-w-0">
                    <h3 className={`text-sm font-bold truncate ${theme.textPrimary}`}>
                      {selectedThread.title}
                    </h3>
                    <p className={`text-xs truncate ${theme.textMuted}`}>
                      {typingUser ? `${typingUser} টাইপ করছেন...` : selectedThread.subtitle}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => setShowThreadSearch((v) => !v)}
                    className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-700 hover:bg-slate-100 transition-colors"
                    title="এই চ্যাটে মেসেজ খুঁজুন"
                  >
                    <Search className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => startCall('audio', selectedThread.title, selectedThread.id)}
                    className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-700 hover:bg-slate-100 transition-colors"
                    title="অডিও কল"
                  >
                    <Phone className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => startCall('video', selectedThread.title, selectedThread.id)}
                    className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-700 hover:bg-slate-100 transition-colors"
                    title="ভিডিও কল"
                  >
                    <Video className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* In-Thread Search Bar */}
              {showThreadSearch && (
                <div className="bg-white border-b border-slate-200 px-4 py-2 flex items-center gap-2">
                  <Search className="w-3.5 h-3.5 text-slate-400" />
                  <input
                    value={threadSearchQ}
                    onChange={(e) => setThreadSearchQ(e.target.value)}
                    placeholder="এই কথোপকথনে মেসেজ খুঁজুন..."
                    className="flex-1 text-xs outline-none"
                  />
                  {threadSearchQ && (
                    <button type="button" onClick={() => setThreadSearchQ('')} className="text-slate-400 hover:text-slate-700">
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              )}

              {/* Pinned Message Banner */}
              {(() => {
                const pinned = [...messages]
                  .reverse()
                  .find((m) => Boolean((m.metaJson as Record<string, unknown>)?.pinned));
                if (!pinned) return null;
                return (
                  <div className="bg-amber-50 border-b border-amber-200 px-4 py-1.5 flex items-center justify-between gap-2 text-xs text-amber-900">
                    <span className="flex items-center gap-1.5 truncate">
                      <Pin className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                      <strong>পিন করা:</strong> {pinned.body}
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleMessageAction('pin', pinned)}
                      className="text-amber-700 hover:underline shrink-0"
                    >
                      আনপিন
                    </button>
                  </div>
                );
              })()}

              {/* Message Feed */}
              <div className="flex-1 min-h-0 overflow-y-auto thin-scroll p-3 sm:p-4 space-y-2.5">
                {loadingMsgs ? (
                  <p className="text-center text-sm text-slate-500 py-8">মেসেজ লোড হচ্ছে...</p>
                ) : messages.length === 0 ? (
                  <p className="text-center text-sm text-slate-600 bg-white/80 rounded-xl px-4 py-3 max-w-xs mx-auto my-8">
                    প্রথম মেসেজ পাঠিয়ে কথোপকথন শুরু করুন।
                  </p>
                ) : (
                  messages
                    .filter((m) =>
                      threadSearchQ.trim()
                        ? m.body.toLowerCase().includes(threadSearchQ.trim().toLowerCase())
                        : true,
                    )
                    .map((m) => {
                    if (m.msgType === 'system') {
                      return (
                        <div key={m.clientMsgId} className="text-center py-1">
                          <span className={`inline-block text-xs px-3 py-1 rounded-lg ${theme.systemPillBg}`}>
                            {m.body}
                          </span>
                        </div>
                      );
                    }
                    const mine = m.senderUid === actorUid;
                    const meta = (m.metaJson || {}) as Record<string, unknown>;
                    const mediaUrl =
                      typeof meta.url === 'string'
                        ? meta.url
                        : typeof meta.dataUrl === 'string'
                          ? meta.dataUrl
                          : '';
                    const reactions = (meta.reactions as Record<string, string[]>) || {};
                    const isStarred =
                      Array.isArray(meta.starredBy) && (meta.starredBy as string[]).includes(actorUid);
                    const isPinned = Boolean(meta.pinned);
                    const isEdited = Boolean(meta.edited);
                    const isForwarded = Boolean(meta.forwarded);
                    return (
                      <div
                        key={m.clientMsgId}
                        className={`flex ${mine ? 'justify-end' : 'justify-start'}`}
                      >
                        <div
                          className={`group relative max-w-[82%] sm:max-w-[70%] rounded-2xl px-3.5 py-2 shadow-xs ${
                            mine
                              ? `${theme.bubbleOut} rounded-tr-xs`
                              : `${theme.bubbleIn} rounded-tl-xs`
                          }`}
                        >
                          {!mine && (
                            <p className={`text-[11px] font-bold mb-0.5 ${theme.senderNameText}`}>
                              {m.senderName}
                            </p>
                          )}

                          {m.replySnippet && (
                            <div className="mb-1.5 px-2.5 py-1 rounded-lg bg-black/5 text-xs text-slate-600 truncate">
                              {m.replySnippet}
                            </div>
                          )}

                          {isForwarded && (
                            <p className="text-[10px] italic text-slate-500 mb-0.5 flex items-center gap-1">
                              <Forward className="w-3 h-3" /> ফরওয়ার্ডকৃত মেসেজ
                            </p>
                          )}

                          {m.msgType === 'image' && mediaUrl && (
                            <img
                              src={mediaUrl}
                              alt={m.body}
                              referrerPolicy="no-referrer"
                              className="rounded-xl max-h-60 object-cover mb-1.5"
                            />
                          )}

                          {m.msgType === 'video' && mediaUrl ? (
                            <div className="space-y-1">
                              <video controls src={mediaUrl} className="rounded-xl max-h-64 max-w-[280px]" />
                              <p className="text-xs text-slate-600">{m.body}</p>
                            </div>
                          ) : m.msgType === 'audio' && mediaUrl ? (
                            <div className="space-y-1">
                              <audio controls src={mediaUrl} className="h-9 max-w-[240px]" />
                              <p className="text-xs text-slate-600">{m.body}</p>
                            </div>
                          ) : (m.msgType === 'pdf' || m.msgType === 'file') && mediaUrl ? (
                            <a
                              href={mediaUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="flex items-center gap-2 rounded-xl bg-slate-100 px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-200"
                            >
                              <FileText className="w-4 h-4 text-rose-600 shrink-0" />
                              <span className="truncate">{String(meta.fileName || m.body)}</span>
                            </a>
                          ) : m.msgType === 'gif' ? (
                            <div className={`rounded-xl bg-gradient-to-br ${String(meta.tone || 'from-emerald-500 to-teal-600')} px-5 py-4 text-center text-white`}>
                              <p className="text-3xl">{String(meta.emoji || '🎉')}</p>
                              <p className="mt-1 text-xs font-bold">{m.body}</p>
                            </div>
                          ) : m.msgType === 'contact' ? (
                            <div className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2">
                              <UserPlus className="w-4 h-4 text-emerald-700 shrink-0" />
                              <div className="text-xs">
                                <p className="font-bold text-slate-900">{String(meta.name || m.body)}</p>
                                <p className="font-mono text-emerald-700">{String(meta.prachinId || '')}</p>
                              </div>
                            </div>
                          ) : m.msgType === 'product' ? (
                            <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-1.5">
                              <div className="flex items-center gap-2 text-xs font-semibold text-[#8E1B31]">
                                <ShoppingBag className="w-4 h-4" /> পণ্য অফার
                              </div>
                              <p className="text-sm font-bold text-slate-900">
                                {String(m.metaJson?.name || m.body)}
                              </p>
                              <p className="text-xs font-mono tabular-nums text-slate-700">
                                ৳{String(m.metaJson?.price || '')}
                              </p>
                              <button
                                type="button"
                                onClick={() => {
                                  const match = m.metaJson?.slug
                                    ? products.find((p) => p.slug === m.metaJson?.slug)
                                    : products[0];
                                  if (match && onOpenProductOrder) onOpenProductOrder(match);
                                  else showToast('পণ্যটি বর্তমানে ক্যাটালগে পাওয়া যায়নি।');
                                }}
                                className="mt-1 w-full py-1.5 rounded-lg bg-[#8E1B31] hover:bg-[#6C1223] text-white text-xs font-semibold"
                              >
                                এখনই অর্ডার করুন
                              </button>
                            </div>
                          ) : m.msgType === 'location' ? (
                            <div className="flex items-start gap-2">
                              <MapPin className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                              <div>
                                <p className="text-xs font-semibold text-slate-900">শেয়ারকৃত লোকেশন</p>
                                <p className="text-xs font-mono text-slate-600">{m.body}</p>
                              </div>
                            </div>
                          ) : m.msgType === 'payment' ? (
                            <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 space-y-1">
                              <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-800">
                                <CreditCard className="w-4 h-4" /> পেমেন্ট রিকোয়েস্ট
                              </div>
                              <p className="text-sm font-bold font-mono tabular-nums text-slate-900">
                                {m.body}
                              </p>
                            </div>
                          ) : (
                            <p className="text-sm leading-relaxed whitespace-pre-wrap break-words">
                              {m.body}
                            </p>
                          )}

                          {/* Message Reactions Row */}
                          {Object.keys(reactions).length > 0 && (
                            <div className="mt-1 flex flex-wrap gap-1">
                              {Object.entries(reactions).map(([em, uids]) => (
                                <button
                                  key={em}
                                  type="button"
                                  onClick={() => void handleMessageAction('react', m, em)}
                                  className="rounded-full bg-white/90 border border-slate-200 px-1.5 py-0.5 text-[11px] shadow-xs"
                                >
                                  {em} {uids.length}
                                </button>
                              ))}
                            </div>
                          )}

                          {/* Action Popover */}
                          {activeActionMsgId === m.id && (
                            <div className="mt-1.5 rounded-xl border border-slate-200 bg-white p-1.5 shadow-lg space-y-1.5">
                              <div className="flex items-center gap-1 border-b border-slate-100 pb-1">
                                {REACTION_EMOJIS.map((em) => (
                                  <button
                                    key={em}
                                    type="button"
                                    onClick={() => void handleMessageAction('react', m, em)}
                                    className="rounded-lg p-1 text-sm hover:bg-slate-100"
                                  >
                                    {em}
                                  </button>
                                ))}
                              </div>
                              <div className="flex flex-wrap gap-1 text-[11px]">
                                <button type="button" onClick={() => { setReplyTo(m); setActiveActionMsgId(null); }} className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2 py-1 hover:bg-slate-200"><Reply className="w-3 h-3" /> রিপ্লাই</button>
                                <button type="button" onClick={() => void handleMessageAction('copy', m)} className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2 py-1 hover:bg-slate-200"><Copy className="w-3 h-3" /> কপি</button>
                                <button type="button" onClick={() => void handleMessageAction('forward', m)} className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2 py-1 hover:bg-slate-200"><Forward className="w-3 h-3" /> ফরওয়ার্ড</button>
                                <button type="button" onClick={() => void handleMessageAction('pin', m)} className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2 py-1 hover:bg-slate-200"><Pin className="w-3 h-3" /> পিন</button>
                                <button type="button" onClick={() => void handleMessageAction('star', m)} className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2 py-1 hover:bg-slate-200"><Star className="w-3 h-3" /> স্টার</button>
                                {mine && m.msgType === 'text' && (
                                  <button type="button" onClick={() => void handleMessageAction('edit', m)} className="inline-flex items-center gap-1 rounded-lg bg-sky-50 text-sky-700 px-2 py-1 hover:bg-sky-100"><Edit3 className="w-3 h-3" /> এডিট</button>
                                )}
                                {mine && (
                                  <button type="button" onClick={() => void handleMessageAction('delete', m)} className="inline-flex items-center gap-1 rounded-lg bg-rose-50 text-rose-700 px-2 py-1 hover:bg-rose-100"><Trash2 className="w-3 h-3" /> মুছুন</button>
                                )}
                              </div>
                            </div>
                          )}

                          <div className="mt-1 flex items-center justify-end gap-1.5 text-[10px] text-slate-500 font-mono tabular-nums">
                            {isPinned && <Pin className="w-2.5 h-2.5 text-amber-600" />}
                            {isStarred && <Star className="w-2.5 h-2.5 text-amber-500 fill-amber-400" />}
                            {isEdited && <span className="italic">এডিটেড</span>}
                            <button
                              type="button"
                              onClick={() => setActiveActionMsgId(activeActionMsgId === m.id ? null : m.id)}
                              className="opacity-60 group-hover:opacity-100 transition-opacity hover:text-slate-900 px-1"
                              title="অপশন"
                            >
                              •••
                            </button>
                            <span>{formatTime(m.createdAt)}</span>
                            {mine &&
                              (m.status === 'read' ? (
                                <CheckCheck className="w-3.5 h-3.5 text-sky-600" />
                              ) : m.status === 'delivered' ? (
                                <CheckCheck className="w-3.5 h-3.5 text-slate-400" />
                              ) : (
                                <Check className="w-3.5 h-3.5 text-slate-400" />
                              ))}
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
                <div ref={messagesEndRef} />
              </div>

              {/* Editing Preview Bar */}
              {editingMsg && (
                <div className="bg-sky-50 border-t border-sky-200 px-4 py-2 flex items-center justify-between text-xs">
                  <span className="truncate pr-3 text-sky-800">
                    <strong className="mr-1">এডিট করছেন:</strong> {editingMsg.body}
                  </span>
                  <button type="button" onClick={() => { setEditingMsg(null); setDraft(''); }} className="p-1 text-sky-700">
                    <X className="w-4 h-4" />
                  </button>
                </div>
              )}

              {/* Reply Preview Bar */}
              {replyTo && (
                <div className={`border-t px-4 py-2 flex items-center justify-between text-xs ${theme.threadHeaderBg}`}>
                  <div className="truncate pr-3">
                    <span className={`font-semibold ${theme.accentText}`}>{replyTo.senderName}: </span>
                    <span className={theme.textMuted}>{replyTo.body}</span>
                  </div>
                  <button type="button" onClick={() => setReplyTo(null)} className={`p-1 ${theme.textMuted}`}>
                    <X className="w-4 h-4" />
                  </button>
                </div>
              )}

              {/* Emoji & GIF Popovers */}
              {showEmoji && (
                <div className="bg-white border-t border-slate-200 px-4 py-2 flex flex-wrap gap-2">
                  {QUICK_EMOJIS.map((em) => (
                    <button
                      key={em}
                      type="button"
                      onClick={() => setDraft((d) => d + em)}
                      className="text-xl hover:scale-125 transition-transform"
                    >
                      {em}
                    </button>
                  ))}
                </div>
              )}

              {showGifPicker && (
                <div className="bg-white border-t border-slate-200 px-4 py-2 grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {QUICK_GIFS.map((g) => (
                    <button
                      key={g.label}
                      type="button"
                      onClick={() => sendMessage('gif', g.label, { emoji: g.emoji, tone: g.tone })}
                      className={`rounded-xl bg-gradient-to-br ${g.tone} p-2 text-center text-white text-xs font-bold hover:opacity-90`}
                    >
                      <span className="block text-xl">{g.emoji}</span>
                      {g.label}
                    </button>
                  ))}
                </div>
              )}

              {showAttach && (
                <div className="bg-white border-t border-slate-200 px-4 py-3 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-800 flex items-center gap-1.5"
                  >
                    <ImageIcon className="w-4 h-4 text-emerald-700" /> ছবি
                  </button>
                  <button
                    type="button"
                    onClick={() => mediaInputRef.current?.click()}
                    className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-800 flex items-center gap-1.5"
                  >
                    <Film className="w-4 h-4 text-indigo-700" /> ভিডিও
                  </button>
                  <button
                    type="button"
                    onClick={() => docInputRef.current?.click()}
                    className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-800 flex items-center gap-1.5"
                  >
                    <FileText className="w-4 h-4 text-rose-700" /> PDF / ডকুমেন্ট / অডিও
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      sendMessage('contact', myIdentity.displayName || actorName, {
                        name: myIdentity.displayName || actorName,
                        prachinId: myIdentity.companyUserId || 'PC-MEMBER',
                      })
                    }
                    className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-800 flex items-center gap-1.5"
                  >
                    <UserPlus className="w-4 h-4 text-sky-700" /> কন্টাক্ট
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowGifPicker((v) => !v);
                      setShowAttach(false);
                    }}
                    className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-800 flex items-center gap-1.5"
                  >
                    <Smile className="w-4 h-4 text-amber-600" /> GIF
                  </button>
                  <button
                    type="button"
                    onClick={handleShareLocation}
                    className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-800 flex items-center gap-1.5"
                  >
                    <MapPin className="w-4 h-4 text-rose-600" /> লোকেশন
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setProductPickerQ('');
                      setShowProductPicker(true);
                      setShowAttach(false);
                    }}
                    className="px-3 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-xs font-semibold text-[#8E1B31] border border-rose-200 flex items-center gap-1.5"
                  >
                    <ShoppingBag className="w-4 h-4 text-[#8E1B31]" /> পণ্য ক্যাটালগ ({products.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => sendMessage('payment', '৳৫৭৬ পেমেন্ট অনুরোধ')}
                    className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-800 flex items-center gap-1.5"
                  >
                    <CreditCard className="w-4 h-4 text-amber-700" /> পেমেন্ট রিকোয়েস্ট
                  </button>
                </div>
              )}

              {uploadingMedia && (
                <div className="bg-emerald-50 border-t border-emerald-200 px-4 py-1 text-center text-xs text-emerald-800">
                  ফাইল আপলোড হচ্ছে...
                </div>
              )}

              {/* Composer */}
              <div className={`px-3 py-2.5 flex items-center gap-1.5 shrink-0 ${theme.composerBg}`}>
                <input ref={fileInputRef} type="file" accept="image/*" onChange={handleImagePick} className="hidden" />
                <input ref={mediaInputRef} type="file" accept="video/*" onChange={handleImagePick} className="hidden" />
                <input ref={docInputRef} type="file" accept=".pdf,.doc,.docx,.txt,audio/*" onChange={handleDocPick} className="hidden" />
                <button
                  type="button"
                  onClick={() => {
                    setShowEmoji((s) => !s);
                    setShowAttach(false);
                    setShowGifPicker(false);
                  }}
                  className={`min-h-[40px] min-w-[40px] flex items-center justify-center rounded-full ${theme.textMuted} ${theme.sidebarHoverRow}`}
                  aria-label="ইমোজি"
                >
                  <Smile className="w-5 h-5" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowAttach((s) => !s);
                    setShowEmoji(false);
                    setShowGifPicker(false);
                  }}
                  className={`min-h-[40px] min-w-[40px] flex items-center justify-center rounded-full ${theme.textMuted} ${theme.sidebarHoverRow}`}
                  aria-label="ফাইল সংযুক্তি"
                >
                  <Paperclip className="w-5 h-5" />
                </button>

                <input
                  type="text"
                  enterKeyHint="send"
                  value={draft}
                  onChange={(e) => handleTyping(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      sendMessage('text', draft);
                    }
                  }}
                  placeholder={
                    recording
                      ? `রেকর্ড হচ্ছে... ${recordSecs}s`
                      : voiceTyping
                        ? 'শুনছি... বাংলায় বলুন'
                        : 'মেসেজ লিখুন...'
                  }
                  className={`flex-1 rounded-full px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30 ${theme.composerInputBg}`}
                />

                <button
                  type="button"
                  onClick={handleVoiceTyping}
                  className={`min-h-[38px] min-w-[38px] rounded-full flex items-center justify-center shrink-0 transition-colors ${
                    voiceTyping ? 'bg-amber-500 text-slate-950 animate-pulse' : `${theme.textMuted} ${theme.sidebarHoverRow}`
                  }`}
                  title="বাংলা ভয়েস টাইপিং"
                >
                  <Edit3 className="w-4 h-4" />
                </button>

                {draft.trim() ? (
                  <button
                    type="button"
                    onClick={() => sendMessage('text', draft)}
                    className={`min-h-[42px] min-w-[42px] rounded-full flex items-center justify-center shrink-0 ${theme.primaryBtn}`}
                    aria-label="পাঠান"
                  >
                    <Send className="w-4 h-4" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleToggleRecording}
                    className={`min-h-[42px] min-w-[42px] rounded-full text-white flex items-center justify-center shrink-0 transition-colors ${
                      recording ? 'bg-rose-600 hover:bg-rose-700' : theme.primaryBtn
                    }`}
                    aria-label="ভয়েস নোট"
                    title={recording ? 'রেকর্ড থামিয়ে পাঠান' : 'ভয়েস মেসেজ রেকর্ড করুন'}
                  >
                    {recording ? <Square className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                  </button>
                )}
              </div>
            </>
          ) : (
            <div className={`flex-1 flex flex-col items-center justify-center p-8 text-center ${theme.textMuted}`}>
              <MessageCircle className={`w-12 h-12 opacity-60 mb-3 ${theme.accentText}`} />
              <p className={`font-semibold ${theme.textPrimary}`}>একটি চ্যাট নির্বাচন করুন</p>
              <p className="text-sm mt-1">
                মেসেজ, ভয়েস নোট, ছবি, লোকেশন ও অডিও/ভিডিও কল শুরু করতে বাম দিক থেকে চ্যাট খুলুন।
              </p>
            </div>
          )}
        </section>
      </div>

      {/* Registered Member Directory (Search by Name, Digital Comm Number, Account ID, QR Token) */}
      {showDirectory && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/55 flex items-center justify-center p-4"
          onClick={() => setShowDirectory(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg bg-white rounded-2xl p-5 space-y-4 shadow-2xl max-h-[82vh] flex flex-col"
          >
            <div className="flex items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <QrCode className="w-4 h-4 text-[#0F766E]" /> সদস্য ডিজিটাল যোগাযোগ ডিরেক্টরি
                </h3>
                <p className="text-[11px] text-slate-500">
                  কেবল নিবন্ধিত সদস্য · ব্যক্তিগত মোবাইল নম্বর গোপন থাকে
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowDirectory(false)}
                className="p-1 text-slate-500 hover:text-slate-900"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void searchDirectory(dirQuery);
              }}
              className="flex gap-2"
            >
              <input
                type="text"
                value={dirQuery}
                onChange={(e) => setDirQuery(e.target.value)}
                placeholder="নাম, PCN-..., PC-... বা PQR-... দিয়ে খুঁজুন"
                className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-[#0F766E]/30"
              />
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-[#0F766E] text-white text-xs font-bold"
              >
                খুঁজুন
              </button>
            </form>

            {dirError && (
              <div className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-xs text-rose-800">
                {dirError}
              </div>
            )}

            <div className="flex-1 overflow-y-auto divide-y divide-slate-100 min-h-[180px]">
              {dirLoading ? (
                <p className="p-6 text-center text-xs text-slate-500">ডিরেক্টরি অনুসন্ধান হচ্ছে...</p>
              ) : dirMembers.length === 0 ? (
                <p className="p-6 text-center text-xs text-slate-400">
                  কোনো নিবন্ধিত সদস্য পাওয়া যায়নি।
                </p>
              ) : (
                dirMembers.map((m) => (
                  <div key={m.uid} className="py-3 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className="w-10 h-10 rounded-full text-white font-bold text-xs flex items-center justify-center shrink-0"
                        style={{ backgroundColor: m.avatarColor || '#0f766e' }}
                      >
                        {m.displayName.slice(0, 2)}
                      </div>
                      <div className="min-w-0 space-y-0.5">
                        <div className="text-sm font-bold text-slate-900 truncate">{m.displayName}</div>
                        <div className="text-[11px] font-mono text-[#0F766E] truncate">
                          {m.digitalCommNumber || 'PCN-—'} · {m.companyUserId || 'PC-—'}
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-slate-500">
                          <span className="px-1.5 py-0.5 rounded bg-slate-100 font-semibold">
                            {m.hierarchyTier}
                          </span>
                          {(m.division || m.district) && (
                            <span>
                              {[m.district, m.division].filter(Boolean).join(', ')}
                            </span>
                          )}
                          <span className="inline-flex items-center gap-0.5 text-slate-500">
                            <EyeOff className="w-3 h-3" /> ফোন গোপন
                          </span>
                        </div>
                      </div>
                    </div>

                    {m.canMessage ? (
                      <button
                        type="button"
                        disabled={dirBusyUid === m.uid}
                        onClick={() => void handleOpenDirectMemberChat(m.uid)}
                        className="px-3 py-1.5 rounded-xl bg-[#0F766E] hover:bg-[#0D5C56] text-white text-xs font-bold shrink-0 disabled:opacity-50"
                      >
                        {dirBusyUid === m.uid ? 'খুলছে...' : 'চ্যাট শুরু করুন'}
                      </button>
                    ) : (
                      <span
                        title={m.blockReason}
                        className="px-2.5 py-1.5 rounded-xl bg-slate-100 text-slate-500 text-[10px] font-semibold inline-flex items-center gap-1 shrink-0 max-w-[140px]"
                      >
                        <Lock className="w-3 h-3 shrink-0" /> স্তর সীমাবদ্ধ
                      </span>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* New Chat / Group Modal */}
      {showNewThread && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/55 flex items-center justify-center p-4"
          onClick={() => setShowNewThread(false)}
        >
          <form
            onSubmit={handleCreateThread}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white rounded-2xl p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-slate-900">নতুন চ্যাট / গ্রুপ তৈরি</h3>
              <button type="button" onClick={() => setShowNewThread(false)} className="p-1 text-slate-500">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">ধরন নির্বাচন করুন</label>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    ['direct', 'ব্যক্তিগত'],
                    ['group', 'গ্রুপ'],
                    ['channel', 'চ্যানেল'],
                  ] as const
                ).map(([k, lbl]) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setNewThreadType(k)}
                    className={`py-2 rounded-xl text-xs font-semibold border transition-colors ${
                      newThreadType === k
                        ? 'bg-[#0F766E] text-white border-[#0F766E]'
                        : 'bg-white text-slate-700 border-slate-200'
                    }`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">নাম *</label>
              <input
                required
                type="text"
                value={newThreadTitle}
                onChange={(e) => setNewThreadTitle(e.target.value)}
                placeholder="যেমন: ঢাকা ডিলার গ্রুপ"
                className="w-full border border-slate-300 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#0F766E]/30"
              />
            </div>
            <button
              type="submit"
              className="w-full py-3 rounded-xl bg-[#0F766E] hover:bg-[#0D5C56] text-white font-semibold text-sm flex items-center justify-center gap-2"
            >
              <Users className="w-4 h-4" /> তৈরি করুন
            </button>
          </form>
        </div>
      )}

      {/* Forward Message Modal */}
      {forwardingMsg && (
        <div
          className="fixed inset-0 z-[90] bg-slate-950/55 flex items-center justify-center p-4"
          onClick={() => setForwardingMsg(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-2xl bg-white p-4 shadow-2xl space-y-3"
          >
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-bold text-slate-900">কোথায় ফরওয়ার্ড করবেন?</h4>
              <button type="button" onClick={() => setForwardingMsg(null)}>
                <X className="w-4 h-4 text-slate-500" />
              </button>
            </div>
            <div className="max-h-60 overflow-y-auto divide-y divide-slate-100">
              {threads.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => void handleForwardSubmit(t.id)}
                  className="w-full py-2.5 text-left text-xs font-semibold text-slate-800 hover:bg-emerald-50 px-2 rounded-lg"
                >
                  {t.title}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Searchable Live Product Catalog Picker for In-Chat Cards & Direct Orders */}
      {showProductPicker && (
        <div
          className="fixed inset-0 z-[95] bg-slate-950/55 flex items-center justify-center p-4"
          onClick={() => setShowProductPicker(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xl rounded-2xl bg-white p-4 sm:p-5 shadow-2xl max-h-[82vh] flex flex-col space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <div>
                <h4 className="text-sm sm:text-base font-bold text-slate-900 flex items-center gap-2">
                  <ShoppingBag className="w-4 h-4 text-[#8E1B31]" /> চ্যাটে পণ্য পাঠান বা অর্ডার করুন
                </h4>
                <p className="text-[11px] text-slate-500">
                  মোট {products.length} টি লাইভ পণ্য থেকে খুঁজে কার্ড পাঠান অথবা সরাসরি অর্ডার করুন।
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowProductPicker(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                autoFocus
                value={productPickerQ}
                onChange={(e) => setProductPickerQ(e.target.value)}
                placeholder="পণ্যের নাম, ক্যাটাগরি বা SKU লিখে খুঁজুন..."
                className="w-full rounded-xl border border-slate-300 pl-9 pr-3 py-2 text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-[#8E1B31]/30"
              />
            </div>

            <div className="flex-1 overflow-y-auto thin-scroll divide-y divide-slate-100 pr-1">
              {filteredCatalogProducts.length === 0 ? (
                <p className="py-8 text-center text-xs text-slate-500">কোনো পণ্য পাওয়া যায়নি।</p>
              ) : (
                filteredCatalogProducts.map((p) => (
                  <div key={p.id} className="py-2.5 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-11 h-11 rounded-xl bg-slate-100 border border-slate-200 overflow-hidden shrink-0 flex items-center justify-center">
                        {p.imageUrls?.[0] ? (
                          <img
                            src={p.imageUrls[0]}
                            alt={p.name}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <ShoppingBag className="w-4 h-4 text-slate-400" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs sm:text-sm font-bold text-slate-900 truncate">{p.name}</p>
                        <p className="text-[11px] text-slate-500 truncate">
                          {p.category || 'সাধারণ পণ্য'} ·{' '}
                          <span className="font-mono font-bold text-[#8E1B31]">৳{p.price}</span>
                          {p.oldPrice > p.price ? (
                            <span className="ml-1 font-mono line-through text-slate-400">৳{p.oldPrice}</span>
                          ) : null}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          void sendMessage('product', `${p.name} - ৳${p.price}`, {
                            name: p.name,
                            price: p.price,
                            slug: p.slug,
                            productId: p.id,
                          });
                          setShowProductPicker(false);
                        }}
                        className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold ${theme.primaryBtn}`}
                      >
                        কার্ড পাঠান
                      </button>
                      {onOpenProductOrder && (
                        <button
                          type="button"
                          onClick={() => {
                            setShowProductPicker(false);
                            onOpenProductOrder(p);
                          }}
                          className="px-2.5 py-1.5 rounded-lg bg-[#8E1B31] hover:bg-[#6C1223] text-white text-[11px] font-semibold"
                        >
                          অর্ডার
                        </button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Prachin Connect Search / Contacts / Ringtone / Privacy / Devices Panel */}
      <PrachinConnectPanel
        open={connectOpen}
        initialTab={connectTab}
        onClose={() => setConnectOpen(false)}
        apiFetch={connectFetch}
        ringtones={ringtones}
        prefs={connectPrefs}
        onPrefsChange={setConnectPrefs}
        onlineUids={onlineUids}
        myIdentity={myIdentity}
        onStartDirectChat={handleConnectStartDirectChat}
        onStartCall={handleConnectStartCall}
      />

      {/* Real WebRTC Audio & Video Call Overlay */}
      <PrachinConnectCallOverlay
        session={callSession}
        waitingCall={waitingCall}
        ringtones={ringtones}
        alertPrefs={connectPrefs}
        onSendSignal={sendWsSignal}
        onAcceptIncoming={acceptIncomingCall}
        onRejectIncoming={rejectIncomingCall}
        onEndCall={endCallSession}
        onAnswerWaiting={() => {
          if (!waitingCall) return;
          const next: ActiveCallSession = {
            callId: waitingCall.callId,
            direction: 'incoming',
            callType: waitingCall.callType,
            peerUid: waitingCall.fromUid,
            peerName: waitingCall.fromName,
            status: 'connected',
          };
          setWaitingCall(null);
          setCallSession(next);
          sendWsSignal({ type: 'call:accept', callId: next.callId, targetUid: next.peerUid, callType: next.callType });
        }}
        onRejectWaiting={() => {
          if (waitingCall) {
            sendWsSignal({ type: 'call:reject', callId: waitingCall.callId, targetUid: waitingCall.fromUid });
          }
          setWaitingCall(null);
        }}
        incomingOfferSdp={incomingOfferSdp}
        incomingAnswerSdp={incomingAnswerSdp}
        incomingIceQueue={incomingIceQueue}
        onClearIceQueue={() => setIncomingIceQueue([])}
      />
    </div>
  );
}
