"use client";

import React, { useState, useEffect, useRef } from "react";
import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import { 
  Volume2, 
  Mic, 
  MicOff, 
  UploadCloud, 
  Tractor, 
  ArrowLeft, 
  Send,
  Globe,
  Sparkles,
  ChevronDown,
  ChevronUp,
  AlertTriangle,
  RefreshCw,
  TrendingUp,
  Droplets,
  Bug,
  DollarSign,
  Image as ImageIcon,
  CheckCircle2,
  Phone,
  Leaf,
  Calendar
} from "lucide-react";
import { Farm } from "@/components/MapComponent";
import Link from "next/link";
import USSDFeaturePhoneSimulator from "@/components/USSDFeaturePhoneSimulator";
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

  // Voice Speech Recognition States
  const [isListening, setIsListening] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const recognitionRef = useRef<any>(null);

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

  // Speech Recognition Setup
  useEffect(() => {
    if (typeof window !== "undefined") {
      const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
      if (SpeechRecognition) {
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
            handleSendMessage(transcript, true);
          }
        };

        rec.onerror = (event: any) => {
          setIsListening(false);
          if (event.error === "not-allowed" || event.error === "service-not-allowed") {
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
  }, [selectedLang]);

  const toggleVoiceInput = () => {
    setVoiceError(null);
    if (!recognitionRef.current) {
      setVoiceError("Speech recognition is not supported in this browser. Please use Chrome/Edge.");
      return;
    }

    if (isListening) {
      recognitionRef.current.stop();
      setIsListening(false);
    } else {
      recognitionRef.current.lang = selectedLang;
      try {
        recognitionRef.current.start();
      } catch (err) {
        setVoiceError("Microphone busy. Please try clicking again.");
        setIsListening(false);
      }
    }
  };

  // Fetch Farms
  const { data: farms = [] } = useQuery<Farm[]>({
    queryKey: ["farms"],
    queryFn: async () => {
      try {
        const token = localStorage.getItem("access_token");
        const headers: Record<string, string> = {};
        if (token) headers["Authorization"] = `Bearer ${token}`;

        const res = await fetch("/api/v1/farms", { headers });
        if (!res.ok) throw new Error(`Farm API Error (${res.status})`);
        return await res.json();
      } catch (err: any) {
        const cached = localStorage.getItem("agrisense_cached_farms");
        return cached ? JSON.parse(cached) : [];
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
      const res = await fetch(`/api/v1/copilot/advisory-card/${selectedFarm!.id}?language=${selectedLang}`);
      if (!res.ok) throw new Error(`Advisory card error (${res.status})`);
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
      const res = await fetch("/api/v1/copilot/advise", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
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
    <div className="min-h-screen text-cream font-sans pb-12">
      {/* Top Header */}
      <header className="sticky top-0 z-40 border-b border-white/10 bg-[rgba(8,20,15,0.55)] backdrop-blur-2xl">
        <div className="mx-auto flex min-h-16 max-w-[1100px] flex-wrap items-center justify-between gap-3 px-4 py-2 sm:px-6 md:py-0">
          <div className="flex min-w-0 items-center gap-3">
            <Link
              href="/dashboard/farmer"
              className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-line text-muted transition-colors hover:border-gold/50 hover:text-gold"
              aria-label="Back to overview"
            >
              <ArrowLeft className="h-4 w-4" />
            </Link>
            <span aria-hidden="true" className="h-4 w-px bg-line" />
            <Link href="/dashboard/farmer" className="flex items-center gap-2.5" aria-label="AgriSense AI home">
              <span className="relative grid h-8 w-8 place-items-center rounded-full border border-line">
                <span className="h-2 w-2 rounded-full bg-gold" />
              </span>
              <span className="font-serif text-lg leading-none tracking-tight">
                AgriSense <em className="text-gold">AI</em>
              </span>
            </Link>
            <span className="hidden text-[11px] uppercase tracking-[0.14em] text-muted sm:block">
              Copilot
            </span>
          </div>

          <div className="flex items-center gap-2">
            {/* Farm Selector */}
            <div className="farmer-surface-soft flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs text-cream">
              <Tractor className="h-3.5 w-3.5 text-gold" />
              <select
                className="cursor-pointer bg-transparent text-cream focus:outline-none [&>option]:bg-surface [&>option]:text-cream"
                value={selectedFarm?.id ?? 0}
                onChange={(e) => {
                  const f = farms.find(f => f.id === Number(e.target.value));
                  setSelectedFarm(f ?? null);
                }}
              >
                <option value={0}>No farm (general questions)</option>
                {farms.map((farm) => (
                  <option key={farm.id} value={farm.id}>
                    {farm.name} ({farm.crop_type})
                  </option>
                ))}
              </select>
            </div>

            {/* Language Selector */}
            <div className="farmer-surface-soft flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs text-cream">
              <Globe className="h-3.5 w-3.5 text-gold" />
              <select
                value={selectedLang}
                onChange={(e) => setSelectedLang(e.target.value as any)}
                className="cursor-pointer bg-transparent text-cream focus:outline-none [&>option]:bg-surface [&>option]:text-cream"
              >
                <option value="en-IN">English (EN)</option>
                <option value="hi-IN">हिंदी (Hindi)</option>
                <option value="ta-IN">தமிழ் (Tamil)</option>
              </select>
            </div>
          </div>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="mx-auto w-full max-w-[1100px] px-4 pb-16 sm:px-6">

        <section className="border-b border-line py-10 sm:py-12">
          <p className="ds-label">AI agronomy copilot</p>
          <h1 className="mt-3 max-w-[20ch] font-serif text-[clamp(2.2rem,4vw,3.25rem)] leading-[1.06] tracking-[-0.015em] text-balance">
            Ask about your <em className="text-gold">farm</em>, in your language.
          </h1>
          <p className="mt-3 max-w-[54ch] text-[17px] leading-relaxed text-muted">
            Speak or type. The copilot reads your live farm data and answers in plain words.
          </p>
          <p className="mt-2 text-xs text-muted">
            {connectionState === "ONLINE_LLM"
              ? selectedFarm
                ? "AI assistant online · based on live farm data"
                : "AI assistant online · general questions"
              : connectionState === "NETWORK_ERROR"
              ? "Offline mode · rule-based advice"
              : connectionState === "BACKEND_ERROR"
              ? "Server error (500) · rule-based advice"
              : "Rule-based advice · based on archive data"}
          </p>
        </section>

        <div className="mt-8 space-y-6">

        {/* SECTION (a): HERO VOICE CONTROL + PRIORITY ACTION */}
        <section className="space-y-5 rounded-xl border border-line bg-surface p-6 text-cream">
          <div className="flex flex-col items-center justify-center space-y-3 py-2 text-center">
            <button
              onClick={toggleVoiceInput}
              className={`w-24 h-24 rounded-full flex flex-col items-center justify-center transition-all shadow-xl cursor-pointer ${
                isListening
                  ? "bg-problem text-bg animate-bounce ring-8 ring-problem/30"
                  : "bg-gold hover:bg-cream text-bg"
              }`}
              title="Click to speak"
            >
              {isListening ? (
                <MicOff className="w-10 h-10 animate-pulse" />
              ) : (
                <Mic className="w-10 h-10" />
              )}
              <span className="text-[10px] font-extrabold uppercase mt-1">
                {isListening ? "Listening..." : "Tap to Speak"}
              </span>
            </button>
            <p className="text-xs text-muted">
              {isListening
                ? "Listening now... Speak your question in " + (selectedLang === "hi-IN" ? "Hindi" : selectedLang === "ta-IN" ? "Tamil" : "English")
                : "Tap the microphone to ask questions about your farm"}
            </p>
          </div>

          {/* Priority Action Card (Single Advice Source) */}
          <div className="rounded-lg border border-line bg-surface-2 p-4 space-y-3">
            <div className="flex justify-between items-start gap-4">
              <div>
                <span className="text-[10px] uppercase tracking-[0.14em] text-gold">
                  Priority Action
                </span>
                <h3 className="mt-2 font-serif text-xl leading-snug text-cream">
                  {priorityActionText.action}
                </h3>
                <p className="text-xs text-muted mt-1 leading-relaxed">
                  <strong className="text-muted">Why:</strong> {priorityActionText.reason}
                </p>
              </div>

              <button
                onClick={() => speakText(`${priorityActionText.action} ${priorityActionText.reason}`)}
                className="p-2.5 bg-gold hover:bg-cream text-bg rounded-lg flex items-center gap-1.5 text-xs font-bold shrink-0 transition cursor-pointer shadow-xs"
              >
                <Volume2 className="w-4 h-4" />
                <span>Listen</span>
              </button>
            </div>
          </div>
        </section>

        {/* Voice Error Notification Banner */}
        {voiceError && (
          <div className="bg-goldsoft border border-gold/30 p-3 rounded-xl flex items-center justify-between text-xs text-gold font-semibold shadow-2xs">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-gold flex-shrink-0" />
              <span>{voiceError}</span>
            </div>
            <button onClick={() => setVoiceError(null)} className="text-gold hover:text-gold text-xs underline">Dismiss</button>
          </div>
        )}

        {/* SECTION (b): CHAT ASSISTANT STREAM */}
        <section className="bg-surface border border-line rounded-2xl shadow-2xs overflow-hidden">
          <div className="p-4 border-b border-line bg-surface/40 flex justify-between items-center">
            <div>
              <h2 className="font-serif text-xl text-cream">Farm Chat Assistant</h2>
              <p className="text-xs text-muted font-medium">
                {connectionState === "ONLINE_LLM" 
                  ? "AI assistant active" 
                  : connectionState === "NETWORK_ERROR"
                  ? "Failed to reach AI Copilot server (Offline rules active)"
                  : connectionState === "BACKEND_ERROR"
                  ? "Server error (500). Rule-based advice active"
                  : "Rule-based advice active"}
              </p>
            </div>
            <span className="text-xs text-cream font-bold bg-surface px-2.5 py-1 rounded-lg border border-line">
              {messages.length} messages
            </span>
          </div>

          <div className="p-4 h-[380px] overflow-y-auto space-y-3 bg-surface/30">
            {messages.map((msg) => (
              <div 
                key={msg.id} 
                className={`flex flex-col ${msg.sender === "user" ? "items-end" : "items-start"}`}
              >
                <div 
                  className={`max-w-[85%] rounded-2xl p-3.5 shadow-2xs space-y-2 text-sm leading-relaxed ${
                    msg.sender === "user"
                      ? "bg-gold text-bg rounded-br-none font-medium"
                      : "bg-surface text-cream border border-line rounded-bl-none"
                  }`}
                >
                  <p className="whitespace-pre-line">{msg.text}</p>
                  
                  <div className={`text-[10px] flex items-center justify-between gap-2 border-t pt-1.5 ${
                    msg.sender === "user" ? "text-bg/70 border-bg/20" : "text-muted border-line"
                  }`}>
                    <span>{msg.timestamp}</span>
                    {msg.sender === "assistant" && (
                      <button 
                        onClick={() => speakText(msg.text)}
                        className="flex items-center gap-1 font-medium text-muted transition-colors hover:text-gold"
                      >
                        <Volume2 className="w-3 h-3" /> Listen
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))}

            {isSending && (
              <div className="flex items-start gap-2">
                <div className="bg-surface border border-line p-3 rounded-xl text-xs text-muted font-semibold flex items-center gap-2 shadow-2xs animate-pulse">
                  <Sparkles className="w-4 h-4 text-gold animate-spin" />
                  <span>Processing farm prompt...</span>
                </div>
              </div>
            )}
            <div ref={chatEndRef} />
          </div>

          {/* Quick-Ask Text Chips in Selected Language */}
          <div className="p-3 bg-surface border-t border-line flex items-center gap-2 overflow-x-auto">
            <span className="text-[11px] font-bold text-muted whitespace-nowrap">Quick ask:</span>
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
                  className="bg-surface hover:bg-surface-2 text-gold border border-gold/20 px-3 py-1 rounded-md text-xs font-semibold whitespace-nowrap transition cursor-pointer flex items-center gap-1.5"
                >
                  <ChipIcon className="w-3.5 h-3.5 shrink-0" />
                  {chip.label}
                </button>
              );
            })}
          </div>

          {/* Chat Input Bar */}
          <div className="p-3 bg-surface border-t border-line flex items-center gap-2">
            <button
              onClick={toggleVoiceInput}
              className={`p-2.5 rounded-xl flex items-center justify-center transition shrink-0 ${
                isListening
                  ? "bg-problem text-bg animate-pulse"
                  : "bg-surface-2 text-gold hover:bg-surface-2"
              }`}
              title={isListening ? "Stop voice input" : "Speak question"}
            >
              {isListening ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
            </button>

            <input
              type="text"
              placeholder={isListening ? "Listening... Speak now!" : "Ask copilot..."}
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && handleSendMessage()}
              disabled={isSending}
              className="flex-1 bg-surface border border-line rounded-xl px-4 py-2 text-sm text-cream focus:outline-none focus:ring-2 focus:ring-gold/30 font-medium"
            />

            <button
              onClick={() => handleSendMessage()}
              disabled={isSending || !inputText.trim()}
              className="bg-gold text-bg p-2.5 rounded-xl hover:bg-cream transition disabled:opacity-50 shrink-0 shadow-xs cursor-pointer"
            >
              <Send className="w-5 h-5" />
            </button>
          </div>
        </section>

        {/* SECTION (c): COLLAPSED FARM DETAILS (Plain Rows reading from single advice object) */}
        <section className="bg-surface border border-line rounded-2xl shadow-2xs overflow-hidden">
          <button
            onClick={() => setShowFarmDetails(!showFarmDetails)}
            className="w-full p-4 bg-surface hover:bg-surface-2 transition flex justify-between items-center text-left cursor-pointer"
          >
            <div>
              <h3 className="font-serif text-xl text-cream">Farm details</h3>
              <p className="text-xs text-muted font-medium">Yield, pest risk, irrigation schedule and market summary</p>
            </div>
            <div className="flex items-center gap-1 text-xs font-semibold text-gold">
              <span>{showFarmDetails ? "Collapse" : "Expand"}</span>
              {showFarmDetails ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </div>
          </button>

          {showFarmDetails && (
            <div className="p-4 border-t border-line space-y-3 text-xs">
              {/* Row 1: Yield */}
              <div className="flex items-center justify-between p-3 rounded-lg bg-surface border border-line">
                <div className="flex items-center gap-2">
                  <TrendingUp className="w-4 h-4 text-gold" />
                  <span className="font-bold text-cream">Yield estimation</span>
                </div>
                <span className="font-semibold text-cream">Not available</span>
              </div>

              {/* Row 2: Pest Risk */}
              <div className="flex items-center justify-between p-3 rounded-lg bg-surface border border-line">
                <div className="flex items-center gap-2">
                  <Bug className="w-4 h-4 text-gold" />
                  <span className="font-bold text-cream">Pest risk</span>
                </div>
                <span className="font-semibold text-gold">{farmAdvice.pest_risk}</span>
              </div>

              {/* Row 3: Irrigation */}
              <div className="flex items-center justify-between p-3 rounded-lg bg-surface border border-line">
                <div className="flex items-center gap-2">
                  <Droplets className="w-4 h-4 text-cream" />
                  <span className="font-bold text-cream">Irrigation schedule</span>
                </div>
                <span className="font-medium text-cream">
                  {farmAdvice.irrigation === "unknown"
                    ? "Reading unavailable"
                    : farmAdvice.irrigation === "postpone"
                    ? "Postpone irrigation"
                    : farmAdvice.irrigation === "irrigate"
                    ? "Irrigate today"
                    : "No irrigation needed"}
                  {typeof farmAdvice.rain_48h === "number" && farmAdvice.rain_48h > 0 ? ` (${farmAdvice.rain_48h}mm rain expected)` : ""}
                </span>
              </div>

              {/* Row 4: Market */}
              <div className="flex items-center justify-between p-3 rounded-lg bg-surface border border-line">
                <div className="flex items-center gap-2">
                  <DollarSign className="w-4 h-4 text-muted" />
                  <span className="font-bold text-cream">Market & MSP</span>
                </div>
                <span className="font-semibold text-cream">{farmAdvice.price}</span>
              </div>

              {/* Leaf scanner */}
              <div className="pt-3 border-t border-line">
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center gap-1.5">
                    <ImageIcon className="w-4 h-4 text-gold" />
                    <span className="font-bold text-cream">Leaf disease scanner</span>
                  </div>
                  <span className="text-[10px] font-bold bg-goldsoft text-gold px-2 py-0.5 rounded border border-gold/30">
                    Preview
                  </span>
                </div>

                <label className="border-2 border-dashed border-ok/30 hover:border-gold/60 p-3 rounded-xl flex flex-col items-center justify-center cursor-pointer transition bg-surface/30">
                  <input type="file" accept="image/*" className="hidden" onChange={handleLeafUpload} />
                  <UploadCloud className="w-6 h-6 text-gold mb-1" />
                  <span className="text-xs font-bold text-gold">Upload leaf photo</span>
                </label>

                {leafDiagnosis && (
                  <div className="mt-2 p-3 bg-surface rounded-lg border border-ok/30 text-xs space-y-1">
                    <div className="flex justify-between font-bold">
                      <span className="text-gold">{leafDiagnosis.disease_name}</span>
                      <span className="text-muted">{Math.round((leafDiagnosis.confidence || 0.88) * 100)}% match</span>
                    </div>
                    <p className="text-[11px] text-cream"><strong>Treatment:</strong> {leafDiagnosis.treatment_english}</p>
                  </div>
                )}
              </div>
            </div>
          )}
        </section>

        {/* SECTION (d): FEATURE PHONE SIMULATOR (Under Toggle) */}
        <section className="bg-surface border border-line rounded-2xl shadow-2xs overflow-hidden">
          <button
            onClick={() => setShowFeaturePhone(!showFeaturePhone)}
            className="w-full p-4 bg-surface hover:bg-surface-2 transition flex justify-between items-center text-left cursor-pointer"
          >
            <div className="flex items-center gap-2">
              <Phone className="w-4 h-4 text-gold" />
              <div>
                <h3 className="font-serif text-lg text-cream">Feature phone preview (*99*4#)</h3>
                <p className="text-xs text-muted font-medium">Simulate SMS and USSD protocol for non-smartphones</p>
              </div>
            </div>
            <div className="flex items-center gap-1 text-xs font-semibold text-gold">
              <span>{showFeaturePhone ? "Hide" : "Show"}</span>
              {showFeaturePhone ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </div>
          </button>

          {showFeaturePhone && (
            <div className="p-4 border-t border-line">
              {/* HIDDEN (not deleted): USSDFeaturePhoneSimulator */}
            </div>
          )}
        </section>
        </div>
      </main>
    </div>
  );
}

export default function CopilotPage() {
  return (
    <QueryClientProvider client={queryClient}>
      <CopilotDashboardContent />
    </QueryClientProvider>
  );
}
