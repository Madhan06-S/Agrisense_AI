"use client";

import React, { useState, useEffect, useRef } from "react";
import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import { motion } from "framer-motion";
import { 
  Volume2, 
  Mic, 
  MicOff, 
  Loader2,
  UploadCloud, 
  Tractor, 
  Send,
  Globe,
  Sparkles,
  ChevronDown,
  ChevronUp,
  AlertTriangle,
  TrendingUp,
  Droplets,
  Bug,
  DollarSign,
  Image as ImageIcon,
  Phone,
  Leaf,
  Calendar
} from "lucide-react";
import { Farm } from "@/components/MapComponent";
import { apiFetch } from "@/lib/api";
import { FarmerShell } from "@/components/farmer/FarmerShell";
import { getFallbackResponse } from "@/lib/intentRouter";

const queryClient = new QueryClient();


interface ChatMessage {
  id: string;
  sender: "user" | "assistant";
  text: string;
  timestamp: string;
  contextSummary?: string;
  modelUsed?: string;
  isHeuristic?: boolean;
}

interface SingleFarmAdvice {
  irrigation: "irrigate" | "skip" | "postpone" | "unknown";
  reason: string;
  soil_moisture: number | null;
  rain_48h: number | null;
  rain_forecast: number | null;
  ndvi: number | null;
  pest_risk: string;
  price: string;
  source: "live" | "archive" | "rules";
  language: string;
}

interface ActionFirst {
  action_english: string;
  reason_english: string;
  action_hindi: string;
  reason_hindi: string;
  action_tamil: string;
  reason_tamil: string;
}

interface HydratedAdvisoryCard {
  farm_id: number;
  farm_advice: SingleFarmAdvice;
  action_first: ActionFirst;
}

const EMPTY_ADVICE: SingleFarmAdvice = {
  irrigation: "unknown",
  reason: "Select a farm to see live advisory.",
  soil_moisture: null,
  rain_48h: null,
  rain_forecast: null,
  ndvi: null,
  pest_risk: "Unknown",
  price: "Not available",
  source: "rules",
  language: "en-IN"
};

function CopilotDashboardContent() {
  const [selectedFarm, setSelectedFarm] = useState<Farm | null>(null);
  const [selectedLang, setSelectedLang] = useState<"en-IN" | "hi-IN" | "ta-IN">("ta-IN");
  const [connectionState, setConnectionState] = useState<"ONLINE_LLM" | "ONLINE_RULES" | "NETWORK_ERROR" | "BACKEND_ERROR">("ONLINE_RULES");

  // Single Source Advice Object State (Default values aligned across dashboard and copilot)
  const [farmAdvice, setFarmAdvice] = useState<SingleFarmAdvice>(EMPTY_ADVICE);
  const [actionFirst, setActionFirst] = useState<ActionFirst | null>(null);

  // Chat State
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [inputText, setInputText] = useState("");
  const [isSending, setIsSending] = useState(false);
  const chatEndRef = useRef<HTMLDivElement>(null);

  // Voice Speech Recognition & Recorded Audio Fallback States
  const [isListening, setIsListening] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const recognitionRef = useRef<any>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<BlobPart[]>([]);
  const silenceCleanupRef = useRef<(() => void) | null>(null);
  const speechApiBlockedRef = useRef<boolean>(false);
  const handleSendMessageRef = useRef<((textToSend?: string, isVoiceInput?: boolean) => Promise<void>) | null>(null);
  const startRecordedVoiceInputRef = useRef<(() => Promise<void>) | null>(null);
  const selectedLangRef = useRef(selectedLang);
  selectedLangRef.current = selectedLang;

  // Leaf Disease Diagnostics States
  const [leafPhoto, setLeafPhoto] = useState<string | null>(null);
  const [isAnalyzingLeaf, setIsAnalyzingLeaf] = useState(false);
  const [leafDiagnosis, setLeafDiagnosis] = useState<any>(null);

  // Collapsible Toggles
  const [showFarmDetails, setShowFarmDetails] = useState(false);
  const [showFeaturePhone, setShowFeaturePhone] = useState(false);

  // Trilingual welcome message: only reset when the language changes, never on AI status updates.
  const welcomeLangRef = useRef<string | null>(null);
  useEffect(() => {
    if (welcomeLangRef.current === selectedLang) return;
    welcomeLangRef.current = selectedLang;

    const welcomeTexts = {
      "ta-IN": "வணக்கம்! நான் உங்கள் AgriSense உதவியாளர். உங்கள் பண்ணை அல்லது எந்தவொரு பொதுவான கேள்வியையும் கேளுங்கள்.",
      "hi-IN": "नमस्ते! मैं आपका AgriSense सहायक हूँ। अपने खेत या कोई भी सामान्य प्रश्न पूछें।",
      "en-IN": "Hello! I am your AgriSense assistant. Ask me about your farm or any general question."
    };

    setMessages([
      {
        id: "welcome-1",
        sender: "assistant",
        text: welcomeTexts[selectedLang],
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        modelUsed: connectionState === "ONLINE_LLM" ? "AI model" : "Rule-based advice",
        isHeuristic: connectionState !== "ONLINE_LLM"
      }
    ]);
  }, [selectedLang, connectionState]);

  // Scroll to bottom on new chat message
  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const stopRecordingResources = () => {
    if (silenceCleanupRef.current) {
      silenceCleanupRef.current();
      silenceCleanupRef.current = null;
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((track) => track.stop());
      mediaStreamRef.current = null;
    }
    mediaRecorderRef.current = null;
  };

  const transcribeAudioBlob = async (blob: Blob, mimeType: string) => {
    if (blob.size < 400) {
      setVoiceError("No speech detected. Please speak clearly and try again.");
      return;
    }
    setIsTranscribing(true);
    setVoiceError(null);
    try {
      const ext = mimeType.includes("mp4") ? "mp4" : mimeType.includes("ogg") ? "ogg" : "webm";
      const formData = new FormData();
      formData.append("audio", blob, `voice.${ext}`);
      formData.append("language", selectedLangRef.current);

      const apiBase = (process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000").replace(/\/$/, "");
      const token = typeof window !== "undefined" ? localStorage.getItem("access_token") : null;
      const res = await fetch(`${apiBase}/api/v1/copilot/transcribe`, {
        method: "POST",
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        body: formData,
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setVoiceError(data?.detail || data?.error || "Voice service unavailable. Please type your question.");
        return;
      }

      const transcript = typeof data?.text === "string" ? data.text.trim() : "";
      if (!transcript) {
        setVoiceError(data?.error || "Could not understand speech. Please speak again or type your question.");
        return;
      }

      setInputText(transcript);
      await handleSendMessageRef.current?.(transcript, true);
    } catch {
      setVoiceError("Could not reach voice transcription server. Please check connection or type your question.");
    } finally {
      setIsTranscribing(false);
    }
  };

  const startRecordedVoiceInput = async () => {
    stopRecordingResources();
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setVoiceError("Microphone recording is not supported in this browser. Please type your question.");
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;
      audioChunksRef.current = [];

      const supportedTypes = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg"];
      const mimeType = supportedTypes.find((type) => MediaRecorder.isTypeSupported(type)) || "";
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      const effectiveMime = recorder.mimeType || mimeType || "audio/webm";
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      recorder.onstop = () => {
        const chunks = [...audioChunksRef.current];
        audioChunksRef.current = [];
        stopRecordingResources();
        setIsListening(false);
        const audioBlob = new Blob(chunks, { type: effectiveMime });
        void transcribeAudioBlob(audioBlob, effectiveMime);
      };

      // Auto-stop shortly after speech ends (or after 10s safety limit) so farmer doesn't have to tap twice
      let silenceInterval: ReturnType<typeof setInterval> | null = null;
      let maxTimeout: ReturnType<typeof setTimeout> | null = null;
      let audioCtx: AudioContext | null = null;

      try {
        const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
        if (AudioCtx) {
          audioCtx = new AudioCtx();
          const source = audioCtx.createMediaStreamSource(stream);
          const analyser = audioCtx.createAnalyser();
          analyser.fftSize = 1024;
          source.connect(analyser);
          const data = new Uint8Array(analyser.fftSize);

          let hasSpoken = false;
          let silentMs = 0;

          silenceInterval = setInterval(() => {
            if (recorder.state !== "recording") return;
            analyser.getByteTimeDomainData(data);
            let sumSquares = 0;
            for (let i = 0; i < data.length; i++) {
              const norm = (data[i] - 128) / 128;
              sumSquares += norm * norm;
            }
            const rms = Math.sqrt(sumSquares / data.length);
            if (rms > 0.025) {
              hasSpoken = true;
              silentMs = 0;
            } else if (hasSpoken) {
              silentMs += 150;
              if (silentMs >= 1500) {
                recorder.stop();
              }
            }
          }, 150);
        }
      } catch {
        // Fallback: tap mic again to stop or wait for 10s safety limit
      }

      maxTimeout = setTimeout(() => {
        if (recorder.state === "recording") {
          recorder.stop();
        }
      }, 10000);

      silenceCleanupRef.current = () => {
        if (silenceInterval) clearInterval(silenceInterval);
        if (maxTimeout) clearTimeout(maxTimeout);
        if (audioCtx && audioCtx.state !== "closed") {
          void audioCtx.close().catch(() => {});
        }
      };

      setVoiceError(null);
      setIsListening(true);
      recorder.start(250);
    } catch (err: any) {
      stopRecordingResources();
      setIsListening(false);
      if (err?.name === "NotAllowedError" || err?.name === "PermissionDeniedError") {
        setVoiceError("Microphone permission denied in browser.");
      } else if (err?.name === "NotFoundError") {
        setVoiceError("No microphone found on this device.");
      } else {
        setVoiceError("Could not access microphone. Please check permissions or type your question.");
      }
    }
  };
  startRecordedVoiceInputRef.current = startRecordedVoiceInput;

  // Speech Recognition Setup (with MediaRecorder fallback when Web Speech is blocked, e.g. Brave)
  useEffect(() => {
    if (typeof window !== "undefined") {
      const isBrave = Boolean((navigator as any).brave);
      if (isBrave) {
        speechApiBlockedRef.current = true;
      }
      const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
      if (SpeechRecognition && !isBrave) {
        const rec = new SpeechRecognition();
        rec.continuous = false;
        rec.interimResults = false;

        rec.onstart = () => {
          setIsListening(true);
          setVoiceError(null);
        };

        rec.onresult = (event: any) => {
          const transcript = event.results[0][0].transcript;
          if (transcript.trim()) {
            setInputText(transcript);
            void handleSendMessageRef.current?.(transcript, true);
          }
        };

        rec.onerror = (event: any) => {
          setIsListening(false);
          if (event.error === "network" || event.error === "service-not-allowed") {
            speechApiBlockedRef.current = true;
            void startRecordedVoiceInputRef.current?.();
          } else if (event.error === "not-allowed") {
            setVoiceError("Microphone permission denied in browser.");
          } else if (event.error === "no-speech") {
            setVoiceError("No speech detected. Please speak again.");
          } else {
            setVoiceError(`Voice capture issue (${event.error}). Please type your question.`);
          }
        };

        rec.onend = () => {
          setIsListening(false);
        };

        recognitionRef.current = rec;
      }
    }
    return () => {
      try {
        recognitionRef.current?.abort?.();
      } catch {}
    };
  }, [selectedLang]);

  useEffect(() => {
    return () => {
      stopRecordingResources();
    };
  }, []);

  const toggleVoiceInput = () => {
    if (isTranscribing) return;
    setVoiceError(null);

    if (isListening) {
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
        mediaRecorderRef.current.stop();
      } else if (recognitionRef.current) {
        recognitionRef.current.stop();
        setIsListening(false);
      } else {
        stopRecordingResources();
        setIsListening(false);
      }
      return;
    }

    if (speechApiBlockedRef.current || !recognitionRef.current) {
      void startRecordedVoiceInput();
      return;
    }

    recognitionRef.current.lang = selectedLang;
    try {
      recognitionRef.current.start();
    } catch {
      void startRecordedVoiceInput();
    }
  };

  // Fetch real registered farms for the signed-in farmer (never read stale cached farms)
  const { data: farms = [] } = useQuery<Farm[]>({
    queryKey: ["farms"],
    queryFn: async () => {
      if (typeof window !== "undefined") {
        try {
          localStorage.removeItem("agrisense_cached_farms");
        } catch {}
      }
      try {
        const res = await apiFetch("/farms");
        const data = await res.json();
        return Array.isArray(data) ? data : [];
      } catch {
        return [];
      }
    },
  });

  // Select the first farm once on load; a manual "No farm" choice is preserved.
  const autoSelectedRef = useRef(false);
  useEffect(() => {
    if (!autoSelectedRef.current && farms.length > 0 && !selectedFarm) {
      autoSelectedRef.current = true;
      setSelectedFarm(farms[0]);
    }
  }, [farms, selectedFarm]);

  // Hydrate the priority card from live farm data (no LLM call) on load and farm change.
  const { data: hydratedCard } = useQuery<HydratedAdvisoryCard>({
    queryKey: ["advisory-card", selectedFarm?.id, selectedLang],
    enabled: Boolean(selectedFarm?.id),
    staleTime: 5 * 60 * 1000,
    queryFn: async () => {
      const res = await apiFetch(`/copilot/advisory-card/${selectedFarm!.id}?language=${selectedLang}`);
      return res.json();
    },
  });

  useEffect(() => {
    if (!selectedFarm) {
      setFarmAdvice(EMPTY_ADVICE);
      setActionFirst(null);
      return;
    }
    if (hydratedCard?.farm_id === selectedFarm.id && hydratedCard.farm_advice) {
      setFarmAdvice(hydratedCard.farm_advice);
      setActionFirst(hydratedCard.action_first ?? null);
    }
  }, [hydratedCard, selectedFarm]);

  const speakText = (text: string) => {
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
      const uttr = new SpeechSynthesisUtterance(text);
      uttr.lang = selectedLang;
      window.speechSynthesis.speak(uttr);
    }
  };

  // Send Chat Message
  const handleSendMessage = async (textToSend?: string, isVoiceInput: boolean = false) => {
    const prompt = textToSend || inputText;
    if (!prompt.trim() || isSending) return;

    const userMsg: ChatMessage = {
      id: `user-${Date.now()}`,
      sender: "user",
      text: prompt,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    };

    setMessages((prev) => [...prev, userMsg]);
    setInputText("");
    setIsSending(true);

    try {
      const res = await apiFetch("/copilot/advise", {
        method: "POST",
        body: JSON.stringify({
          farm_id: selectedFarm?.id ?? 0,
          prompt: prompt,
          language: selectedLang,
          input_type: isVoiceInput ? "voice" : "text"
        })
      });

      if (!res.ok) {
        if (res.status >= 500) {
          setConnectionState("BACKEND_ERROR");
          throw new Error(`Server error (${res.status})`);
        }
        throw new Error(`API error (${res.status})`);
      }

      const data = await res.json();
      const isLlm = data.source === "LLM_ADVISOR" || data.is_heuristic === false;
      setConnectionState(isLlm ? "ONLINE_LLM" : "ONLINE_RULES");
      if (data.farm_advice) {
        setFarmAdvice(data.farm_advice);
      }
      if (data.action_first) {
        setActionFirst(data.action_first);
      }

      const assistantReply = data.raw_text || "Advisory processed.";
      const modelName = isLlm ? (data.model_used || "AI model") : "Rule-based advice";

      const assistantMsg: ChatMessage = {
        id: `assistant-${Date.now()}`,
        sender: "assistant",
        text: assistantReply,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        contextSummary: data.context_summary || undefined,
        modelUsed: modelName,
        isHeuristic: !isLlm
      };

      setMessages((prev) => [...prev, assistantMsg]);
      speakText(assistantReply);

    } catch (err: any) {
      if (err.message.includes("Server error")) {
        setConnectionState("BACKEND_ERROR");
      } else {
        setConnectionState("NETWORK_ERROR");
      }

      // Local Rule Engine Fallback strictly following intent scoring engine and selected language
      const fallbackText = getFallbackResponse(prompt, selectedLang);


      const fallbackMsg: ChatMessage = {
        id: `assistant-${Date.now()}`,
        sender: "assistant",
        text: fallbackText,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        modelUsed: "Rule-based advice",
        isHeuristic: true
      };

      setMessages((prev) => [...prev, fallbackMsg]);
      speakText(fallbackText);
    } finally {
      setIsSending(false);
    }
  };
  handleSendMessageRef.current = handleSendMessage;

  // Handle Leaf Image Upload
  const handleLeafUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async (evt) => {
      const base64 = evt.target?.result as string;
      setLeafPhoto(base64);
      setIsAnalyzingLeaf(true);
      setLeafDiagnosis(null);

      try {
        const res = await fetch("/api/v1/copilot/diagnose-leaf", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            image_base64: base64,
            crop_type: selectedFarm?.crop_type || "Paddy",
            language: selectedLang
          })
        });

        if (!res.ok) throw new Error("Leaf diagnosis failed");
        const data = await res.json();
        setLeafDiagnosis(data.diagnosis);
      } catch (err) {
        setLeafDiagnosis(null);
      } finally {
        setIsAnalyzingLeaf(false);
      }
    };
    reader.readAsDataURL(file);
  };

  // Priority Action Text (Single Source of Truth)
  const priorityActionText = !selectedFarm
    ? (selectedLang === "ta-IN"
        ? { action: "பொதுவான கேள்வியைக் கேளுங்கள்.", reason: "எந்தவொரு விவசாயக் கேள்வியையும் கேட்கலாம்; கள வழிகாட்டுதலுக்கு பண்ணையைத் தேர்ந்தெடுக்கவும்." }
        : selectedLang === "hi-IN"
        ? { action: "कोई भी सामान्य प्रश्न पूछें।", reason: "खेत-विशिष्ट सलाह के लिए एक फार्म चुनें।" }
        : { action: "Ask any general question.", reason: "Select a farm for field-specific irrigation advice." })
    : actionFirst
    ? (selectedLang === "ta-IN"
        ? { action: actionFirst.action_tamil, reason: actionFirst.reason_tamil }
        : selectedLang === "hi-IN"
        ? { action: actionFirst.action_hindi, reason: actionFirst.reason_hindi }
        : { action: actionFirst.action_english, reason: actionFirst.reason_english })
    : { action: "Reading live field data...", reason: `Loading NDVI, soil moisture and weather for ${selectedFarm.name}.` };

  return (
    <FarmerShell>
      <div className="space-y-6">
        {/* Editorial header + farm/language selectors */}
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
          className="flex flex-col gap-4 border-b border-line pb-5 lg:flex-row lg:items-end lg:justify-between"
        >
          <div>
            <p className="text-[12px] font-medium text-muted">
              {connectionState === "ONLINE_LLM"
                ? selectedFarm
                  ? "AI assistant online · Live farm context"
                  : "AI assistant online · General questions"
                : connectionState === "NETWORK_ERROR"
                ? "Offline mode · Rule-based advice"
                : connectionState === "BACKEND_ERROR"
                ? "Rule-based advice active"
                : "Rule-based advice"}
            </p>
            <h1 className="mt-1 text-[28px] font-semibold tracking-[-0.03em] text-text sm:text-[32px]">
              Crop Copilot
            </h1>
            <p className="mt-1 text-[13.5px] text-muted">
              Speak or type in your language. Advice uses your live farm satellite and weather data.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex h-9 items-center gap-1.5 rounded-lg border border-line bg-surface px-3 text-[13px] text-text">
              <Tractor className="h-3.5 w-3.5 text-primary" />
              <select
                className="cursor-pointer bg-transparent text-text focus:outline-none [&>option]:bg-surface [&>option]:text-text"
                value={selectedFarm?.id ?? 0}
                onChange={(e) => {
                  const f = farms.find(f => f.id === Number(e.target.value));
                  setSelectedFarm(f ?? null);
                }}
              >
                <option value={0}>
                  {farms.length === 0 ? "No registered farms (general)" : "General questions"}
                </option>
                {farms.map((farm) => (
                  <option key={farm.id} value={farm.id}>
                    {farm.name} ({farm.crop_type})
                  </option>
                ))}
              </select>
            </div>

            <div className="flex h-9 items-center gap-1.5 rounded-lg border border-line bg-surface px-3 text-[13px] text-text">
              <Globe className="h-3.5 w-3.5 text-primary" />
              <select
                value={selectedLang}
                onChange={(e) => setSelectedLang(e.target.value as any)}
                className="cursor-pointer bg-transparent text-text focus:outline-none [&>option]:bg-surface [&>option]:text-text"
              >
                <option value="en-IN">English (EN)</option>
                <option value="hi-IN">हिंदी (Hindi)</option>
                <option value="ta-IN">தமிழ் (Tamil)</option>
              </select>
            </div>
          </div>
        </motion.div>

        {voiceError && (
          <div className="flex items-center justify-between gap-2 rounded-xl border border-warning/30 bg-warning-soft px-4 py-3 text-[12.5px] font-medium text-warning">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>{voiceError}</span>
            </div>
            <button onClick={() => setVoiceError(null)} className="text-xs underline">Dismiss</button>
          </div>
        )}

        {/* Asymmetric 12-col Copilot Workspace */}
        <div className="grid items-start gap-5 lg:grid-cols-12">
          {/* Left 5 cols: Voice trigger + Priority Action + Farm details */}
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4, delay: 0.05, ease: [0.22, 1, 0.36, 1] }}
            className="space-y-4 lg:col-span-5"
          >
            {/* Double-Bezel Voice & Priority Action Card */}
            <div className="rounded-2xl border border-line/80 bg-[#E7EAE4]/75 p-1.5">
              <section className="space-y-5 rounded-[13px] border border-line bg-surface p-5 text-text">
                <div className="flex flex-col items-center justify-center space-y-2.5 py-2 text-center">
                  <button
                    onClick={toggleVoiceInput}
                    disabled={isTranscribing}
                    className={`flex h-20 w-20 cursor-pointer flex-col items-center justify-center rounded-full transition-all duration-300 active:scale-[0.97] disabled:cursor-wait disabled:opacity-80 ${
                      isListening
                        ? "bg-problem text-on-primary ring-4 ring-problem/25"
                        : isTranscribing
                        ? "bg-primary/80 text-on-primary ring-4 ring-primary/20"
                        : "bg-primary text-on-primary shadow-sm hover:bg-primary-strong"
                    }`}
                    title={isListening ? "Tap to stop and send" : "Click to speak"}
                  >
                    {isTranscribing ? (
                      <Loader2 className="h-7 w-7 animate-spin" />
                    ) : isListening ? (
                      <MicOff className="h-7 w-7 animate-pulse" />
                    ) : (
                      <Mic className="h-7 w-7" />
                    )}
                    <span className="mt-1 text-[9.5px] font-semibold uppercase tracking-wide">
                      {isTranscribing ? "Sending" : isListening ? "Stop" : "Speak"}
                    </span>
                  </button>
                  <p className="text-[12px] text-muted">
                    {isTranscribing
                      ? "Converting speech to text..."
                      : isListening
                      ? `Listening now in ${selectedLang === "hi-IN" ? "Hindi" : selectedLang === "ta-IN" ? "Tamil" : "English"}... tap again to send`
                      : "Tap the microphone to ask about your crop"}
                  </p>
                </div>

                {/* Priority Action Card */}
                <div className="space-y-3 rounded-xl border border-line bg-surface-2/60 p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-primary">
                        Priority Action
                      </span>
                      <h2 className="mt-1.5 text-[16px] font-semibold leading-snug text-text">
                        {priorityActionText.action}
                      </h2>
                      <p className="mt-1 text-[12.5px] leading-relaxed text-muted">
                        <strong className="font-medium text-text">Why:</strong> {priorityActionText.reason}
                      </p>
                    </div>

                    <button
                      onClick={() => speakText(`${priorityActionText.action} ${priorityActionText.reason}`)}
                      className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-[12px] font-medium text-text transition-colors hover:bg-surface-2 active:scale-[0.98]"
                    >
                      <Volume2 className="h-3.5 w-3.5 text-primary" />
                      <span>Listen</span>
                    </button>
                  </div>
                </div>
              </section>
            </div>

            {/* Collapsed Farm Details */}
            <section className="overflow-hidden rounded-xl border border-line bg-surface">
              <button
                onClick={() => setShowFarmDetails(!showFarmDetails)}
                className="flex w-full cursor-pointer items-center justify-between bg-surface p-4 text-left transition-colors hover:bg-surface-2/60"
              >
                <div>
                  <h3 className="text-[14.5px] font-semibold text-text">Farm details &amp; leaf check</h3>
                  <p className="text-[12px] text-muted">Pest risk, irrigation, prices, and leaf photo scan</p>
                </div>
                <div className="flex items-center gap-1 text-[12px] font-medium text-primary">
                  <span>{showFarmDetails ? "Hide" : "Open"}</span>
                  {showFarmDetails ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                </div>
              </button>

              {showFarmDetails && (
                <div className="space-y-2.5 border-t border-line p-4 text-[12.5px]">
                  <div className="flex items-center justify-between rounded-lg border border-line bg-surface-2/40 px-3 py-2.5">
                    <div className="flex items-center gap-2 text-muted">
                      <TrendingUp className="h-3.5 w-3.5 text-primary" />
                      <span className="font-medium text-text">Yield estimation</span>
                    </div>
                    <span className="text-muted">Not available</span>
                  </div>

                  <div className="flex items-center justify-between rounded-lg border border-line bg-surface-2/40 px-3 py-2.5">
                    <div className="flex items-center gap-2 text-muted">
                      <Bug className="h-3.5 w-3.5 text-primary" />
                      <span className="font-medium text-text">Pest risk</span>
                    </div>
                    <span className="font-semibold text-text">{farmAdvice.pest_risk}</span>
                  </div>

                  <div className="flex items-center justify-between rounded-lg border border-line bg-surface-2/40 px-3 py-2.5">
                    <div className="flex items-center gap-2 text-muted">
                      <Droplets className="h-3.5 w-3.5 text-info" />
                      <span className="font-medium text-text">Irrigation</span>
                    </div>
                    <span className="font-medium text-text">
                      {farmAdvice.irrigation === "unknown"
                        ? "Reading unavailable"
                        : farmAdvice.irrigation === "postpone"
                        ? "Postpone irrigation"
                        : farmAdvice.irrigation === "irrigate"
                        ? "Irrigate today"
                        : "No irrigation needed"}
                      {typeof farmAdvice.rain_48h === "number" && farmAdvice.rain_48h > 0 ? ` (${farmAdvice.rain_48h}mm)` : ""}
                    </span>
                  </div>

                  <div className="flex items-center justify-between rounded-lg border border-line bg-surface-2/40 px-3 py-2.5">
                    <div className="flex items-center gap-2 text-muted">
                      <DollarSign className="h-3.5 w-3.5 text-muted" />
                      <span className="font-medium text-text">Market &amp; MSP</span>
                    </div>
                    <span className="font-medium text-text">{farmAdvice.price}</span>
                  </div>

                  <div className="border-t border-line pt-3">
                    <div className="mb-2 flex items-center justify-between">
                      <div className="flex items-center gap-1.5">
                        <ImageIcon className="h-4 w-4 text-primary" />
                        <span className="font-semibold text-text">Leaf disease scanner</span>
                      </div>
                      <span className="rounded border border-line bg-surface-2 px-2 py-0.5 text-[10.5px] font-medium text-muted">
                        Beta
                      </span>
                    </div>

                    <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-line-strong bg-surface-2/50 p-3.5 transition-colors hover:border-primary/50 hover:bg-surface-2">
                      <input type="file" accept="image/*" className="hidden" onChange={handleLeafUpload} />
                      <UploadCloud className="mb-1 h-5 w-5 text-primary" />
                      <span className="text-[12px] font-medium text-primary">Upload leaf photo</span>
                    </label>

                    {leafDiagnosis && (
                      <div className="mt-2 space-y-1 rounded-lg border border-ok/30 bg-ok-soft p-3 text-xs">
                        <div className="flex justify-between font-semibold">
                          <span className="text-ok">{leafDiagnosis.disease_name}</span>
                          <span className="text-muted">{Math.round((leafDiagnosis.confidence || 0.88) * 100)}% match</span>
                        </div>
                        <p className="text-[11.5px] text-text"><strong>Treatment:</strong> {leafDiagnosis.treatment_english}</p>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </section>

            {/* Feature Phone Simulator (Collapsed) */}
            <section className="overflow-hidden rounded-xl border border-line bg-surface">
              <button
                onClick={() => setShowFeaturePhone(!showFeaturePhone)}
                className="flex w-full cursor-pointer items-center justify-between bg-surface p-4 text-left transition-colors hover:bg-surface-2/60"
              >
                <div className="flex items-center gap-2.5">
                  <Phone className="h-4 w-4 text-primary" />
                  <div>
                    <h3 className="text-[14px] font-semibold text-text">Feature phone (*99*4#)</h3>
                    <p className="text-[11.5px] text-muted">SMS &amp; USSD preview for keypad phones</p>
                  </div>
                </div>
                <div className="flex items-center gap-1 text-[12px] font-medium text-primary">
                  <span>{showFeaturePhone ? "Hide" : "Show"}</span>
                  {showFeaturePhone ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                </div>
              </button>
              {showFeaturePhone && (
                <div className="border-t border-line p-4 text-xs text-muted">
                  USSD flow available for keypad phones without internet access.
                </div>
              )}
            </section>
          </motion.div>

          {/* Right 7 cols: Chat Assistant inside Double-Bezel */}
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4, delay: 0.1, ease: [0.22, 1, 0.36, 1] }}
            className="rounded-2xl border border-line/80 bg-[#E7EAE4]/75 p-1.5 lg:col-span-7"
          >
            <section className="overflow-hidden rounded-[13px] border border-line bg-surface">
              <div className="flex items-center justify-between border-b border-line px-5 py-3.5">
                <div>
                  <h2 className="text-[15px] font-semibold text-text">Farm Chat Assistant</h2>
                  <p className="text-[12px] text-muted">
                    {connectionState === "ONLINE_LLM"
                      ? "AI assistant active"
                      : connectionState === "NETWORK_ERROR"
                      ? "Offline rules active"
                      : connectionState === "BACKEND_ERROR"
                      ? "Rule-based advice active"
                      : "Rule-based advice active"}
                  </p>
                </div>
                <span className="rounded-md border border-line bg-surface-2 px-2.5 py-1 text-[11.5px] font-semibold tabular-nums text-text">
                  {messages.length} messages
                </span>
              </div>

              <div className="h-[400px] space-y-3 overflow-y-auto bg-surface-2/35 p-4">
                {messages.map((msg) => (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${msg.sender === "user" ? "items-end" : "items-start"}`}
                  >
                    <div
                      className={`max-w-[85%] space-y-2 rounded-xl p-3.5 text-[13.5px] leading-relaxed ${
                        msg.sender === "user"
                          ? "rounded-br-none bg-primary font-medium text-on-primary"
                          : "rounded-bl-none border border-line bg-surface text-text shadow-xs"
                      }`}
                    >
                      <p className="whitespace-pre-line">{msg.text}</p>

                      <div
                        className={`flex items-center justify-between gap-2 border-t pt-1.5 text-[10.5px] ${
                          msg.sender === "user" ? "border-white/20 text-white/80" : "border-line text-muted"
                        }`}
                      >
                        <span>{msg.timestamp}</span>
                        {msg.sender === "assistant" && (
                          <button
                            onClick={() => speakText(msg.text)}
                            className="flex items-center gap-1 font-medium text-muted transition-colors hover:text-primary"
                          >
                            <Volume2 className="h-3 w-3" /> Listen
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                ))}

                {isSending && (
                  <div className="flex items-start gap-2">
                    <div className="flex items-center gap-2 rounded-xl border border-line bg-surface p-3 text-xs font-medium text-muted animate-pulse">
                      <Sparkles className="h-4 w-4 animate-spin text-primary" />
                      <span>Checking farm records...</span>
                    </div>
                  </div>
                )}
                <div ref={chatEndRef} />
              </div>

              {/* Quick-Ask Text Chips */}
              <div className="flex items-center gap-2 overflow-x-auto border-t border-line bg-surface px-4 py-2.5">
                <span className="whitespace-nowrap text-[11px] font-medium text-muted">Quick ask:</span>
                {(selectedLang === "ta-IN" ? [
                  { label: "பயிர் வளர்ச்சி", query: "பயிர் வளர்ச்சி எவ்வாறு உள்ளது?" },
                  { label: "பூச்சி ஆபத்து", query: "பூச்சி ஆபத்து எவ்வளவு உள்ளது?" },
                  { label: "பாசனம் தேவையா?", query: "இன்று பாசனம் செய்ய வேண்டுமா?" },
                  { label: "சந்தை விலை", query: "சந்தை நெல் விலை என்ன?" },
                  { label: "இன்றைய தேதி", query: "இன்றைய தேதி என்ன?" }
                ] : selectedLang === "hi-IN" ? [
                  { label: "फसल स्वास्थ्य", query: "मेरी फसल का स्वास्थ्य कैसा है?" },
                  { label: "कीट जोखिम", query: "कीट जोखिम कितना है?" },
                  { label: "क्या सिंचाई करें?", query: "क्या आज सिंचाई करनी चाहिए?" },
                  { label: "मंडी भाव", query: "मंडी में धान का भाव क्या है?" },
                  { label: "आज की तारीख", query: "आज की तारीख क्या है?" }
                ] : [
                  { label: "Crop Health", query: "How is my crop health and vigor?" },
                  { label: "Pest Risk", query: "What is the pest risk level this week?" },
                  { label: "Irrigate Today?", query: "Should I irrigate my field today?" },
                  { label: "Market Price", query: "What is the current Paddy Mandi price vs MSP?" },
                  { label: "Today's Date", query: "What is today's date?" }
                ]).map((chip, idx) => {
                  const ChipIcon = [Leaf, Bug, Droplets, DollarSign, Calendar][idx] ?? Leaf;
                  return (
                    <button
                      key={idx}
                      onClick={() => handleSendMessage(chip.query)}
                      disabled={isSending}
                      className="flex cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg border border-line bg-surface-2/60 px-2.5 py-1 text-[12px] font-medium text-text transition-colors hover:border-primary/40 hover:bg-primary-soft hover:text-primary"
                    >
                      <ChipIcon className="h-3.5 w-3.5 shrink-0 text-primary" />
                      {chip.label}
                    </button>
                  );
                })}
              </div>

              {/* Chat Input Bar */}
              <div className="flex items-center gap-2 border-t border-line bg-surface p-3">
                <button
                  onClick={toggleVoiceInput}
                  disabled={isTranscribing}
                  className={`flex shrink-0 cursor-pointer items-center justify-center rounded-lg p-2.5 transition-colors disabled:cursor-wait disabled:opacity-70 ${
                    isListening
                      ? "animate-pulse bg-problem text-on-primary"
                      : "border border-line bg-surface-2 text-primary hover:bg-primary-soft"
                  }`}
                  title={isListening ? "Stop and send voice question" : "Speak question"}
                >
                  {isTranscribing ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : isListening ? (
                    <MicOff className="h-4 w-4" />
                  ) : (
                    <Mic className="h-4 w-4" />
                  )}
                </button>

                <input
                  type="text"
                  placeholder={isTranscribing ? "Converting speech to text..." : isListening ? "Listening... Speak now" : "Ask copilot..."}
                  value={inputText}
                  onChange={(e) => setInputText(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && handleSendMessage()}
                  disabled={isSending}
                  className="flex-1 rounded-lg border border-line bg-surface px-3.5 py-2 text-[13.5px] text-text focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
                />

                <button
                  onClick={() => handleSendMessage()}
                  disabled={isSending || !inputText.trim()}
                  className="shrink-0 cursor-pointer rounded-lg bg-primary p-2.5 text-on-primary transition-colors hover:bg-primary-strong disabled:opacity-45"
                >
                  <Send className="h-4 w-4" />
                </button>
              </div>
            </section>
          </motion.div>
        </div>
      </div>
    </FarmerShell>
  );
}

export default function CopilotPage() {
  return (
    <QueryClientProvider client={queryClient}>
      <CopilotDashboardContent />
    </QueryClientProvider>
  );
}
