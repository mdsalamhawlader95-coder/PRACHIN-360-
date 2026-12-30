import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  CameraOff,
  Ear,
  Maximize2,
  Mic,
  MicOff,
  Minimize2,
  Phone,
  PhoneOff,
  PictureInPicture2,
  RefreshCw,
  Signal,
  Speaker,
  Video,
  VideoOff,
  Volume2,
  WifiOff,
} from 'lucide-react';
import { ringtoneEngine, type AlertPrefs, type RingtoneDef } from '../../lib/ringtoneEngine';

export interface ActiveCallSession {
  callId: string;
  direction: 'outgoing' | 'incoming';
  callType: 'audio' | 'video';
  peerUid: string;
  peerName: string;
  peerPrachinId?: string;
  threadId?: number | null;
  status: 'ringing' | 'connecting' | 'connected' | 'ended' | 'unreachable';
}

export interface WaitingCallNotice {
  callId: string;
  fromUid: string;
  fromName: string;
  callType: 'audio' | 'video';
}

interface PrachinConnectCallOverlayProps {
  session: ActiveCallSession | null;
  waitingCall?: WaitingCallNotice | null;
  ringtones: RingtoneDef[];
  alertPrefs: AlertPrefs;
  onSendSignal: (payload: Record<string, unknown>) => void;
  onAcceptIncoming: (session: ActiveCallSession) => void;
  onRejectIncoming: (session: ActiveCallSession) => void;
  onEndCall: (session: ActiveCallSession, durationSeconds: number, reason?: string) => void;
  onAnswerWaiting?: () => void;
  onRejectWaiting?: () => void;
  incomingOfferSdp?: RTCSessionDescriptionInit | null;
  incomingAnswerSdp?: RTCSessionDescriptionInit | null;
  incomingIceQueue?: RTCIceCandidateInit[];
  onClearIceQueue?: () => void;
}

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ],
};

function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export const PrachinConnectCallOverlay: React.FC<PrachinConnectCallOverlayProps> = ({
  session,
  waitingCall,
  ringtones,
  alertPrefs,
  onSendSignal,
  onAcceptIncoming,
  onRejectIncoming,
  onEndCall,
  onAnswerWaiting,
  onRejectWaiting,
  incomingOfferSdp,
  incomingAnswerSdp,
  incomingIceQueue,
  onClearIceQueue,
}) => {
  const [duration, setDuration] = useState(0);
  const [micMuted, setMicMuted] = useState(false);
  const [camOff, setCamOff] = useState(false);
  const [speakerOn, setSpeakerOn] = useState(true);
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [mediaError, setMediaError] = useState('');
  const [networkQuality, setNetworkQuality] = useState<'good' | 'fair' | 'poor'>('good');
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [earDimMode, setEarDimMode] = useState(false);
  const [audioOutputs, setAudioOutputs] = useState<MediaDeviceInfo[]>([]);
  const [selectedSinkId, setSelectedSinkId] = useState('');
  const [showDeviceMenu, setShowDeviceMenu] = useState(false);
  const [flashVisualPulse, setFlashVisualPulse] = useState(false);

  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const startedOfferRef = useRef<string>('');
  const durationRef = useRef(0);

  useEffect(() => {
    durationRef.current = duration;
  }, [duration]);

  // Enumerate Bluetooth / Speaker audio output devices
  useEffect(() => {
    if (!session || !navigator.mediaDevices?.enumerateDevices) return;
    navigator.mediaDevices
      .enumerateDevices()
      .then((list) => setAudioOutputs(list.filter((d) => d.kind === 'audiooutput')))
      .catch(() => {});
  }, [session]);

  // Incoming ringtone / vibration / flash alert / screen wake lock
  useEffect(() => {
    if (!session) {
      ringtoneEngine.stopCallRingtone();
      setFlashVisualPulse(false);
      return;
    }
    if (session.direction === 'incoming' && session.status === 'ringing') {
      ringtoneEngine.startCallRingtone(ringtones, alertPrefs);
      if (alertPrefs.flashAlertEnabled) setFlashVisualPulse(true);
    } else {
      ringtoneEngine.stopCallRingtone();
      setFlashVisualPulse(false);
    }
    return () => {
      ringtoneEngine.stopCallRingtone();
    };
  }, [session?.callId, session?.direction, session?.status, ringtones, alertPrefs]);

  // Call duration timer
  useEffect(() => {
    if (!session || session.status !== 'connected') {
      if (!session) setDuration(0);
      return;
    }
    const timer = window.setInterval(() => setDuration((d) => d + 1), 1000);
    return () => window.clearInterval(timer);
  }, [session?.callId, session?.status]);

  // Proximity sensor support for ear-mode screen dim during audio calls
  useEffect(() => {
    if (!session || session.callType !== 'audio' || session.status !== 'connected') {
      setEarDimMode(false);
      return;
    }
    const handleProximity = (ev: Event) => {
      const e = ev as unknown as { near?: boolean; distance?: number };
      if (typeof e.near === 'boolean') setEarDimMode(e.near);
      else if (typeof e.distance === 'number') setEarDimMode(e.distance < 5);
    };
    window.addEventListener('deviceproximity', handleProximity);
    window.addEventListener('userproximity', handleProximity);
    return () => {
      window.removeEventListener('deviceproximity', handleProximity);
      window.removeEventListener('userproximity', handleProximity);
    };
  }, [session?.callId, session?.callType, session?.status]);

  const cleanupMedia = () => {
    if (pcRef.current) {
      try {
        pcRef.current.close();
      } catch {
        // ignore
      }
      pcRef.current = null;
    }
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
    }
    startedOfferRef.current = '';
  };

  useEffect(() => {
    if (!session) {
      cleanupMedia();
      setMediaError('');
      setMicMuted(false);
      setCamOff(false);
      setEarDimMode(false);
      return;
    }
    return () => {
      if (session.status === 'ended') cleanupMedia();
    };
  }, [session?.callId]);

  // Start WebRTC connection once call enters 'connecting' or 'connected'
  useEffect(() => {
    if (!session || (session.status !== 'connecting' && session.status !== 'connected')) return;
    if (pcRef.current) return;

    let cancelled = false;
    const initWebRtc = async () => {
      setMediaError('');
      if (!navigator.mediaDevices?.getUserMedia) {
        setMediaError('এই ব্রাউজারে অডিও/ভিডিও কল সমর্থিত নয়।');
        return;
      }

      let stream: MediaStream | null = null;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: true,
          video: session.callType === 'video' ? { facingMode } : false,
        });
      } catch (err) {
        const msg = err instanceof Error ? err.name : '';
        if (session.callType === 'video') {
          try {
            stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
            setCamOff(true);
            setMediaError('ক্যামেরা পাওয়া যায়নি বা অনুমতি দেওয়া হয়নি — অডিও মোডে চালু আছে।');
          } catch {
            setMediaError(
              msg === 'NotAllowedError'
                ? 'মাইক্রোফোন ও ক্যামেরার অনুমতি দিন।'
                : 'মাইক্রোফোন বা ক্যামেরা পাওয়া যায়নি।',
            );
            return;
          }
        } else {
          setMediaError(
            msg === 'NotAllowedError' ? 'মাইক্রোফোন ব্যবহারের অনুমতি দিন।' : 'মাইক্রোফোন পাওয়া যায়নি।',
          );
          return;
        }
      }

      if (cancelled || !stream) {
        stream?.getTracks().forEach((t) => t.stop());
        return;
      }

      localStreamRef.current = stream;
      if (localVideoRef.current) {
        localVideoRef.current.srcObject = stream;
      }

      const pc = new RTCPeerConnection(RTC_CONFIG);
      pcRef.current = pc;

      stream.getTracks().forEach((track) => pc.addTrack(track, stream!));

      pc.ontrack = (ev) => {
        const remoteStream = ev.streams[0];
        if (!remoteStream) return;
        if (remoteVideoRef.current) {
          remoteVideoRef.current.srcObject = remoteStream;
        }
        if (remoteAudioRef.current) {
          remoteAudioRef.current.srcObject = remoteStream;
          void remoteAudioRef.current.play().catch(() => {});
        }
      };

      pc.onicecandidate = (ev) => {
        if (ev.candidate) {
          onSendSignal({
            type: 'call:ice',
            callId: session.callId,
            targetUid: session.peerUid,
            threadId: session.threadId ?? null,
            callType: session.callType,
            candidate: ev.candidate.toJSON(),
          });
        }
      };

      // Monitor real WebRTC connection quality via pc.getStats()
      const statsTimer = window.setInterval(() => {
        if (!pcRef.current || pcRef.current.connectionState === 'closed') {
          window.clearInterval(statsTimer);
          return;
        }
        pcRef.current
          .getStats()
          .then((report) => {
            let rtt = 0;
            report.forEach((stat) => {
              if (stat.type === 'candidate-pair' && stat.state === 'succeeded' && stat.currentRoundTripTime) {
                rtt = stat.currentRoundTripTime;
              }
            });
            if (rtt > 0.35) setNetworkQuality('poor');
            else if (rtt > 0.15) setNetworkQuality('fair');
            else setNetworkQuality('good');
          })
          .catch(() => {});
      }, 3000);

      if (session.direction === 'outgoing' && startedOfferRef.current !== session.callId) {
        startedOfferRef.current = session.callId;
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        onSendSignal({
          type: 'call:offer',
          callId: session.callId,
          targetUid: session.peerUid,
          threadId: session.threadId ?? null,
          callType: session.callType,
          sdp: offer,
        });
      }
    };

    void initWebRtc();
    return () => {
      cancelled = true;
    };
  }, [session?.callId, session?.status]);

  // Handle incoming offer SDP (callee)
  useEffect(() => {
    const pc = pcRef.current;
    if (!pc || !session || !incomingOfferSdp || session.direction !== 'incoming') return;
    if (pc.remoteDescription) return;
    (async () => {
      try {
        await pc.setRemoteDescription(new RTCSessionDescription(incomingOfferSdp));
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        onSendSignal({
          type: 'call:answer',
          callId: session.callId,
          targetUid: session.peerUid,
          threadId: session.threadId ?? null,
          callType: session.callType,
          sdp: answer,
        });
      } catch {
        setMediaError('কল সংযোগ স্থাপন করতে সমস্যা হয়েছে।');
      }
    })();
  }, [incomingOfferSdp, session?.callId, pcRef.current]);

  // Handle incoming answer SDP (caller)
  useEffect(() => {
    const pc = pcRef.current;
    if (!pc || !session || !incomingAnswerSdp || session.direction !== 'outgoing') return;
    if (pc.remoteDescription) return;
    pc.setRemoteDescription(new RTCSessionDescription(incomingAnswerSdp)).catch(() => {});
  }, [incomingAnswerSdp, session?.callId, pcRef.current]);

  // Drain incoming ICE candidates
  useEffect(() => {
    const pc = pcRef.current;
    if (!pc || !incomingIceQueue || incomingIceQueue.length === 0 || !pc.remoteDescription) return;
    for (const c of incomingIceQueue) {
      pc.addIceCandidate(new RTCIceCandidate(c)).catch(() => {});
    }
    onClearIceQueue?.();
  }, [incomingIceQueue?.length, session?.callId]);

  if (!session) return null;

  const toggleMute = () => {
    const next = !micMuted;
    setMicMuted(next);
    localStreamRef.current?.getAudioTracks().forEach((t) => {
      t.enabled = !next;
    });
  };

  const toggleCamera = () => {
    const next = !camOff;
    setCamOff(next);
    localStreamRef.current?.getVideoTracks().forEach((t) => {
      t.enabled = !next;
    });
  };

  const switchCamera = async () => {
    if (!localStreamRef.current || session.callType !== 'video') return;
    const nextFacing = facingMode === 'user' ? 'environment' : 'user';
    try {
      const newStream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: nextFacing },
        audio: false,
      });
      const newTrack = newStream.getVideoTracks()[0];
      const oldTrack = localStreamRef.current.getVideoTracks()[0];
      const sender = pcRef.current?.getSenders().find((s) => s.track?.kind === 'video');
      if (sender && newTrack) {
        await sender.replaceTrack(newTrack);
      }
      if (oldTrack) {
        oldTrack.stop();
        localStreamRef.current.removeTrack(oldTrack);
      }
      localStreamRef.current.addTrack(newTrack);
      if (localVideoRef.current) localVideoRef.current.srcObject = localStreamRef.current;
      setFacingMode(nextFacing);
      setCamOff(false);
    } catch {
      setMediaError('ক্যামেরা পরিবর্তন করা যায়নি।');
    }
  };

  const toggleSpeaker = () => {
    const next = !speakerOn;
    setSpeakerOn(next);
    if (remoteAudioRef.current) {
      remoteAudioRef.current.muted = !next;
    }
  };

  const selectAudioOutput = async (sinkId: string) => {
    setSelectedSinkId(sinkId);
    setShowDeviceMenu(false);
    const el = remoteAudioRef.current as (HTMLAudioElement & { setSinkId?: (id: string) => Promise<void> }) | null;
    if (el?.setSinkId) {
      try {
        await el.setSinkId(sinkId);
      } catch {
        // unsupported in browser
      }
    }
  };

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement && containerRef.current) {
        await containerRef.current.requestFullscreen();
        setIsFullscreen(true);
      } else if (document.fullscreenElement) {
        await document.exitFullscreen();
        setIsFullscreen(false);
      }
    } catch {
      // ignore
    }
  };

  const togglePiP = async () => {
    try {
      if (document.pictureInPictureElement) {
        await document.exitPictureInPicture();
      } else if (remoteVideoRef.current && document.pictureInPictureEnabled) {
        await remoteVideoRef.current.requestPictureInPicture();
      }
    } catch {
      // ignore
    }
  };

  const statusLabel =
    session.status === 'ringing'
      ? session.direction === 'incoming'
        ? `ইনকামিং ${session.callType === 'video' ? 'ভিডিও' : 'অডিও'} কল...`
        : 'রিং হচ্ছে...'
      : session.status === 'connecting'
        ? 'সংযোগ স্থাপন হচ্ছে...'
        : session.status === 'unreachable'
          ? 'গ্রাহক এখন অফলাইনে আছেন'
          : formatDuration(duration);

  return (
    <div
      ref={containerRef}
      className={`fixed inset-0 z-[120] flex flex-col justify-between text-white transition-colors duration-300 ${
        flashVisualPulse ? 'animate-pulse bg-slate-900' : 'bg-gradient-to-b from-slate-950 via-emerald-950 to-slate-950'
      }`}
    >
      {/* Hidden audio element for remote WebRTC audio output / sink routing */}
      <audio ref={remoteAudioRef} autoPlay playsInline />

      {/* Ear / Proximity Screen Dim Overlay */}
      {earDimMode && (
        <button
          type="button"
          onClick={() => setEarDimMode(false)}
          className="fixed inset-0 z-[130] flex flex-col items-center justify-center bg-black/95 text-slate-400"
        >
          <Ear className="mb-3 h-10 w-10" />
          <p className="text-sm">ইয়ার-মোড (স্ক্রিন ডিম সক্রিয়)</p>
          <p className="mt-1 text-xs text-slate-500">স্ক্রিন চালু করতে ট্যাপ করুন</p>
        </button>
      )}

      {/* Remote Video Surface */}
      {session.callType === 'video' && (
        <video
          ref={remoteVideoRef}
          autoPlay
          playsInline
          className="absolute inset-0 h-full w-full object-cover opacity-90"
        />
      )}

      {/* Top Call Bar */}
      <div className="relative z-10 flex items-start justify-between bg-gradient-to-b from-black/70 to-transparent p-4">
        <div>
          <p className="text-xs font-medium tracking-wide text-emerald-300">
            Prachin Connect · {session.callType === 'video' ? 'ভিডিও কল' : 'অডিও কল'}
          </p>
          <h2 className="mt-0.5 text-xl font-bold">{session.peerName}</h2>
          {session.peerPrachinId && (
            <p className="text-xs text-slate-300">ID: {session.peerPrachinId}</p>
          )}
          <div className="mt-1.5 flex items-center gap-2 text-xs">
            <span className="rounded-full bg-white/15 px-2.5 py-0.5 font-medium backdrop-blur-sm">
              {statusLabel}
            </span>
            {session.status === 'connected' && (
              <span
                className={`flex items-center gap-1 rounded-full px-2 py-0.5 ${
                  networkQuality === 'good'
                    ? 'bg-emerald-500/25 text-emerald-200'
                    : networkQuality === 'fair'
                      ? 'bg-amber-500/25 text-amber-200'
                      : 'bg-rose-500/30 text-rose-200'
                }`}
              >
                {networkQuality === 'poor' ? <WifiOff className="h-3 w-3" /> : <Signal className="h-3 w-3" />}
                {networkQuality === 'good' ? 'ভালো নেটওয়ার্ক' : networkQuality === 'fair' ? 'মাঝারি' : 'দুর্বল'}
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2">
          {session.callType === 'video' && (
            <>
              <button
                type="button"
                onClick={togglePiP}
                className="rounded-full bg-white/15 p-2 hover:bg-white/25"
                title="Picture-in-Picture"
              >
                <PictureInPicture2 className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={toggleFullscreen}
                className="rounded-full bg-white/15 p-2 hover:bg-white/25"
                title="ফুল স্ক্রিন"
              >
                {isFullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
              </button>
            </>
          )}
          {session.callType === 'audio' && session.status === 'connected' && (
            <button
              type="button"
              onClick={() => setEarDimMode(true)}
              className="flex items-center gap-1 rounded-full bg-white/15 px-3 py-1.5 text-xs hover:bg-white/25"
              title="কানের কাছে নিলে স্ক্রিন ডিম মোড"
            >
              <Ear className="h-3.5 w-3.5" /> ইয়ার মোড
            </button>
          )}
        </div>
      </div>

      {/* Call Waiting Banner */}
      {waitingCall && (
        <div className="relative z-20 mx-4 flex items-center justify-between rounded-2xl border border-amber-400/40 bg-slate-900/90 px-4 py-3 backdrop-blur-md">
          <div>
            <p className="text-xs text-amber-300">কল ওয়েটিং</p>
            <p className="text-sm font-semibold">{waitingCall.fromName}</p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onRejectWaiting}
              className="rounded-full bg-rose-600 px-3 py-1.5 text-xs font-semibold"
            >
              কাটুন
            </button>
            <button
              type="button"
              onClick={onAnswerWaiting}
              className="rounded-full bg-emerald-600 px-3 py-1.5 text-xs font-semibold"
            >
              রিসিভ
            </button>
          </div>
        </div>
      )}

      {/* Center Avatar for Audio Call or Camera Off */}
      {(session.callType === 'audio' || camOff) && (
        <div className="relative z-10 flex flex-col items-center justify-center px-6 text-center">
          <div className="relative flex h-32 w-32 items-center justify-center rounded-full bg-emerald-700/80 text-4xl font-bold shadow-2xl ring-4 ring-emerald-400/30">
            {session.status === 'ringing' && (
              <span className="absolute inset-0 animate-ping rounded-full bg-emerald-400/20" />
            )}
            {session.peerName.slice(0, 2)}
          </div>
          {mediaError && (
            <p className="mt-4 max-w-sm rounded-xl border border-amber-400/30 bg-amber-950/60 px-4 py-2 text-xs text-amber-200">
              {mediaError}
            </p>
          )}
        </div>
      )}

      {/* Local Video Preview (PiP Corner) */}
      {session.callType === 'video' && (
        <div className="absolute right-4 bottom-28 z-20 h-36 w-24 overflow-hidden rounded-2xl border border-white/25 bg-black/70 shadow-xl sm:h-44 sm:w-32">
          <video
            ref={localVideoRef}
            autoPlay
            muted
            playsInline
            className={`h-full w-full object-cover ${facingMode === 'user' ? 'scale-x-[-1]' : ''} ${camOff ? 'opacity-20' : ''}`}
          />
          {camOff && (
            <div className="absolute inset-0 flex items-center justify-center">
              <CameraOff className="h-5 w-5 text-white/70" />
            </div>
          )}
        </div>
      )}

      {/* Audio Output Device Selector Menu */}
      {showDeviceMenu && audioOutputs.length > 0 && (
        <div className="relative z-30 mx-auto mb-2 w-72 rounded-2xl border border-white/15 bg-slate-900/95 p-2 shadow-2xl backdrop-blur-md">
          <p className="px-2 py-1 text-[11px] font-semibold text-slate-300">অডিও আউটপুট নির্বাচন করুন</p>
          {audioOutputs.map((dev, i) => (
            <button
              key={dev.deviceId || i}
              type="button"
              onClick={() => selectAudioOutput(dev.deviceId)}
              className={`flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-xs ${
                selectedSinkId === dev.deviceId ? 'bg-emerald-700/60 text-white' : 'text-slate-200 hover:bg-white/10'
              }`}
            >
              <Volume2 className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">{dev.label || `স্পিকার / ব্লুটুথ ${i + 1}`}</span>
            </button>
          ))}
        </div>
      )}

      {/* Bottom Controls */}
      <div className="relative z-10 bg-gradient-to-t from-black/85 via-black/60 to-transparent px-4 pt-6 pb-8">
        {mediaError && session.callType === 'video' && (
          <p className="mx-auto mb-3 max-w-md rounded-xl bg-amber-950/80 px-3 py-1.5 text-center text-xs text-amber-200">
            {mediaError}
          </p>
        )}

        {session.direction === 'incoming' && session.status === 'ringing' ? (
          <div className="mx-auto flex max-w-xs items-center justify-around">
            <button
              type="button"
              onClick={() => {
                ringtoneEngine.stopCallRingtone();
                onRejectIncoming(session);
              }}
              className="flex flex-col items-center gap-2"
            >
              <span className="flex h-16 w-16 items-center justify-center rounded-full bg-rose-600 shadow-lg hover:bg-rose-500">
                <PhoneOff className="h-7 w-7" />
              </span>
              <span className="text-xs font-medium text-rose-200">প্রত্যাখ্যান</span>
            </button>
            <button
              type="button"
              onClick={() => {
                ringtoneEngine.stopCallRingtone();
                onAcceptIncoming(session);
              }}
              className="flex flex-col items-center gap-2"
            >
              <span className="flex h-16 w-16 animate-bounce items-center justify-center rounded-full bg-emerald-500 shadow-lg hover:bg-emerald-400">
                {session.callType === 'video' ? <Video className="h-7 w-7" /> : <Phone className="h-7 w-7" />}
              </span>
              <span className="text-xs font-medium text-emerald-200">গ্রহণ করুন</span>
            </button>
          </div>
        ) : (
          <div className="mx-auto flex max-w-md flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={toggleMute}
              className={`flex h-12 w-12 items-center justify-center rounded-full ${
                micMuted ? 'bg-amber-500 text-slate-950' : 'bg-white/15 hover:bg-white/25'
              }`}
              title={micMuted ? 'আনমিউট' : 'মিউট'}
            >
              {micMuted ? <MicOff className="h-5 w-5" /> : <Mic className="h-5 w-5" />}
            </button>

            <button
              type="button"
              onClick={() => (audioOutputs.length > 1 ? setShowDeviceMenu((v) => !v) : toggleSpeaker())}
              className={`flex h-12 w-12 items-center justify-center rounded-full ${
                speakerOn ? 'bg-emerald-600/80' : 'bg-white/15 hover:bg-white/25'
              }`}
              title="স্পিকার / ব্লুটুথ"
            >
              <Speaker className="h-5 w-5" />
            </button>

            {session.callType === 'video' && (
              <>
                <button
                  type="button"
                  onClick={toggleCamera}
                  className={`flex h-12 w-12 items-center justify-center rounded-full ${
                    camOff ? 'bg-amber-500 text-slate-950' : 'bg-white/15 hover:bg-white/25'
                  }`}
                  title={camOff ? 'ক্যামেরা চালু' : 'ক্যামেরা বন্ধ'}
                >
                  {camOff ? <VideoOff className="h-5 w-5" /> : <Camera className="h-5 w-5" />}
                </button>
                <button
                  type="button"
                  onClick={switchCamera}
                  className="flex h-12 w-12 items-center justify-center rounded-full bg-white/15 hover:bg-white/25"
                  title="ক্যামেরা পরিবর্তন (ফ্রন্ট/ব্যাক)"
                >
                  <RefreshCw className="h-5 w-5" />
                </button>
              </>
            )}

            <button
              type="button"
              onClick={() => {
                cleanupMedia();
                onEndCall(session, durationRef.current, 'ended');
              }}
              className="flex h-14 w-14 items-center justify-center rounded-full bg-rose-600 shadow-lg hover:bg-rose-500"
              title="কল শেষ করুন"
            >
              <PhoneOff className="h-6 w-6" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
