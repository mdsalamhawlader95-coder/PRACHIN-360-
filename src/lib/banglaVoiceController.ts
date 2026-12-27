export const PRACHIN_VOICE_CONFIG = { lang: "bn-BD", rate: 0.82, pitch: 1.0, autoPlay: false };

export function createBanglaVoiceController(onStatusChange?: (status: { available: boolean; reason?: string; voiceName?: string; providerName?: string }) => void) {
  let voiceEnabledByUser = false;
  let selectedVoice: SpeechSynthesisVoice | null = null;
  let providerName = "web_speech_bn_bd";

  function resolveBanglaVoice() {
    if (!("speechSynthesis" in window)) {
      providerName = "tts_config_required";
      onStatusChange?.({ available: false, reason: "Browser TTS নেই। সার্ভার/ক্লাউড বাংলা TTS কনফিগার করুন।" });
      return null;
    }
    const voices = window.speechSynthesis.getVoices() || [];
    const bnVoice = voices.find((v) => v.lang === "bn-BD") || voices.find((v) => v.lang?.toLowerCase().startsWith("bn"));
    if (!bnVoice) {
      providerName = "tts_config_required";
      onStatusChange?.({ available: false, reason: "bn-BD Voice পাওয়া যায়নি। TTS Provider কনফিগার করুন।" });
      return null;
    }
    selectedVoice = bnVoice;
    providerName = `web_speech:${bnVoice.name}`;
    onStatusChange?.({ available: true, voiceName: bnVoice.name, providerName });
    return bnVoice;
  }

  return {
    enableAudioOnFirstClick() { voiceEnabledByUser = true; resolveBanglaVoice(); },
    getProvider: () => providerName,
    speakText(fullText: string) {
      if (!voiceEnabledByUser || !fullText) return;
      const voice = selectedVoice || resolveBanglaVoice();
      if (!voice) return;
      window.speechSynthesis.cancel();
      fullText.replace(/([।?!])/g, "$1|").split("|").map((s) => s.trim()).filter(Boolean).forEach((sentence) => {
        const u = new SpeechSynthesisUtterance(sentence);
        u.voice = voice; u.lang = PRACHIN_VOICE_CONFIG.lang; u.rate = PRACHIN_VOICE_CONFIG.rate; u.pitch = PRACHIN_VOICE_CONFIG.pitch;
        window.speechSynthesis.speak(u);
      });
    },
  };
}

export const ADMIN_BADGE_CLASSES = {
  HUMAN_STYLE_BN: "bg-green-100 text-green-800",
  LIVE_HUMAN_AGENT: "bg-blue-100 text-blue-800",
  AI_PROCESSING: "bg-yellow-100 text-yellow-800",
  WAITING_FOR_HUMAN: "bg-orange-100 text-orange-800",
};
