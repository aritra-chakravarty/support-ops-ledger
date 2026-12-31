from __future__ import annotations
import os

try:
    from dotenv import load_dotenv
    load_dotenv()
except ImportError:
    pass

APP_NAME = "OpsLedger API"

# OpenAI is used when its key is supplied. Otherwise use OpenRouter's free-model
# router, which is compatible with the OpenAI Chat Completions client.
OPENAI_API_KEY = os.getenv("OPENAI_API_KEY", "").strip()
OPENAI_MODEL = os.getenv("OPENAI_MODEL", "gpt-4o-mini").strip()
OPENROUTER_API_KEY = os.getenv("OPENROUTER_API_KEY", "").strip()
OPENROUTER_MODEL = os.getenv("OPENROUTER_MODEL", "openrouter/free").strip()

if OPENAI_API_KEY:
    LLM_API_KEY = OPENAI_API_KEY
    LLM_BASE_URL = None
    LLM_MODEL = OPENAI_MODEL
    LLM_PROVIDER = "openai"
elif OPENROUTER_API_KEY:
    LLM_API_KEY = OPENROUTER_API_KEY
    LLM_BASE_URL = "https://openrouter.ai/api/v1"
    LLM_MODEL = OPENROUTER_MODEL
    LLM_PROVIDER = "openrouter"
else:
    LLM_API_KEY = ""
    LLM_BASE_URL = None
    LLM_MODEL = OPENAI_MODEL
    LLM_PROVIDER = "fallback"

CORS_ORIGINS = [x.strip() for x in os.getenv("CORS_ORIGINS", "*").split(",") if x.strip()]
MAX_TOOL_ROUNDS = 4
MAX_TOOL_RETRIES = 2
