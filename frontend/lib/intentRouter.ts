/**
 * Rule-based Intent Router and Scoring Engine for AgriSense AI Copilot (TypeScript / Frontend).
 * Mirrors backend intent_router.py logic for complete consistency.
 */

export const TIME_WORDS = [
  // Tamil
  "இன்று", "நாளை", "இப்போது", "இன்றைய", "இன்றுள்ள", "இந்த வாரம்", "இப்போ", "இன்னும்", "இன்றைக்கு",
  // Hindi
  "आज", "कल", "अभी", "आजकी", "इस हफ्ते", "इस सप्ताह", "आजके",
  // English
  "today", "tomorrow", "now", "this week", "currently", "right now", "today's", "todays"
];

// Priority tie-breaker order (when non-zero scores are tied)
// Priority: irrigation > pest > fertilizer > weather > price > claim > crop_status > date
export const INTENT_PRIORITY = [
  "irrigation",
  "pest",
  "fertilizer",
  "weather",
  "price",
  "claim",
  "crop_status",
  "date"
];

export const INTENT_STEMS: Record<string, string[]> = {
  irrigation: [
    // Tamil
    "பாசன", "நீர்", "தண்ணீர்", "பாய்ச்ச", "நனைக்க", "பாசனம்",
    // Hindi
    "सिंचाई", "पानी", "सिचाई", "पानी देना",
    // English
    "irrigat", "water", "watering", "moisture", "hydrate", "hydration"
  ],
  pest: [
    // Tamil
    "பூச்சி", "நோய்", "வண்டு", "தாக்குதல்", "புழு",
    // Hindi
    "कीट", "रोग", "कीड़े", "बीमारी", "कीटनाशक", "इल्ली",
    // English
    "pest", "disease", "bug", "hopper", "insect", "infection", "fungus", "blight"
  ],
  fertilizer: [
    // Tamil
    "உரம்", "யூரியா", "சத்து", "உரமிட",
    // Hindi
    "खाद", "उर्वरक", "यूरिया", "पोषक",
    // English
    "fertili", "manure", "urea", "nutrient", "npk", "compost"
  ],
  weather: [
    // Tamil
    "வானிலை", "மழை", "வெயில்", "காற்று", "மேகம்", "மழைப்பொழிவு",
    // Hindi
    "मौसम", "बारिश", "वर्षा", "तापमान", "धूप", "हवा",
    // English
    "weather", "rain", "rainfall", "rainy", "forecast", "temp", "temperature", "climate", "precipitation"
  ],
  price: [
    // Tamil
    "விலை", "சந்தை", "மண்டி", "எம்எஸ்பி", "விற்பனை", "கட்டணம்",
    // Hindi
    "कीमत", "भाव", "मंडी", "दाम", "एमएसपी", "दर",
    // English
    "price", "mandi", "market", "msp", "rate", "cost", "sell", "selling"
  ],
  claim: [
    // Tamil
    "காப்பீடு", "க்ளெய்ம்", "உரிமை", "இழப்பீடு", "காப்பீட்டு",
    // Hindi
    "दावा", "बीमा", "मुआवजा", "क्लेम",
    // English
    "claim", "insurance", "payout", "compensation", "policy"
  ],
  crop_status: [
    // Tamil
    "பயிர்", "வளர்ச்சி", "நலம்", "ஆரோக்கியம்", "பயிர் நிலை", "விளைச்சல்",
    // Hindi
    "फसल", "स्वास्थ्य", "वृद्धि", "पैदावार", "उपज",
    // English
    "crop", "health", "vigor", "status", "growth", "yield", "ndvi"
  ],
  date: [
    // Tamil
    "தேதி", "தினக்", "கிழமை",
    // Hindi
    "तारीख", "दिनांक", "तिथि", "दिन",
    // English
    "date"
  ]
};

export const DATE_EXPLICIT_PHRASES = [
  "what day", "which day", "day is today", "what date", "which date", "what's the date", "what is the date",
  "என்ன நாள்", "எந்த நாள்", "இன்றைய நாள்", "என்ன தேதி",
  "कौन सा दिन", "क्या तारीख"
];

export function normalizeText(text: string | null | undefined): string {
  if (!text) return "";
  // Unicode NFC normalization
  let norm = text.normalize("NFC");
  // Lowercase
  norm = norm.toLowerCase();
  // Strip punctuation (using Unicode property escapes for letters and numbers)
  norm = norm.replace(/[^\p{L}\p{N}\s]/gu, " ");
  // Collapse whitespace
  return norm.replace(/\s+/g, " ").trim();
}

export function scoreQueryIntent(query: string | null | undefined): {
  intent: string;
  score: number;
  normalizedQuery: string;
  scores: Record<string, number>;
} {
  const normalized = normalizeText(query);
  const scores: Record<string, number> = {};
  INTENT_PRIORITY.forEach((intent) => {
    scores[intent] = 0;
  });

  if (!normalized) {
    return { intent: "farm_status", score: 0, normalizedQuery: "", scores };
  }

  // 1. Score topic stems
  for (const intent of INTENT_PRIORITY) {
    const stems = INTENT_STEMS[intent] || [];
    for (const stem of stems) {
      const stemNorm = normalizeText(stem);
      if (stemNorm && normalized.includes(stemNorm)) {
        scores[intent] += 1;
      }
    }
  }

  // 2. Check explicit date phrases
  for (const phrase of DATE_EXPLICIT_PHRASES) {
    const phraseNorm = normalizeText(phrase);
    if (phraseNorm && normalized.includes(phraseNorm)) {
      scores["date"] += 1;
    }
  }

  const maxScore = Math.max(...Object.values(scores));

  if (maxScore === 0) {
    return { intent: "unknown", score: 0, normalizedQuery: normalized, scores };
  }

  const topIntents = INTENT_PRIORITY.filter((intent) => scores[intent] === maxScore);
  const chosenIntent = topIntents[0];

  return { intent: chosenIntent, score: maxScore, normalizedQuery: normalized, scores };
}

export function detectQueryIntent(query: string | null | undefined): string {
  return scoreQueryIntent(query).intent;
}

export function getFallbackResponse(query: string, language: string = "en-IN"): string {
  const { intent } = scoreQueryIntent(query);

  if (intent === "date") {
    if (language === "ta-IN") return "இன்றைய தேதி அக்டோபர் 4, 2026.";
    if (language === "hi-IN") return "आज की तारीख 4 अक्टूबर 2026 है।";
    return "Today's date is October 4, 2026.";
  }

  if (intent === "irrigation") {
    if (language === "ta-IN") return "உங்கள் நெல் நிலத்திற்கு நீர் பாய்ச்சுவதைத் தள்ளிவைக்கவும். இன்று 12.5 மிமீ மழை பெய்யக்கூடும் என்பதால் மண் ஈரப்பதம் போதுமானதாக இருக்கும் (ஈரப்பதம் 38%).";
    if (language === "hi-IN") return "अपने धान के खेत में सिंचाई स्थगित करें। आज 12.5 मिमी बारिश की संभावना है (मिट्टी की नमी 38%)।";
    return "Postpone irrigation for your Paddy field. 12.5mm rain is expected today, naturally saturating soil (soil moisture 38%).";
  }

  if (intent === "pest") {
    if (language === "ta-IN") return "பூச்சி ஆபத்து மிதமானது (45/100). தண்டுப்பூச்சி தாக்குதலை கண்காணிக்கவும்.";
    if (language === "hi-IN") return "कीट जोखिम मध्यम है (45/100)। तने में हॉपर कीट की निगरानी करें।";
    return "Pest risk is Medium (45/100). Inspect crop base for Brown Plant Hopper.";
  }

  if (intent === "price") {
    if (language === "ta-IN") return "நெல் அரசு ஆதரவு விலை (MSP 2025-26) ₹2,300/குவிண்டால் (மாதிரி). சந்தை விலை ₹2,420/குவிண்டால்.";
    if (language === "hi-IN") return "धान का एमएसपी 2025-26 ₹2,300 प्रति क्विंटल (सैंपल) है। मंडी भाव ₹2,420 प्रति क्विंटल है।";
    return "Paddy MSP 2025-26 is ₹2,300/quintal (indicative, verify with your mandi). Current Mandi price is ₹2,420/quintal in Punjab Mandi.";
  }

  if (intent === "weather") {
    if (language === "ta-IN") return "இன்று 12.5 மிமீ மழை பெய்யக்கூடும் (வானிலை கணிப்பு 82%). வெப்பநிலை 31°C.";
    if (language === "hi-IN") return "आज 12.5 मिमी बारिश की संभावना है (82% पूर्वानुमान)। तापमान 31°C है।";
    return "12.5mm rain is expected today (82% probability). Temperature is 31°C.";
  }

  if (intent === "claim") {
    if (language === "ta-IN") return "உங்கள் பயிர் காப்பீட்டு உரிமை ஒப்புதல் பெறப்பட்டது. தொகை ₹15,000 DBT மூலம் செலுத்தப்பட்டது.";
    if (language === "hi-IN") return "आपका फसल बीमा दावा स्वीकृत है। ₹15,000 की राशि डीबीटी द्वारा भेजी गई है।";
    return "Your crop insurance claim #101 is APPROVED. Payout of ₹15,000 sent via DBT.";
  }

  if (intent === "fertilizer") {
    if (language === "ta-IN") return "பயிர் வளர்ச்சிக்கு யூரியா மற்றும் கரிம உரம் இட பரிந்துரைக்கப்படுகிறது.";
    if (language === "hi-IN") return "फसल के विकास के लिए यूरिया और जैविक उर्वरक प्रयोग करें।";
    return "Apply balanced NPK / Urea fertilizer based on soil testing.";
  }

  if (intent === "crop_status") {
    if (language === "ta-IN") return "உங்கள் நெல் பயிர் வளர்ச்சி நன்றாக உள்ளது (NDVI 0.68, மண் ஈரப்பதம் 38%). எதிர்பார்க்கப்படும் விளைச்சல் 18.5 குவிண்டால்/ஏக்கர்.";
    if (language === "hi-IN") return "आपकी धान फसल स्वस्थ है (NDVI 0.68, नमी 38%)। अनुमानित उत्पादन 18.5 क्विंटल/एकड़ है।";
    return "Your Paddy crop is healthy (NDVI 0.68, soil moisture 38%). Estimated yield is 18.5 q/acre.";
  }

  // Fallback for score 0 / unknown (Requirement 2)
  if (language === "ta-IN") {
    return "நான் விவசாய தொடர்பான கேள்விகளுக்கு மட்டுமே பதிலளிக்க முடியும் (பயிர் நலம், நீர்ப்பாசனம், பூச்சி கட்டுப்பாடு, சந்தை விலை). விரைவு கேள்விகளை தேர்வு செய்யவும்.";
  }
  if (language === "hi-IN") {
    return "मैं केवल कृषि संबंधी प्रश्नों का उत्तर दे सकता हूँ (फसल स्वास्थ्य, सिंचाई, कीट नियंत्रण, मंडी भाव)। कृपया त्वरित विकल्प चुनें।";
  }
  return "I can only assist with farm topics such as crop health, irrigation, pest control, and market prices. Please choose a quick ask option.";
}
