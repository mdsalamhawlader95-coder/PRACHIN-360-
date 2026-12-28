import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Camera,
  CheckCheck,
  CreditCard,
  Eye,
  EyeOff,
  Image as ImageIcon,
  Lock,
  MapPin,
  MessageCircle,
  Mic,
  MicOff,
  Paperclip,
  Phone,
  PhoneCall,
  PhoneOff,
  Plus,
  QrCode,
  Reply,
  Search,
  Send,
  ShoppingBag,
  Smile,
  Square,
  UserSearch,
  Users,
  Video,
  VideoOff,
  Volume2,
  X,
} from 'lucide-react';
import type {
  CallLogDTO,
  ChatMessageDTO,
  ChatStatusDTO,
  ChatThreadDTO,
  ProductDTO,
} from '../data/services.ts';
import { optionalAuthFetch } from '../lib/firebase.ts';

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
  onConsumeAutoMessage?: () => void;
  onOpenProductOrder?: (product: ProductDTO) => void;
  onStartCallType?: 'audio' | 'video' | null;
  onConsumeCallType?: () => void;
}

const QUICK_EMOJIS = ['👍', '❤️', '😊', '🙏', '✅', '🎉', '📦', '💰', '📞', '🤝', '🌿', '🔥'];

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
  onConsumeAutoMessage,
  onOpenProductOrder,
  onStartCallType,
  onConsumeCallType,
}: ChatModuleProps) {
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
  const [activeCall, setActiveCall] = useState<{
    type: 'audio' | 'video';
    calleeName: string;
    threadId: number | null;
    seconds: number;
    muted: boolean;
    videoOn: boolean;
  } | null>(null);
  const [wsConnected, setWsConnected] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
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
  const recorderRef = useRef<MediaRecorder | null>(null);
  const recordChunksRef = useRef<Blob[]>([]);
  const recordTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const typingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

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

        socket.onopen = () => {
          setWsConnected(true);
          socket?.send(
            JSON.stringify({
              type: 'hello',
              userUid: actorUid,
              displayName: actorName,
            }),
          );
          if (selectedId) {
            socket?.send(JSON.stringify({ type: 'thread:join', threadId: selectedId }));
          }
        };

        socket.onmessage = (ev) => {
          try {
            const payload = JSON.parse(ev.data);
            if (payload.type === 'presence:update') {
              setOnlineCount(Number(payload.onlineCount) || 1);
            } else if (payload.type === 'message:new' && payload.message) {
              const incoming = payload.message as ChatMessageDTO;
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
              }
            } else if (payload.type === 'thread:created' && payload.thread) {
              const th = payload.thread as ChatThreadDTO;
              setThreads((prev) => (prev.some((t) => t.id === th.id) ? prev : [th, ...prev]));
            } else if (payload.type === 'status:new' && payload.status) {
              const st = payload.status as ChatStatusDTO;
              setStatuses((prev) => (prev.some((s) => s.id === st.id) ? prev : [st, ...prev]));
            } else if (payload.type === 'typing:update') {
              if (payload.threadId === selectedId && payload.userUid !== actorUid) {
                setTypingUser(payload.isTyping ? payload.displayName : null);
              }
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

  // Auto-send message from Health Serial / quick chat links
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

  // Active call timer
  useEffect(() => {
    if (!activeCall) return;
    const t = setInterval(() => {
      setActiveCall((prev) => (prev ? { ...prev, seconds: prev.seconds + 1 } : null));
    }, 1000);
    return () => clearInterval(t);
  }, [activeCall]);

  const sendMessage = async (
    msgType: string,
    body: string,
    metaJson: Record<string, unknown> = {},
  ) => {
    if (!selectedId) return;
    if (msgType === 'text' && !body.trim()) return;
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

  const handleImagePick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      setErrorMsg('ছবির সাইজ ২MB এর মধ্যে হতে হবে।');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      if (dataUrl.startsWith('data:image/')) {
        sendMessage('image', file.name, { dataUrl });
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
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

  const startCall = (type: 'audio' | 'video', calleeName: string, threadId: number | null) => {
    setActiveCall({ type, calleeName, threadId, seconds: 0, muted: false, videoOn: type === 'video' });
    wsRef.current?.readyState === WebSocket.OPEN &&
      wsRef.current.send(
        JSON.stringify({ type: 'call:signal', callType: type, threadId, signal: 'offer' }),
      );
  };

  const endCall = async () => {
    if (!activeCall) return;
    const ended = activeCall;
    setActiveCall(null);
    wsRef.current?.readyState === WebSocket.OPEN &&
      wsRef.current.send(
        JSON.stringify({
          type: 'call:signal',
          callType: ended.type,
          threadId: ended.threadId,
          signal: 'end',
        }),
      );
    try {
      const resp = await optionalAuthFetch('/api/chat/calls', {
        method: 'POST',
        headers: { 'x-guest-id': guestId },
        body: JSON.stringify({
          guestId,
          callerName: actorName,
          calleeName: ended.calleeName,
          callType: ended.type,
          durationSeconds: ended.seconds,
          threadId: ended.threadId,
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

  return (
    <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs">
      {/* Chat App Header Strip */}
      <div className="bg-[#0F766E] text-white px-4 sm:px-5 py-3 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-full bg-white/15 flex items-center justify-center font-bold shrink-0">
            <MessageCircle className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h2 className="text-base font-bold leading-tight truncate">চ্যাট</h2>
            <p className="text-xs text-emerald-100 truncate">
              {wsConnected ? `লাইভ সংযুক্ত · ${onlineCount} জন অনলাইনে` : 'পুনরায় সংযোগ হচ্ছে...'}
            </p>
          </div>
        </div>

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
                subTab === id ? 'bg-white text-[#0F766E]' : 'text-white/90 hover:bg-white/10'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {errorMsg && (
        <div className="bg-rose-50 border-b border-rose-200 px-4 py-2 text-xs text-rose-800 flex items-center justify-between">
          <span>{errorMsg}</span>
          <button type="button" onClick={() => setErrorMsg('')} className="p-1">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Main Split Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-[360px_1fr] min-h-[580px] max-h-[74vh]">
        {/* Left Sidebar: Threads / Status / Calls */}
        <aside
          className={`border-r border-slate-200 flex flex-col bg-white overflow-hidden ${
            mobileShowPane && (subTab === 'chats' || subTab === 'groups') ? 'hidden lg:flex' : 'flex'
          }`}
        >
          {(subTab === 'chats' || subTab === 'groups') && (
            <>
              <div className="p-3 border-b border-slate-100 flex items-center gap-2 shrink-0">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="চ্যাট বা গ্রুপ খুঁজুন..."
                    className="w-full bg-slate-100 rounded-xl pl-9 pr-3 py-2 text-sm focus:outline-none focus:bg-white focus:ring-2 focus:ring-[#0F766E]/30"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setShowDirectory(true);
                    void searchDirectory(dirQuery);
                  }}
                  className="w-9 h-9 rounded-xl bg-slate-100 text-[#0F766E] border border-slate-200 flex items-center justify-center hover:bg-emerald-50 shrink-0"
                  title="ডিজিটাল নম্বর ও QR দিয়ে সদস্য খুঁজুন"
                >
                  <UserSearch className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setShowNewThread(true)}
                  className="w-9 h-9 rounded-xl bg-[#0F766E] text-white flex items-center justify-center hover:bg-[#0D5C56] shrink-0"
                  title="নতুন চ্যাট বা গ্রুপ"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto thin-scroll divide-y divide-slate-100">
                {filteredThreads.length === 0 ? (
                  <p className="p-6 text-sm text-center text-slate-500">কোনো চ্যাট পাওয়া যায়নি।</p>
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
                          active ? 'bg-[#F0FDFA]' : 'hover:bg-slate-50'
                        }`}
                      >
                        <div
                          className="w-11 h-11 rounded-full text-white font-bold text-sm flex items-center justify-center shrink-0"
                          style={{ backgroundColor: t.avatarColor || '#0f766e' }}
                        >
                          {t.avatarText || t.title.slice(0, 2)}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-baseline justify-between gap-2">
                            <p className="text-sm font-semibold text-slate-900 truncate">
                              {t.title}
                            </p>
                            <span className="text-[11px] font-mono tabular-nums text-slate-400 shrink-0">
                              {formatTime(t.lastMessageAt)}
                            </span>
                          </div>
                          <p className="text-xs text-slate-500 truncate mt-0.5">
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
                    className="px-4 py-1.5 rounded-lg bg-[#0F766E] text-white text-xs font-semibold hover:bg-[#0D5C56]"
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
                    style={{ backgroundColor: st.bgTone || '#0f766e' }}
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
            <div className="flex-1 overflow-y-auto thin-scroll divide-y divide-slate-100">
              <div className="p-4 bg-slate-50 flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-600">কল ইতিহাস ও দ্রুত কল</span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => startCall('audio', selectedThread?.title || 'প্রাচীন ৩৬০ সাপোর্ট', selectedId)}
                    className="px-2.5 py-1.5 rounded-lg bg-[#0F766E] text-white text-xs font-semibold flex items-center gap-1"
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
                    <div className="w-10 h-10 rounded-full bg-emerald-50 text-[#0F766E] flex items-center justify-center shrink-0">
                      {c.callType === 'video' ? (
                        <Video className="w-4 h-4" />
                      ) : (
                        <PhoneCall className="w-4 h-4" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 truncate">{c.calleeName}</p>
                      <p className="text-xs text-slate-500 font-mono tabular-nums">
                        {c.direction === 'incoming' ? 'ইনকামিং' : 'আউটগোয়িং'} · {formatDuration(c.durationSeconds)}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => startCall(c.callType === 'video' ? 'video' : 'audio', c.calleeName, c.threadId)}
                    className="p-2 rounded-lg text-[#0F766E] hover:bg-emerald-50"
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
          className={`flex flex-col bg-[#EFEAE2] overflow-hidden ${
            !mobileShowPane ? 'hidden lg:flex' : 'flex'
          }`}
        >
          {selectedThread ? (
            <>
              {/* Thread Header */}
              <div className="bg-white border-b border-slate-200 px-4 py-3 flex items-center justify-between gap-3 shrink-0">
                <div className="flex items-center gap-3 min-w-0">
                  <button
                    type="button"
                    onClick={() => setMobileShowPane(false)}
                    className="lg:hidden p-2 -ml-2 rounded-lg text-slate-600 hover:bg-slate-100"
                    aria-label="তালিকায় ফিরুন"
                  >
                    <ArrowLeft className="w-5 h-5" />
                  </button>
                  <div
                    className="w-10 h-10 rounded-full text-white font-bold text-sm flex items-center justify-center shrink-0"
                    style={{ backgroundColor: selectedThread.avatarColor || '#0f766e' }}
                  >
                    {selectedThread.avatarText || selectedThread.title.slice(0, 2)}
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-sm font-bold text-slate-900 truncate">
                      {selectedThread.title}
                    </h3>
                    <p className="text-xs text-slate-500 truncate">
                      {typingUser ? `${typingUser} টাইপ করছেন...` : selectedThread.subtitle}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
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

              {/* Message Feed */}
              <div className="flex-1 overflow-y-auto thin-scroll p-4 space-y-2.5">
                {loadingMsgs ? (
                  <p className="text-center text-sm text-slate-500 py-8">মেসেজ লোড হচ্ছে...</p>
                ) : messages.length === 0 ? (
                  <p className="text-center text-sm text-slate-600 bg-white/80 rounded-xl px-4 py-3 max-w-xs mx-auto my-8">
                    প্রথম মেসেজ পাঠিয়ে কথোপকথন শুরু করুন।
                  </p>
                ) : (
                  messages.map((m) => {
                    if (m.msgType === 'system') {
                      return (
                        <div key={m.clientMsgId} className="text-center py-1">
                          <span className="inline-block bg-white/85 text-slate-600 text-xs px-3 py-1 rounded-lg">
                            {m.body}
                          </span>
                        </div>
                      );
                    }
                    const mine = m.senderUid === actorUid;
                    return (
                      <div
                        key={m.clientMsgId}
                        className={`flex ${mine ? 'justify-end' : 'justify-start'}`}
                      >
                        <div
                          className={`group relative max-w-[82%] sm:max-w-[70%] rounded-2xl px-3.5 py-2 shadow-xs ${
                            mine
                              ? 'bg-[#D9FDD3] text-slate-900 rounded-tr-xs'
                              : 'bg-white text-slate-900 rounded-tl-xs'
                          }`}
                        >
                          {!mine && (
                            <p className="text-[11px] font-bold text-[#0F766E] mb-0.5">
                              {m.senderName}
                            </p>
                          )}

                          {m.replySnippet && (
                            <div className="mb-1.5 px-2.5 py-1 rounded-lg bg-black/5 text-xs text-slate-600 truncate">
                              {m.replySnippet}
                            </div>
                          )}

                          {m.msgType === 'image' && typeof m.metaJson?.dataUrl === 'string' && (
                            <img
                              src={m.metaJson.dataUrl}
                              alt={m.body}
                              referrerPolicy="no-referrer"
                              className="rounded-xl max-h-60 object-cover mb-1.5"
                            />
                          )}

                          {m.msgType === 'audio' && typeof m.metaJson?.dataUrl === 'string' ? (
                            <div className="space-y-1">
                              <audio controls src={m.metaJson.dataUrl} className="h-9 max-w-[240px]" />
                              <p className="text-xs text-slate-600">{m.body}</p>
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
                                  const match =
                                    products.find((p) => p.slug === m.metaJson?.slug) || products[0];
                                  if (match && onOpenProductOrder) onOpenProductOrder(match);
                                }}
                                className="mt-1 w-full py-1.5 rounded-lg bg-[#8E1B31] text-white text-xs font-semibold"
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
                                <CreditCard className="w-4 h-4" /> পেমেন্ট রিকোয়েস্ট (ডেমো)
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

                          <div className="mt-1 flex items-center justify-end gap-1.5 text-[10px] text-slate-500 font-mono tabular-nums">
                            <button
                              type="button"
                              onClick={() => setReplyTo(m)}
                              className="opacity-0 group-hover:opacity-100 transition-opacity hover:text-slate-900"
                              title="রিপ্লাই"
                            >
                              <Reply className="w-3 h-3" />
                            </button>
                            <span>{formatTime(m.createdAt)}</span>
                            {mine && <CheckCheck className="w-3.5 h-3.5 text-sky-600" />}
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
                <div ref={messagesEndRef} />
              </div>

              {/* Reply Preview Bar */}
              {replyTo && (
                <div className="bg-white border-t border-slate-200 px-4 py-2 flex items-center justify-between text-xs">
                  <div className="truncate pr-3">
                    <span className="font-semibold text-[#0F766E]">{replyTo.senderName}: </span>
                    <span className="text-slate-600">{replyTo.body}</span>
                  </div>
                  <button type="button" onClick={() => setReplyTo(null)} className="p-1 text-slate-500">
                    <X className="w-4 h-4" />
                  </button>
                </div>
              )}

              {/* Emoji & Attachment Popovers */}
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

              {showAttach && (
                <div className="bg-white border-t border-slate-200 px-4 py-3 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-800 flex items-center gap-1.5"
                  >
                    <ImageIcon className="w-4 h-4 text-emerald-700" /> ছবি পাঠান
                  </button>
                  <button
                    type="button"
                    onClick={handleShareLocation}
                    className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-800 flex items-center gap-1.5"
                  >
                    <MapPin className="w-4 h-4 text-rose-600" /> লোকেশন
                  </button>
                  {products[0] && (
                    <button
                      type="button"
                      onClick={() =>
                        sendMessage('product', `${products[0].name} - ৳${products[0].price}`, {
                          name: products[0].name,
                          price: products[0].price,
                          slug: products[0].slug,
                        })
                      }
                      className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-800 flex items-center gap-1.5"
                    >
                      <ShoppingBag className="w-4 h-4 text-[#8E1B31]" /> পণ্য কার্ড
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => sendMessage('payment', '৳৫৭৬ পেমেন্ট অনুরোধ (ডাই কেয়ার +)')}
                    className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-800 flex items-center gap-1.5"
                  >
                    <CreditCard className="w-4 h-4 text-amber-700" /> পেমেন্ট রিকোয়েস্ট
                  </button>
                </div>
              )}

              {/* Composer */}
              <div className="bg-[#F0F2F5] px-3 py-2.5 flex items-center gap-2 shrink-0">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleImagePick}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => {
                    setShowEmoji((s) => !s);
                    setShowAttach(false);
                  }}
                  className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-full text-slate-600 hover:bg-slate-200"
                  aria-label="ইমোজি"
                >
                  <Smile className="w-5 h-5" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowAttach((s) => !s);
                    setShowEmoji(false);
                  }}
                  className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-full text-slate-600 hover:bg-slate-200"
                  aria-label="ফাইল সংযুক্তি"
                >
                  <Paperclip className="w-5 h-5" />
                </button>

                <input
                  type="text"
                  value={draft}
                  onChange={(e) => handleTyping(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      sendMessage('text', draft);
                    }
                  }}
                  placeholder={recording ? `রেকর্ড হচ্ছে... ${recordSecs}s` : 'মেসেজ লিখুন...'}
                  className="flex-1 bg-white rounded-full px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#0F766E]/30"
                />

                {draft.trim() ? (
                  <button
                    type="button"
                    onClick={() => sendMessage('text', draft)}
                    className="min-h-[42px] min-w-[42px] rounded-full bg-[#0F766E] text-white flex items-center justify-center hover:bg-[#0D5C56] shrink-0"
                    aria-label="পাঠান"
                  >
                    <Send className="w-4 h-4" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleToggleRecording}
                    className={`min-h-[42px] min-w-[42px] rounded-full text-white flex items-center justify-center shrink-0 transition-colors ${
                      recording ? 'bg-rose-600 hover:bg-rose-700' : 'bg-[#0F766E] hover:bg-[#0D5C56]'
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
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-slate-600">
              <MessageCircle className="w-12 h-12 text-[#0F766E]/50 mb-3" />
              <p className="font-semibold text-slate-800">একটি চ্যাট নির্বাচন করুন</p>
              <p className="text-sm text-slate-500 mt-1">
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

      {/* Active Call Overlay */}
      {activeCall && (
        <div className="fixed inset-0 z-50 bg-slate-950/92 text-white flex flex-col items-center justify-between p-8">
          <div className="text-center mt-10 space-y-2">
            <p className="text-sm text-emerald-300">
              {activeCall.type === 'video' ? 'ভিডিও কল চলছে (ডেমো)' : 'অডিও কল চলছে (ডেমো)'}
            </p>
            <h3 className="text-2xl font-bold">{activeCall.calleeName}</h3>
            <p className="text-lg font-mono tabular-nums text-slate-300">
              {formatDuration(activeCall.seconds)}
            </p>
          </div>

          <div className="w-32 h-32 rounded-full bg-[#0F766E]/30 border border-emerald-400/40 flex items-center justify-center">
            {activeCall.type === 'video' && activeCall.videoOn ? (
              <Camera className="w-12 h-12 text-emerald-200" />
            ) : (
              <PhoneCall className="w-12 h-12 text-emerald-200" />
            )}
          </div>

          <div className="flex items-center gap-5 mb-8">
            <button
              type="button"
              onClick={() => setActiveCall((c) => (c ? { ...c, muted: !c.muted } : null))}
              className={`w-14 h-14 rounded-full flex items-center justify-center transition-colors ${
                activeCall.muted ? 'bg-white text-slate-900' : 'bg-white/15 text-white hover:bg-white/25'
              }`}
              title="মিউট"
            >
              {activeCall.muted ? <MicOff className="w-6 h-6" /> : <Mic className="w-6 h-6" />}
            </button>
            {activeCall.type === 'video' && (
              <button
                type="button"
                onClick={() => setActiveCall((c) => (c ? { ...c, videoOn: !c.videoOn } : null))}
                className={`w-14 h-14 rounded-full flex items-center justify-center transition-colors ${
                  !activeCall.videoOn
                    ? 'bg-white text-slate-900'
                    : 'bg-white/15 text-white hover:bg-white/25'
                }`}
                title="ক্যামেরা"
              >
                {activeCall.videoOn ? <Video className="w-6 h-6" /> : <VideoOff className="w-6 h-6" />}
              </button>
            )}
            <button
              type="button"
              className="w-14 h-14 rounded-full bg-white/15 text-white hover:bg-white/25 flex items-center justify-center"
              title="স্পিকার"
            >
              <Volume2 className="w-6 h-6" />
            </button>
            <button
              type="button"
              onClick={endCall}
              className="w-16 h-16 rounded-full bg-rose-600 hover:bg-rose-700 text-white flex items-center justify-center"
              title="কল শেষ করুন"
            >
              <PhoneOff className="w-7 h-7" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
