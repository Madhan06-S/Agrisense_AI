"""
Rule-based Intent Router and Scoring Engine for AgriSense AI Copilot.
Handles Unicode NFC normalization, time-word filtering, topic-stem scoring,
priority tie-breaking, and logging for both voice and typed queries.
"""

import re
import unicodedata
import logging
from typing import Optional, Tuple, Dict
from app.copilot.intent_config import (
    TIME_WORDS,
    INTENT_PRIORITY,
    DATE_EXPLICIT_PHRASES,
    get_all_stems
)

logger = logging.getLogger(__name__)

ALL_INTENT_STEMS = get_all_stems()


def normalize_query(query: Optional[str]) -> str:
    """
    Normalizes input text for intent matching:
    1. Unicode NFC normalization
    2. Lowercase conversion for Latin text
    3. Strip punctuation
    4. Collapse multiple spaces
    """
    if not query:
        return ""
    # Unicode NFC normalization
    norm = unicodedata.normalize("NFC", query)
    # Lowercase conversion (affects Latin text)
    norm = norm.lower()
    # Strip punctuation (keeps alphanumeric word characters across Tamil, Hindi, English)
    norm = re.sub(r'[^\w\s]', ' ', norm)
    # Collapse multiple whitespaces
    norm = re.sub(r'\s+', ' ', norm).strip()
    return norm


def score_query_intent(query: Optional[str]) -> Tuple[str, int, str]:
    """
    Scores user query across defined intent categories:
    - Time words score 0 for all intents.
    - Each matched topic stem adds +1 score to that intent.
    - Explicit date phrases add +1 to date intent.
    - Ties are broken by priority order:
      irrigation > pest > fertilizer > weather > price > claim > crop_status > date
    - Returns (chosen_intent, score, normalized_query)
    - If best score is 0, returns ("unknown", 0, normalized_query).
    """
    normalized = normalize_query(query)
    if not normalized:
        return "farm_status", 0, ""

    scores: Dict[str, int] = {intent: 0 for intent in INTENT_PRIORITY}

    # 1. Topic stem scoring
    for intent, stems in ALL_INTENT_STEMS.items():
        for stem in stems:
            stem_norm = normalize_query(stem)
            if stem_norm and stem_norm in normalized:
                scores[intent] += 1

    # 2. Special check for explicit date phrases
    for phrase in DATE_EXPLICIT_PHRASES:
        phrase_norm = normalize_query(phrase)
        if phrase_norm and phrase_norm in normalized:
            scores["date"] += 1

    max_score = max(scores.values())

    if max_score == 0:
        chosen_intent = "unknown"
    else:
        # Filter intents with score == max_score
        top_intents = [intent for intent, score in scores.items() if score == max_score]
        # Tie-breaker: pick the first one matching INTENT_PRIORITY order
        chosen_intent = top_intents[0]
        for intent in INTENT_PRIORITY:
            if intent in top_intents:
                chosen_intent = intent
                break

    # Log for debugging (Requirement 4)
    logger.info(
        f"INTENT_ROUTER: raw='{query}', norm='{normalized}', "
        f"chosen_intent='{chosen_intent}', score={max_score}, scores={scores}"
    )

    return chosen_intent, max_score, normalized


def detect_query_intent(query: Optional[str]) -> str:
    """
    Convenience wrapper returning intent string for AgronomyAdvisor / API integration.
    """
    intent, _, _ = score_query_intent(query)
    return intent
