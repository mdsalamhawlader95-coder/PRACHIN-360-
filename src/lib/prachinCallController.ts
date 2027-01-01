export interface CallSignalMessage {
  type: 'offer' | 'answer' | 'ice' | 'hangup';
  roomId: string;
  fromDevice: 'pc' | 'mobile';
  payload: unknown;
}

export class PrachinCallController {
  private pc: RTCPeerConnection;
  private localStream: MediaStream | null = null;
  private facingMode: 'user' | 'environment' = 'user';
  private speakerEnabled = true;

  constructor(
    private sendSignal: (msg: CallSignalMessage) => void,
    private roomId: string,
    private deviceType: 'pc' | 'mobile',
    private onRemoteStream: (stream: MediaStream) => void
  ) {
    this.pc = new RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] });
    this.pc.onicecandidate = (e) => {
      if (e.candidate) this.sendSignal({ type: 'ice', roomId: this.roomId, fromDevice: this.deviceType, payload: e.candidate });
    };
    this.pc.ontrack = (e) => {
      if (e.streams[0]) this.onRemoteStream(e.streams[0]);
    };
  }

  async startCall(video = true) {
    this.localStream = await navigator.mediaDevices.getUserMedia({
      audio: true,
      video: video ? { facingMode: this.facingMode } : false,
    });
    this.localStream.getTracks().forEach((t) => this.pc.addTrack(t, this.localStream!));
    const offer = await this.pc.createOffer();
    await this.pc.setLocalDescription(offer);
    this.sendSignal({ type: 'offer', roomId: this.roomId, fromDevice: this.deviceType, payload: offer });
  }

  async switchCamera() {
    if (!this.localStream) return;
    this.facingMode = this.facingMode === 'user' ? 'environment' : 'user';
    const nextStream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: this.facingMode } });
    const nextTrack = nextStream.getVideoTracks()[0];
    const sender = this.pc.getSenders().find((s) => s.track?.kind === 'video');
    await sender?.replaceTrack(nextTrack);
  }

  toggleSpeaker(mediaEl: HTMLAudioElement | HTMLVideoElement) {
    this.speakerEnabled = !this.speakerEnabled;
    if ('setSinkId' in mediaEl && typeof mediaEl.setSinkId === 'function') {
      void mediaEl.setSinkId(this.speakerEnabled ? 'default' : 'communications');
    }
    return this.speakerEnabled;
  }

  triggerRingAndVibration(ringtoneEl?: HTMLAudioElement) {
    if (navigator.vibrate) navigator.vibrate([300, 150, 300, 150, 600]);
    void ringtoneEl?.play().catch(() => {});
  }

  hangup() {
    this.localStream?.getTracks().forEach((t) => t.stop());
    this.pc.close();
    this.sendSignal({ type: 'hangup', roomId: this.roomId, fromDevice: this.deviceType, payload: null });
  }
}
