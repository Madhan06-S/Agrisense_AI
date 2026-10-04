"""
Language-specific keyword stem configurations and time modifiers for Agrisense Copilot Intent Scoring.
Organized per language for easy extension.
"""

# Time modifiers: Ignore during intent scoring (score = 0 for all intents)
TIME_WORDS = [
    # Tamil
    "இன்று", "நாளை", "இப்போது", "இன்றைய", "இன்றுள்ள", "இந்த வாரம்", "இப்போ", "இன்னும்", "இன்றைக்கு",
    # Hindi
    "आज", "कल", "अभी", "आजकी", "इस हफ्ते", "इस सप्ताह", "आजके",
    # English
    "today", "tomorrow", "now", "this week", "currently", "right now", "today's", "todays"
]

# Priority tie-breaker order when non-zero scores are tied
# Priority: irrigation > pest > fertilizer > weather > price > claim > crop status > date
INTENT_PRIORITY = [
    "irrigation",
    "pest",
    "fertilizer",
    "weather",
    "price",
    "claim",
    "crop_status",
    "date"
]

# Language-specific stem configurations
CONFIG_TA = {
    "irrigation": ["பாசன", "நீர்", "தண்ணீர்", "பாய்ச்ச", "நனைக்க", "பாசனம்"],
    "pest": ["பூச்சி", "நோய்", "வண்டு", "தாக்குதல்", "புழு"],
    "fertilizer": ["உரம்", "யூரியா", "சத்து", "உரமிட"],
    "weather": ["வானிலை", "மழை", "வெயில்", "காற்று", "மேகம்", "மழைப்பொழிவு"],
    "price": ["விலை", "சந்தை", "மண்டி", "எம்எஸ்பி", "விற்பனை", "கட்டணம்"],
    "claim": ["காப்பீடு", "க்ளெய்ம்", "உரிமை", "இழப்பீடு", "காப்பீட்டு"],
    "crop_status": ["பயிர்", "வளர்ச்சி", "நலம்", "ஆரோக்கியம்", "பயிர் நிலை", "விளைச்சல்"],
    "date": ["தேதி", "தினக்", "கிழமை"]
}

CONFIG_HI = {
    "irrigation": ["सिंचाई", "पानी", "सिचाई", "पानी देना"],
    "pest": ["कीट", "रोग", "कीड़े", "बीमारी", "कीटनाशक", "इल्ली"],
    "fertilizer": ["खाद", "उर्वरक", "यूरिया", "पोषक"],
    "weather": ["मौसम", "बारिश", "वर्षा", "तापमान", "धूप", "हवा"],
    "price": ["कीमत", "भाव", "मंडी", "दाम", "एमएसपी", "दर"],
    "claim": ["दावा", "बीमा", "मुआवजा", "क्लेम"],
    "crop_status": ["फसल", "स्वास्थ्य", "वृद्धि", "पैदावार", "उपज"],
    "date": ["तारीख", "दिनांक", "तिथि", "दिन"]
}

CONFIG_EN = {
    "irrigation": ["irrigat", "water", "watering", "moisture", "hydrate", "hydration"],
    "pest": ["pest", "disease", "bug", "hopper", "insect", "infection", "fungus", "blight"],
    "fertilizer": ["fertili", "manure", "urea", "nutrient", "npk", "compost"],
    "weather": ["weather", "rain", "rainfall", "rainy", "forecast", "temp", "temperature", "climate", "precipitation"],
    "price": ["price", "mandi", "market", "msp", "rate", "cost", "sell", "selling"],
    "claim": ["claim", "insurance", "payout", "compensation", "policy"],
    "crop_status": ["crop", "health", "vigor", "status", "growth", "yield", "ndvi"],
    "date": ["date"]
}

# Special phrases for date intent
DATE_EXPLICIT_PHRASES = [
    # English
    "what day", "which day", "day is today", "what date", "which date", "what's the date", "what is the date",
    # Tamil
    "என்ன நாள்", "எந்த நாள்", "இன்றைய நாள்", "என்ன தேதி",
    # Hindi
    "कौन सा दिन", "क्या तारीख"
]


def get_all_stems():
    """Combines stems across languages into a unified intent dictionary."""
    combined = {}
    for intent in INTENT_PRIORITY:
        stems = set()
        stems.update(CONFIG_TA.get(intent, []))
        stems.update(CONFIG_HI.get(intent, []))
        stems.update(CONFIG_EN.get(intent, []))
        combined[intent] = list(stems)
    return combined
