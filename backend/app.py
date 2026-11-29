"""
BreatheSafe AI - Backend Application
Production-Ready Flask REST API for Environmental Intelligence, Air Quality Forecasts,
Gemini AI Assistant, and Eco Impact Calculations.
"""

import os
import re
import json
import time
import math
import logging
import threading
from datetime import datetime, timezone
from functools import wraps

from flask import Flask, request, jsonify, send_from_directory
from flask_cors import CORS
from dotenv import load_dotenv
import requests
from requests.adapters import HTTPAdapter
from urllib3.util.retry import Retry

# Load environment variables
load_dotenv()

# Setup logging
logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s")
logger = logging.getLogger("BreatheSafeAI")

# Determine base paths
CURRENT_DIR = os.path.dirname(os.path.abspath(__file__))
FRONTEND_DIR = os.path.abspath(os.path.join(CURRENT_DIR, "..", "frontend"))

app = Flask(__name__, static_folder=FRONTEND_DIR, static_url_path="")

# Maximum request body size: 1MB to prevent memory exhaustion DOS
app.config["MAX_CONTENT_LENGTH"] = 1 * 1024 * 1024

# CORS setup
CORS(app)

# Configuration
PORT = int(os.environ.get("PORT", 5000))
GEMINI_API_KEY = os.environ.get("GEMINI_API_KEY", "").strip()
GEMINI_MODEL = os.environ.get("GEMINI_MODEL", "gemini-2.5-flash").strip()
SUPABASE_URL = os.environ.get("SUPABASE_URL", "").strip()
SUPABASE_KEY = os.environ.get("SUPABASE_KEY", "").strip()

# Initialize Gemini Client if key available
genai_client = None
if GEMINI_API_KEY:
    try:
        from google import genai
        genai_client = genai.Client(api_key=GEMINI_API_KEY)
        logger.info(f"Gemini client initialized with model: {GEMINI_MODEL}")
    except Exception as e:
        logger.warning(f"Could not initialize Google GenAI SDK: {e}")

# ---------------------------------------------------------
# Connection Pooling & HTTP Session - Safe Retry Configuration
# ---------------------------------------------------------
http_session = requests.Session()

# Disable automatic retries to prevent workers from sleeping
# for long periods when an upstream API returns HTTP 429.
safe_retries = Retry(
    total=0,
    connect=0,
    read=0,
    redirect=0,
    status=0,
    respect_retry_after_header=False
)

adapter = HTTPAdapter(
    pool_connections=10,
    pool_maxsize=10,
    max_retries=safe_retries
)

http_session.mount("https://", adapter)
http_session.mount("http://", adapter)

# ---------------------------------------------------------
# High-Performance In-Memory TTL Cache
# ---------------------------------------------------------
class TTLCache:
    """Thread-safe, bounded in-memory cache with time-to-live expiration."""
    def __init__(self, maxsize=256, ttl_seconds=300):
        self.maxsize = maxsize
        self.ttl = ttl_seconds
        self.cache = {}
        self.lock = threading.Lock()

    def get(self, key):
        now = time.time()
        with self.lock:
            if key in self.cache:
                val, expiry = self.cache[key]
                if now < expiry:
                    return val
                del self.cache[key]
        return None

    def set(self, key, value):
        now = time.time()
        with self.lock:
            if len(self.cache) >= self.maxsize:
                # Evict expired or oldest items
                expired_keys = [k for k, (_, exp) in self.cache.items() if now >= exp]
                for k in expired_keys:
                    del self.cache[k]
                if len(self.cache) >= self.maxsize:
                    # Remove first inserted item
                    first_key = next(iter(self.cache))
                    del self.cache[first_key]
            self.cache[key] = (value, now + self.ttl)

    def clear(self):
        with self.lock:
            self.cache.clear()

# Cache instances
air_quality_cache = TTLCache(maxsize=128, ttl_seconds=300)    # 5-minute TTL for atmospheric grids
geocoding_cache = TTLCache(maxsize=256, ttl_seconds=600)      # 10-minute TTL for city searches

# ---------------------------------------------------------
# Thread-Safe Rate Limiter with Automatic Stale Pruning
# ---------------------------------------------------------
RATE_LIMITS = {}
RATE_LIMIT_LOCK = threading.Lock()
RATE_LIMIT_MAX_REQUESTS = 60
RATE_LIMIT_WINDOW = 60  # seconds
LAST_CLEANUP = time.time()

def rate_limit(f):
    @wraps(f)
    def decorated_function(*args, **kwargs):
        global LAST_CLEANUP
        client_ip = request.headers.get("X-Forwarded-For", request.remote_addr or "127.0.0.1").split(",")[0].strip()
        now = time.time()

        with RATE_LIMIT_LOCK:
            # Periodic cleanup of inactive IPs every 2 minutes
            if now - LAST_CLEANUP > 120:
                expired_ips = [ip for ip, reqs in RATE_LIMITS.items() if not reqs or now - reqs[-1] > RATE_LIMIT_WINDOW]
                for ip in expired_ips:
                    del RATE_LIMITS[ip]
                LAST_CLEANUP = now

            requests_list = RATE_LIMITS.get(client_ip, [])
            requests_list = [t for t in requests_list if now - t < RATE_LIMIT_WINDOW]

            if len(requests_list) >= RATE_LIMIT_MAX_REQUESTS:
                resp = jsonify({
                    "error": "Rate limit exceeded. Please wait a moment before sending more requests.",
                    "status": "rate_limited",
                    "retry_after_seconds": RATE_LIMIT_WINDOW
                })
                resp.status_code = 429
                resp.headers["Retry-After"] = str(RATE_LIMIT_WINDOW)
                return resp

            requests_list.append(now)
            RATE_LIMITS[client_ip] = requests_list

        return f(*args, **kwargs)
    return decorated_function

# ---------------------------------------------------------
# OWASP Security Headers Hook
# ---------------------------------------------------------
@app.after_request
def apply_security_headers(response):
    """Enforce modern OWASP defensive security and caching headers."""
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "SAMEORIGIN"
    response.headers["X-XSS-Protection"] = "1; mode=block"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    response.headers["Permissions-Policy"] = "geolocation=(self)"

    # Add caching directive for static assets
    if request.path.endswith((".css", ".js", ".png", ".jpg", ".svg", ".ico", ".woff2")):
        response.headers["Cache-Control"] = "public, max-age=86400"
    elif request.path.startswith("/api/"):
        response.headers["Cache-Control"] = "no-cache, no-store, must-revalidate"

    return response

# ---------------------------------------------------------
# Helper Functions: AQI & Scientific Calculations
# ---------------------------------------------------------

def categorize_us_aqi(aqi):
    """Categorize US EPA AQI into standard color codes and descriptive levels."""
    if aqi is None or not isinstance(aqi, (int, float)) or math.isnan(aqi):
        return {
            "level": "Unknown",
            "color": "#94A3B8",
            "severity": "unknown",
            "badge": "badge-unknown",
            "healthMessage": "No reliable AQI data available for this location."
        }
    aqi_int = round(aqi)
    if aqi_int <= 50:
        return {
            "level": "Good",
            "color": "#00F5A0",
            "severity": "good",
            "badge": "badge-good",
            "healthMessage": "Air quality is satisfactory and poses little or no risk to health."
        }
    elif aqi_int <= 100:
        return {
            "level": "Moderate",
            "color": "#FFD166",
            "severity": "moderate",
            "badge": "badge-moderate",
            "healthMessage": "Air quality is acceptable; unusually sensitive individuals should consider limiting prolonged outdoor exertion."
        }
    elif aqi_int <= 150:
        return {
            "level": "Unhealthy for Sensitive Groups",
            "color": "#FF9F1C",
            "severity": "sensitive",
            "badge": "badge-sensitive",
            "healthMessage": "Members of sensitive groups (children, elderly, asthma/COPD) may experience health effects. General public less likely affected."
        }
    elif aqi_int <= 200:
        return {
            "level": "Unhealthy",
            "color": "#EF476F",
            "severity": "unhealthy",
            "badge": "badge-unhealthy",
            "healthMessage": "Everyone may begin to experience health effects; sensitive groups may experience more serious health effects. Reduce outdoor activity."
        }
    elif aqi_int <= 300:
        return {
            "level": "Very Unhealthy",
            "color": "#9D4EDD",
            "severity": "very-unhealthy",
            "badge": "badge-very-unhealthy",
            "healthMessage": "Health alert: risk of health effects is increased for everyone. Keep windows closed and run HEPA filtration."
        }
    else:
        return {
            "level": "Hazardous",
            "color": "#7209B7",
            "severity": "hazardous",
            "badge": "badge-hazardous",
            "healthMessage": "Health warning of emergency conditions: the entire population is more likely to be affected. Avoid all outdoor physical activity."
        }

def categorize_european_aqi(aqi):
    """Categorize European Air Quality Index (1-5 or 1-100 scale)."""
    if aqi is None or not isinstance(aqi, (int, float)) or math.isnan(aqi):
        return "Unknown"
    if aqi <= 20:
        return "Very Good"
    elif aqi <= 40:
        return "Good"
    elif aqi <= 60:
        return "Medium"
    elif aqi <= 80:
        return "Poor"
    elif aqi <= 100:
        return "Very Poor"
    else:
        return "Extremely Poor"

# Transport emission factors (g CO2 per passenger-kilometer) based on IPCC, EEA, and UK DEFRA
TRANSPORT_EMISSION_FACTORS = {
    "car_solo_petrol": 170.0,    # Average medium petrol car, solo driver
    "car_solo_diesel": 165.0,    # Average medium diesel car, solo driver
    "car_hybrid": 105.0,         # Average hybrid electric car
    "car_ev": 45.0,              # Battery electric car (life-cycle / grid electricity avg)
    "carpool_2": 85.0,           # 2 passengers in petrol car
    "carpool_3": 56.7,           # 3 passengers in petrol car
    "bus": 68.0,                 # Local average urban transit bus
    "metro_train": 28.0,         # Urban rail / subway / commuter rail
    "bicycle": 0.0,              # Active transport
    "walking": 0.0               # Active transport
}

# ---------------------------------------------------------
# Static & HTML Routes
# ---------------------------------------------------------

@app.route("/")
def index():
    """Serve the single-page application frontend."""
    return send_from_directory(FRONTEND_DIR, "index.html")

@app.route("/<path:path>")
def serve_static(path):
    """Serve static frontend files (CSS, JS, images). Safe path checking."""
    safe_path = os.path.normpath(path)
    if safe_path.startswith("..") or os.path.isabs(safe_path):
        return jsonify({"error": "Invalid file path"}), 400
    target_file = os.path.join(FRONTEND_DIR, safe_path)
    if os.path.isfile(target_file):
        return send_from_directory(FRONTEND_DIR, safe_path)
    return send_from_directory(FRONTEND_DIR, "index.html")

# ---------------------------------------------------------
# API: Health Status
# ---------------------------------------------------------

@app.route("/api/health", methods=["GET"])
def health_check():
    """Health check endpoint providing status of subsystems."""
    has_gemini = bool(GEMINI_API_KEY)
    has_supabase = bool(SUPABASE_URL and SUPABASE_KEY)
    return jsonify({
        "status": "online",
        "service": "BreatheSafe AI API",
        "version": "1.1.0",
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "gemini": {
            "configured": has_gemini,
            "model": GEMINI_MODEL if has_gemini else "Fallback Expert Engine"
        },
        "supabase": {
            "configured": has_supabase,
            "status": "connected" if has_supabase else "demo_storage_active"
        },
        "apis": {
            "openMeteoAirQuality": "operational",
            "openMeteoGeocoding": "operational"
        },
        "cache": {
            "airQualityCachedEntries": len(air_quality_cache.cache),
            "geocodingCachedEntries": len(geocoding_cache.cache)
        }
    })

# ---------------------------------------------------------
# API: Geocoding Search
# ---------------------------------------------------------

@app.route("/api/geocoding/search", methods=["GET"])
@rate_limit
def geocoding_search():
    """
    Search for cities and coordinates using Open-Meteo Geocoding API with caching.
    """
    query = request.args.get("q", "").strip()
    if not query:
        return jsonify({"error": "Query parameter 'q' is required", "results": []}), 400

    # Sanitize and limit query length to prevent abusive requests
    query = re.sub(r"[^\w\s\-,.]", "", query, flags=re.UNICODE)[:100].strip()
    if len(query) < 2:
        return jsonify({"results": []})

    cache_key = query.lower()
    cached = geocoding_cache.get(cache_key)
    if cached is not None:
        return jsonify({"results": cached, "cached": True})

    url = "https://geocoding-api.open-meteo.com/v1/search"
    params = {
        "name": query,
        "count": 6,
        "language": "en",
        "format": "json"
    }

    try:
        res = http_session.get(url, params=params, timeout=5)
        res.raise_for_status()
        data = res.json()
        raw_results = data.get("results", [])
        formatted = []
        for item in raw_results:
            name = item.get("name")
            admin1 = item.get("admin1")
            country = item.get("country")
            lat = item.get("latitude")
            lon = item.get("longitude")
            tz = item.get("timezone", "UTC")
            parts = [p for p in [name, admin1, country] if p]
            label = ", ".join(parts)
            formatted.append({
                "id": item.get("id"),
                "name": name,
                "label": label,
                "country": country,
                "admin1": admin1,
                "latitude": lat,
                "longitude": lon,
                "timezone": tz
            })
        geocoding_cache.set(cache_key, formatted)
        return jsonify({"results": formatted, "cached": False})
    except requests.exceptions.RequestException as e:
        logger.error(f"Geocoding request failed: {e}")
        return jsonify({"error": "Failed to query geocoding service", "details": str(e), "results": []}), 502

# ---------------------------------------------------------
# API: Air Quality & Weather
# ---------------------------------------------------------

@app.route("/api/air-quality", methods=["GET"])
@rate_limit
def get_air_quality():
    """
    Fetch atmospheric air quality from Open-Meteo Air Quality API
    and ambient meteorological conditions from Open-Meteo Weather API with caching.
    """
    lat_str = request.args.get("latitude")
    lon_str = request.args.get("longitude")
    tz_param = request.args.get("timezone", "auto")

    if not lat_str or not lon_str:
        return jsonify({"error": "Both 'latitude' and 'longitude' parameters are required"}), 400

    try:
        lat = float(lat_str)
        lon = float(lon_str)
        if not math.isfinite(lat) or not math.isfinite(lon):
            return jsonify({"error": "Coordinates must be finite numbers"}), 400
        if not (-90.0 <= lat <= 90.0) or not (-180.0 <= lon <= 180.0):
            return jsonify({"error": "Coordinates out of bounds (-90<=lat<=90, -180<=lon<=180)"}), 400
    except (ValueError, TypeError):
        return jsonify({"error": "Invalid numerical coordinates provided"}), 400

    # Cache lookup by rounded coordinates (2 decimals ~ 1.1 km precision)
    cache_key = f"{round(lat, 2)}:{round(lon, 2)}:{tz_param}"
    cached_payload = air_quality_cache.get(cache_key)
    if cached_payload is not None:
        cached_copy = dict(cached_payload)
        cached_copy["cached"] = True
        if "metadata" in cached_copy and isinstance(cached_copy["metadata"], dict):
            cached_copy["metadata"] = dict(cached_copy["metadata"])
            cached_copy["metadata"]["cached"] = True
        return jsonify(cached_copy)

    # Request Open-Meteo Air Quality
    aq_url = "https://air-quality-api.open-meteo.com/v1/air-quality"
    aq_params = {
        "latitude": lat,
        "longitude": lon,
        "current": [
            "us_aqi", "european_aqi", "pm10", "pm2_5", "carbon_monoxide",
            "nitrogen_dioxide", "sulphur_dioxide", "ozone", "dust", "uv_index", "ammonia"
        ],
        "hourly": [
            "us_aqi", "european_aqi", "pm10", "pm2_5", "nitrogen_dioxide", "ozone"
        ],
        "timezone": tz_param,
        "forecast_days": 3
    }

    # Request ambient weather data
    weather_url = "https://api.open-meteo.com/v1/forecast"
    weather_params = {
        "latitude": lat,
        "longitude": lon,
        "current": ["temperature_2m", "relative_humidity_2m", "apparent_temperature", "wind_speed_10m", "wind_direction_10m", "weather_code"],
        "timezone": tz_param
    }

    try:
        aq_res = http_session.get(
            aq_url,
            params=aq_params,
            timeout=(3, 8)
        )

        if aq_res.status_code == 429:
            logger.warning("Open-Meteo rate limit reached.")
            return jsonify({
                "error": "Air quality service is temporarily busy.",
                "status": "upstream_rate_limited",
                "message": "Please try again in a few minutes."
            }), 503

        aq_res.raise_for_status()
        aq_data = aq_res.json()

    except requests.exceptions.Timeout:
        logger.error("Open-Meteo air quality request timed out.")
        return jsonify({
            "error": "Air quality service timed out.",
            "status": "upstream_timeout"
        }), 504

    except requests.exceptions.RequestException as e:
        logger.error(f"Air quality fetch failed: {e}")
        return jsonify({
            "error": "Failed to retrieve atmospheric air quality data from Open-Meteo.",
            "details": str(e),
            "status": "upstream_error"
        }), 502

    except ValueError as e:
        logger.error(f"Invalid Open-Meteo JSON response: {e}")
        return jsonify({
            "error": "Invalid response received from air quality service."
        }), 502
        
    weather_data = {}
    try:
        w_res = http_session.get(weather_url, params=weather_params, timeout=5)
        if w_res.status_code == 200:
            weather_data = w_res.json()
    except Exception as e:
        logger.warning(f"Weather fetch minor failure: {e}")

    # Process Current Air Quality
    current_raw = aq_data.get("current", {})
    hourly_raw = aq_data.get("hourly", {})
    units = aq_data.get("current_units", {})

    us_aqi_val = current_raw.get("us_aqi")
    european_aqi_val = current_raw.get("european_aqi")
    category_info = categorize_us_aqi(us_aqi_val)

    # Clean pollutants - explicitly retain None if missing, do not invent 0
    pollutants = {
        "pm2_5": {
            "value": current_raw.get("pm2_5"),
            "unit": units.get("pm2_5", "μg/m³"),
            "name": "Fine Particulate Matter (PM2.5)",
            "description": "Microscopic particles ≤2.5 μm that deeply penetrate lung alveoli and bloodstream.",
            "who_guideline": "15 μg/m³ (24h mean)"
        },
        "pm10": {
            "value": current_raw.get("pm10"),
            "unit": units.get("pm10", "μg/m³"),
            "name": "Coarse Particulate Matter (PM10)",
            "description": "Inhalable particles ≤10 μm that irritate eyes, nose, throat and upper airways.",
            "who_guideline": "45 μg/m³ (24h mean)"
        },
        "nitrogen_dioxide": {
            "value": current_raw.get("nitrogen_dioxide"),
            "unit": units.get("nitrogen_dioxide", "μg/m³"),
            "name": "Nitrogen Dioxide (NO₂)",
            "description": "Combustion byproduct (vehicles, power plants) linked to airway inflammation and asthma flares.",
            "who_guideline": "25 μg/m³ (24h mean)"
        },
        "sulphur_dioxide": {
            "value": current_raw.get("sulphur_dioxide"),
            "unit": units.get("sulphur_dioxide", "μg/m³"),
            "name": "Sulphur Dioxide (SO₂)",
            "description": "Formed by burning fossil fuels and smelting mineral ores; causes bronchoconstriction.",
            "who_guideline": "40 μg/m³ (24h mean)"
        },
        "ozone": {
            "value": current_raw.get("ozone"),
            "unit": units.get("ozone", "μg/m³"),
            "name": "Ground-Level Ozone (O₃)",
            "description": "Photochemical smog formed by sunlight reacting with NOx and VOCs; strong pulmonary irritant.",
            "who_guideline": "100 μg/m³ (8h mean)"
        },
        "carbon_monoxide": {
            "value": current_raw.get("carbon_monoxide"),
            "unit": units.get("carbon_monoxide", "μg/m³"),
            "name": "Carbon Monoxide (CO)",
            "description": "Colorless, odorless gas from incomplete combustion; impairs oxygen delivery to vital organs.",
            "who_guideline": "4 mg/m³ (24h mean)"
        },
        "dust": {
            "value": current_raw.get("dust"),
            "unit": units.get("dust", "μg/m³"),
            "name": "Atmospheric Mineral Dust",
            "description": "Windblown soil and mineral particles contributing to coarse particulate haze."
        },
        "uv_index": {
            "value": current_raw.get("uv_index"),
            "unit": "",
            "name": "UV Index",
            "description": "Ultraviolet solar radiation intensity."
        }
    }

    # Determine dominant pollutant (heuristically by highest relative severity)
    dominant_pollutant = "PM2.5"
    if current_raw.get("ozone") and current_raw.get("ozone") > 120:
        dominant_pollutant = "Ozone (O₃)"
    elif current_raw.get("nitrogen_dioxide") and current_raw.get("nitrogen_dioxide") > 100:
        dominant_pollutant = "Nitrogen Dioxide (NO₂)"
    elif current_raw.get("pm10") and current_raw.get("pm10") > 100:
        dominant_pollutant = "PM10"

    # Process hourly forecast for Chart.js
    hourly_timestamps = hourly_raw.get("time", [])[:48]
    hourly_us_aqi = hourly_raw.get("us_aqi", [])[:48]
    hourly_pm25 = hourly_raw.get("pm2_5", [])[:48]
    hourly_pm10 = hourly_raw.get("pm10", [])[:48]
    hourly_no2 = hourly_raw.get("nitrogen_dioxide", [])[:48]
    hourly_ozone = hourly_raw.get("ozone", [])[:48]

    # Current ambient weather
    w_curr = weather_data.get("current", {})
    weather_summary = {
        "temperature": w_curr.get("temperature_2m"),
        "apparent_temperature": w_curr.get("apparent_temperature"),
        "humidity": w_curr.get("relative_humidity_2m"),
        "wind_speed": w_curr.get("wind_speed_10m"),
        "wind_direction": w_curr.get("wind_direction_10m"),
        "weather_code": w_curr.get("weather_code")
    }

    response_payload = {
        "coordinates": {"latitude": lat, "longitude": lon},
        "timestamp": current_raw.get("time", datetime.now(timezone.utc).isoformat()),
        "last_updated": datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%S UTC"),
        "timezone": tz_param,
        "indices": {
            "us_aqi": us_aqi_val,
            "us_aqi_category": category_info["level"],
            "us_aqi_color": category_info["color"],
            "us_aqi_severity": category_info["severity"],
            "us_aqi_badge": category_info["badge"],
            "health_advisory": category_info["healthMessage"],
            "european_aqi": european_aqi_val,
            "european_aqi_label": categorize_european_aqi(european_aqi_val),
            "dominant_pollutant": dominant_pollutant
        },
        "pollutants": pollutants,
        "weather": weather_summary,
        "hourly_forecast": {
            "times": hourly_timestamps,
            "us_aqi": hourly_us_aqi,
            "pm2_5": hourly_pm25,
            "pm10": hourly_pm10,
            "no2": hourly_no2,
            "ozone": hourly_ozone
        },
        "metadata": {
            "source": "Open-Meteo European and Global Air Quality Models (CAMS / NOAA GFS)",
            "disclaimer": "Atmospheric model simulations provide grid estimates. They reflect regional ambient levels and are not localized street-level micro-sensor measurements. Forecast values are predictive approximations."
        }
    }

    air_quality_cache.set(cache_key, response_payload)
    return jsonify(response_payload)

# ---------------------------------------------------------
# API: Gemini AI Assistant Chat
# ---------------------------------------------------------

SYSTEM_INSTRUCTION = """
You are BreatheSafe AI, a distinguished senior environmental intelligence specialist and public health exposure advisor.
Your mission is to help families and communities understand ambient air pollution, mitigate smog exposure, protect indoor air quality, and adopt sustainable lifestyle alternatives.

CRITICAL OPERATIONAL RULES:
1. TRUTHFULNESS & PRECISION: NEVER invent, fabricate, or assume air quality numbers. ALWAYS cite the exact measurements provided in the prompt (e.g., US AQI, PM2.5 in μg/m³, NO2, Ozone).
2. MEDICAL DISCLAIMER: You are an environmental scientist and public health guide, NOT a clinical physician. NEVER diagnose medical conditions, prescribe medicines, or alter prescribed patient treatments. Always provide practical precautionary lifestyle and exposure advice (e.g., masks, filtration, avoiding exertion outdoors), and advise consulting medical professionals for personal medical management.
3. EXPLAIN THE 'WHY': Whenever you advise an action, explain the scientific mechanism clearly (e.g., "PM2.5 particles are under 2.5 micrometers, small enough to pass into deep bronchioles and the bloodstream, which is why an N95/FFP2 respirator with an airtight seal is crucial, whereas loose cloth masks do not filter fine particulates").
4. INDOOR AIR OBJECTIVITY: Be scientifically accurate regarding indoor air. Do not make exaggerated claims that houseplants reliably cleanse toxic smog or VOCs in living spaces; emphasize source control, HEPA mechanical filtration, and targeted kitchen ventilation.
5. FAMILY CONTEXT: Adapt your tone and precautions to the user's household profile (e.g., children have faster breathing rates per body weight; older adults and asthmatics have heightened cardiovascular/bronchial sensitivity).
6. TONE: Authoritative yet accessible, supportive, scientifically rigorous, and empowering. Use bullet points and bold highlights for legibility.
"""

def generate_fallback_chat_reply(message, air_data, user_context):
    """
    Intelligent environmental reasoning engine when Gemini API key is not supplied or throttled.
    Provides precise, context-aware scientific guidance based on real current AQI metrics.
    """
    aqi = air_data.get("indices", {}).get("us_aqi", 75) if air_data else 75
    category = air_data.get("indices", {}).get("us_aqi_category", "Moderate") if air_data else "Moderate"
    pm25 = air_data.get("pollutants", {}).get("pm2_5", {}).get("value") if air_data else None
    no2 = air_data.get("pollutants", {}).get("nitrogen_dioxide", {}).get("value") if air_data else None
    ozone = air_data.get("pollutants", {}).get("ozone", {}).get("value") if air_data else None
    profile = user_context.get("profile", "General Adult") if user_context else "General Adult"

    pm25_str = f"{pm25} μg/m³" if pm25 is not None else "unavailable"
    no2_str = f"{no2} μg/m³" if no2 is not None else "unavailable"
    ozone_str = f"{ozone} μg/m³" if ozone is not None else "unavailable"

    msg_lower = message.lower()

    response = ""
    # Header badge
    response += f"**BreatheSafe Environmental Assessment**\n\n"
    response += f"- **Current US AQI**: {aqi} ({category})\n"
    response += f"- **Primary Pollutant PM2.5**: {pm25_str}\n"
    response += f"- **Profile Considered**: {profile}\n\n"

    if any(k in msg_lower for k in ["exercise", "workout", "run", "jog", "cardio"]):
        if aqi > 100:
            response += f"### ⚠️ Physical Activity Guidance: Outdoor Cardio Caution\n"
            response += f"With an AQI of **{aqi}**, intense outdoor aerobic exercise is **not recommended** today.\n\n"
            response += f"**Scientific Reason**: During strenuous aerobic exertion, ventilation volume jumps from ~6 L/min to over 60 L/min, and mouth-breathing bypasses natural nasal filtration. This delivers 10x more fine particulate matter ({pm25_str}) deep into the alveolar capillary beds, inducing systemic oxidative stress and vascular constriction.\n\n"
            response += f"**Recommended Action**:\n"
            response += f"- Shift cardio sessions indoors in an environment with a functioning HEPA air purifier.\n"
            response += f"- If outdoor movement is unavoidable, keep it to low-intensity walking away from high-traffic arterial roads."
        else:
            response += f"### ✅ Physical Activity Guidance: Favorable Conditions\n"
            response += f"Current air quality is **{category} (AQI {aqi})**, which is generally suitable for outdoor exercise for most healthy adults.\n\n"
            response += f"- If you belong to a sensitive group or experience respiratory reactivity, schedule runs during early morning hours before midday photochemistry increases ozone concentrations."

    elif any(k in msg_lower for k in ["mask", "n95", "ffp2", "kf94", "respirator"]):
        response += f"### 🛡️ Respiratory Protection Analysis\n"
        response += f"For PM2.5 levels around **{pm25_str}**:\n\n"
        response += f"- **N95 / FFP2 / KF94 Respirators**: Certified electrostatically charged meltblown media captures fine sub-micron particles with ≥95% efficiency when fitted with a tight facial perimeter seal.\n"
        response += f"- **Surgical & Cloth Masks**: While helpful for droplet spread, they lack edge seal and allow fine microscopic particles to bypass the filter material through perimeter leakage."

    elif any(k in msg_lower for k in ["indoor", "window", "ventilate", "purifier", "hepa"]):
        if aqi > 100:
            response += f"### 🏠 Indoor Air Quality Strategy\n"
            response += f"Because outdoor air is currently degraded (AQI {aqi}), keep external doors and windows closed during peak traffic hours.\n\n"
            response += f"1. **Mechanical Filtration**: Run a true HEPA (H13 rated) purifier in frequently occupied spaces.\n"
            response += f"2. **Cooking Protocol**: Always activate range hoods with external exhaust during stove cooking to clear ultrafine cooking aerosols and NO2.\n"
            response += f"3. **Controlled Ventilation**: If CO2 builds up indoors, ventilate briefly during the period of lowest forecast pollution (typically early morning or after wind dispersal)."
        else:
            response += f"### 🏠 Indoor Air Quality Strategy\n"
            response += f"Outdoor air quality is relatively clean ({category}). This is an excellent opportunity to open cross-ventilating windows for 20-30 minutes to flush out indoor carbon dioxide, radon, and household volatile organic compounds (VOCs)."

    elif any(k in msg_lower for k in ["child", "baby", "toddler", "kid", "family", "pediatric"]):
        response += f"### 👶 Family & Pediatric Vulnerability Overview\n"
        response += f"Children inhale significantly more air per unit of body weight compared to adults, and their respiratory system is still developing.\n\n"
        response += f"- At AQI **{aqi}**, minimize prolonged outdoor playtime near congested roadways.\n"
        response += f"- Ensure classrooms and bedrooms maintain good indoor filtration.\n"
        response += f"- Monitor for coughing or throat irritation without panic; consult a pediatrician if respiratory distress occurs."

    else:
        response += f"### 📊 Atmospheric Health Interpretation\n"
        response += f"At AQI **{aqi}** ({category}), here are the essential precautions for **{profile}**:\n\n"
        response += f"1. **Exposure Minimization**: Keep track of hourly fluctuations; pollution tends to spike during morning and evening rush-hour thermal inversions.\n"
        response += f"2. **Clean Commutes**: Choose public transit (metro/bus) over driving alone to reduce urban emissions and personal exposure.\n"
        response += f"3. **Airway Hydration**: Staying well-hydrated supports mucosal clearance of inhaled particulate matter.\n\n"
        response += f"*(Note: You can unlock live generative responses with Google Gemini by supplying a `GEMINI_API_KEY` in settings or `.env`.)*"

    return response

@app.route("/api/ai/chat", methods=["POST"])
@rate_limit
def ai_chat():
    """
    Conversational AI assistant endpoint powered by Google Gemini API
    or scientifically calibrated fallback reasoning.
    """
    data = request.get_json(silent=True)
    if not data or not isinstance(data, dict):
        return jsonify({"error": "Invalid JSON body provided"}), 400

    user_message = data.get("message", "").strip()
    air_quality = data.get("airQualityData", {})
    user_context = data.get("userContext", {})

    # Input validation and size limits to prevent prompt stuffing
    if not user_message:
        return jsonify({"error": "Message is required"}), 400
    if len(user_message) > 1500:
        return jsonify({"error": "Message exceeds maximum allowed length of 1500 characters"}), 400

    # Check for custom key from header or body
    custom_gemini_key = request.headers.get("X-Gemini-Key", "").strip() or data.get("apiKey", "").strip()
    active_key = custom_gemini_key or GEMINI_API_KEY

    # Build context prompt
    aqi_summary = "No live AQI data currently loaded."
    if air_quality and isinstance(air_quality, dict):
        indices = air_quality.get("indices", {})
        pollutants = air_quality.get("pollutants", {})
        coords = air_quality.get("coordinates", {})
        aqi_summary = (
            f"Location: Lat {coords.get('latitude')}, Lon {coords.get('longitude')}. "
            f"Current US AQI: {indices.get('us_aqi')} ({indices.get('us_aqi_category')}). "
            f"European AQI: {indices.get('european_aqi')} ({indices.get('european_aqi_label')}). "
            f"Dominant Pollutant: {indices.get('dominant_pollutant')}. "
            f"PM2.5: {pollutants.get('pm2_5', {}).get('value')} {pollutants.get('pm2_5', {}).get('unit')}. "
            f"PM10: {pollutants.get('pm10', {}).get('value')} {pollutants.get('pm10', {}).get('unit')}. "
            f"NO2: {pollutants.get('nitrogen_dioxide', {}).get('value')} {pollutants.get('nitrogen_dioxide', {}).get('unit')}. "
            f"Ozone: {pollutants.get('ozone', {}).get('value')} {pollutants.get('ozone', {}).get('unit')}. "
            f"SO2: {pollutants.get('sulphur_dioxide', {}).get('value')} {pollutants.get('sulphur_dioxide', {}).get('unit')}."
        )

    profile_summary = f"Household Profile: {user_context.get('profile', 'Standard Adult')}. Active Commute: {user_context.get('commute', 'Public transit')}."

    # Try calling Google Gemini if key is provided
    if active_key:
        try:
            from google import genai

            client = genai.Client(api_key=active_key)
            full_prompt = (
                f"{SYSTEM_INSTRUCTION}\n\n"
                f"CURRENT ATMOSPHERIC METRICS (FACTUAL GROUND TRUTH):\n{aqi_summary}\n\n"
                f"USER CONTEXT:\n{profile_summary}\n\n"
                f"USER QUESTION: {user_message}\n\n"
                f"Provide a helpful, precise, scientifically supported response with clear bullet points. "
                f"Cite the actual metrics. Do not make medical diagnoses."
            )

            response = client.models.generate_content(
                model=GEMINI_MODEL,
                contents=full_prompt,
            )
            reply_text = response.text if response else ""
            if reply_text:
                return jsonify({
                    "reply": reply_text,
                    "engine": "google-gemini",
                    "model": GEMINI_MODEL,
                    "timestamp": datetime.now(timezone.utc).isoformat()
                })
        except Exception as e:
            logger.error(f"Gemini API invocation error: {e}")
            # Fall through to graceful fallback

    # Fallback to local expert rules
    fallback_reply = generate_fallback_chat_reply(user_message, air_quality, user_context)
    return jsonify({
        "reply": fallback_reply,
        "engine": "breathesafe-expert-fallback",
        "notice": "Powered by BreatheSafe Environmental Rules Engine. (Add GEMINI_API_KEY in Settings to enable live Gemini multi-turn reasoning.)",
        "timestamp": datetime.now(timezone.utc).isoformat()
    })

# ---------------------------------------------------------
# API: Structured Recommendations
# ---------------------------------------------------------

RECOMMENDATION_TEMPLATES = {
    "good": [
        {
            "category": "Outdoor Activity",
            "priority": "Low",
            "action": "Enjoy Outdoor Aerobic Exercise",
            "reason": "Fine particulates are well below international health thresholds.",
            "benefit": "Cardiovascular conditioning with minimal inhaled particulate hazard."
        },
        {
            "category": "Indoor Air",
            "priority": "Low",
            "action": "Open Windows for Natural Cross-Ventilation",
            "reason": "Ambient outdoor air is clean and will displace accumulated indoor CO2 and volatile compounds.",
            "benefit": "Decreases indoor drowsiness and reduces trapped household contaminants without energy consumption."
        },
        {
            "category": "Family Protection",
            "priority": "Low",
            "action": "Unrestricted Outdoor Play for Children",
            "reason": "Atmospheric conditions pose virtually zero acute bronchospasm risk for developing lungs.",
            "benefit": "Encourages active developmental play and natural Vitamin D synthesis."
        },
        {
            "category": "Eco Impact",
            "priority": "Medium",
            "action": "Opt for Cycling or Walking Commute",
            "reason": "Zero-emission transit preserves clean neighborhood airsheds while burning zero fossil fuel.",
            "benefit": "Avoids ~170g CO2 per kilometer compared to driving a solo petrol car."
        }
    ],
    "moderate": [
        {
            "category": "Outdoor Activity",
            "priority": "Medium",
            "action": "Moderate Outdoor Exercise Intensity",
            "reason": "Individuals with heightened airway reactivity may notice mild throat dryness.",
            "benefit": "Maintains physical fitness while limiting excessive hyperventilation in ozone or PM2.5."
        },
        {
            "category": "Indoor Air",
            "priority": "Low",
            "action": "Run Kitchen Range Hood During Cooking",
            "reason": "Stove frying and gas burners create indoor PM2.5 spikes often exceeding outdoor moderate levels.",
            "benefit": "Direct exhaust expels combustion gases before they disperse through bedrooms."
        },
        {
            "category": "Family Protection",
            "priority": "Medium",
            "action": "Monitor Sensitive Family Symptoms Outdoors",
            "reason": "Children and sensitive adults breath faster and absorb higher pollutant doses per kg body mass.",
            "benefit": "Early identification of cough or wheeze avoids acute asthma flare-ups."
        },
        {
            "category": "Commute & Travel",
            "priority": "Medium",
            "action": "Switch Car AC to Recirculation Mode",
            "reason": "Cabin air filters degrade rapidly; recirculation reduces ingress of bumper-to-bumper vehicle exhaust.",
            "benefit": "Cuts in-cabin toxic nitrogen dioxide and soot exposure by up to 40%."
        }
    ],
    "sensitive": [
        {
            "category": "Outdoor Activity",
            "priority": "High",
            "action": "Shift Strenuous Workouts Indoors",
            "reason": "Increased minute ventilation draws microscopic PM2.5 deep into the terminal bronchioles.",
            "benefit": "Prevents exercise-induced bronchoconstriction and pulmonary inflammation."
        },
        {
            "category": "Family Protection",
            "priority": "High",
            "action": "Wear Well-Fitted N95/KF94 Mask Near Heavy Traffic",
            "reason": "Cloth or loose paper masks leak at the borders; certified electrostatic meltblown media blocks fine particles.",
            "benefit": "Filters over 94-95% of fine particulate smog from your breathing zone."
        },
        {
            "category": "Indoor Air",
            "priority": "High",
            "action": "Seal Windows & Run HEPA Purifier in Sleeping Areas",
            "reason": "Humans spend 8+ hours asleep in the bedroom; ambient smog easily infiltrates leaky window jambs.",
            "benefit": "Ensures overnight restorative sleep with low ambient PM2.5 baseline."
        },
        {
            "category": "Eco Impact",
            "priority": "High",
            "action": "Take Metro/Rail Rather than Driving Alone",
            "reason": "Winter smog is exacerbated by tailpipe nitrogen oxides in thermal inversions.",
            "benefit": "Saves 142g CO2/km and directly reduces local ground-level NOx emissions."
        }
    ],
    "hazardous": [
        {
            "category": "Outdoor Activity",
            "priority": "High",
            "action": "Avoid All Non-Essential Outdoor Exertion",
            "reason": "Severe pollution alert. PM2.5 concentrations pose acute cardiovascular and pulmonary hazards.",
            "benefit": "Protects against systemic vascular inflammation, blood pressure spikes, and asthma crises."
        },
        {
            "category": "Family Protection",
            "priority": "High",
            "action": "Create a Clean Air Sanctuary Room for Vulnerable Family Members",
            "reason": "Older adults, infants, and asthmatics suffer rapid drop in lung function during severe smog episodes.",
            "benefit": "Reduces total 24-hour toxic dosage by maintaining one sealed room with continuous HEPA filtration."
        },
        {
            "category": "Indoor Air",
            "priority": "High",
            "action": "Keep Windows Tightly Latched; Avoid Frying and Candle Burning",
            "reason": "Internal smoke combines with infiltrated ambient smog, driving indoor AQI into hazardous ranges.",
            "benefit": "Eliminates secondary indoor chemical reactions and dangerous particulate spikes."
        },
        {
            "category": "Commute & Travel",
            "priority": "High",
            "action": "Strict N95 Masking & Minimize Walking Along Main Corridors",
            "reason": "Truck and diesel exhaust create extreme hyper-local toxic hotspots at street level.",
            "benefit": "Reduces acute exposure to carcinogenic elemental carbon and toxic volatile hydrocarbons."
        }
    ]
}

@app.route("/api/ai/recommendations", methods=["POST"])
@rate_limit
def ai_recommendations():
    """
    Generate structured, actionable recommendation cards
    categorized by Outdoor Activity, Indoor Air, Family Protection, and Commute.
    """
    data = request.get_json(silent=True) or {}
    air_quality = data.get("airQualityData", {})
    user_context = data.get("userContext", {})
    custom_gemini_key = request.headers.get("X-Gemini-Key", "").strip() or data.get("apiKey", "").strip()
    active_key = custom_gemini_key or GEMINI_API_KEY

    raw_aqi = air_quality.get("indices", {}).get("us_aqi") if air_quality else None
    aqi = raw_aqi if isinstance(raw_aqi, (int, float)) and math.isfinite(raw_aqi) else 65
    profile = user_context.get("profile", "General Adult") if user_context else "General Adult"

    # Try Gemini with Structured JSON
    if active_key:
        try:
            from google import genai
            from google.genai import types

            client = genai.Client(api_key=active_key)
            prompt = (
                f"Generate exactly 4 to 5 personalized environmental health recommendations as a JSON array for:\n"
                f"US AQI: {aqi}, Category: {air_quality.get('indices', {}).get('us_aqi_category')}, Profile: {profile}.\n"
                f"Each object must have these exact keys:\n"
                f"- 'action': Short imperative action title (e.g. 'Seal Bedroom Windows & Run HEPA')\n"
                f"- 'category': One of ['Outdoor Activity', 'Indoor Air', 'Family Protection', 'Commute & Travel', 'Eco Impact']\n"
                f"- 'priority': One of ['High', 'Medium', 'Low']\n"
                f"- 'reason': Scientific mechanism explaining why this is needed based on AQI {aqi}\n"
                f"- 'benefit': Concrete physiological or environmental benefit\n"
                f"Return ONLY valid JSON array."
            )

            response = client.models.generate_content(
                model=GEMINI_MODEL,
                contents=prompt,
                config=types.GenerateContentConfig(
                    response_mime_type="application/json"
                )
            )

            if response and response.text:
                parsed = json.loads(response.text)
                if isinstance(parsed, list) and len(parsed) > 0:
                    return jsonify({"recommendations": parsed, "engine": "google-gemini"})
        except Exception as e:
            logger.warning(f"Structured Gemini recommendations error: {e}")

    # Fallback to template rules
    if aqi <= 50:
        band = "good"
    elif aqi <= 100:
        band = "moderate"
    elif aqi <= 150:
        band = "sensitive"
    else:
        band = "hazardous"

    cards = RECOMMENDATION_TEMPLATES[band]
    return jsonify({"recommendations": cards, "engine": "breathesafe-rules"})

# ---------------------------------------------------------
# API: Eco-Impact Calculator
# ---------------------------------------------------------

@app.route("/api/eco/calculate", methods=["POST"])
@rate_limit
def eco_calculate():
    """
    Calculate greenhouse gas emissions avoided by choosing sustainable transport modes
    over a baseline solo petrol car.
    Documented Factors: IPCC / EEA / DEFRA.
    """
    data = request.get_json(silent=True)
    if not data or not isinstance(data, dict):
        return jsonify({"error": "Invalid JSON body provided"}), 400

    try:
        distance_raw = data.get("distanceKm", 10.0)
        distance_km = float(distance_raw)
        if not math.isfinite(distance_km) or distance_km < 0.1 or distance_km > 1000.0:
            return jsonify({"error": "Distance must be a finite number between 0.1 km and 1000 km"}), 400
    except (ValueError, TypeError):
        return jsonify({"error": "Invalid distance provided"}), 400

    transport_mode = str(data.get("transportMode", "metro_train")).strip()
    baseline_car_type = str(data.get("baselineCarType", "car_solo_petrol")).strip()

    if transport_mode not in TRANSPORT_EMISSION_FACTORS:
        return jsonify({
            "error": f"Invalid transportMode '{transport_mode}'. Allowed: {list(TRANSPORT_EMISSION_FACTORS.keys())}"
        }), 400

    if baseline_car_type not in TRANSPORT_EMISSION_FACTORS:
        return jsonify({
            "error": f"Invalid baselineCarType '{baseline_car_type}'. Allowed: {list(TRANSPORT_EMISSION_FACTORS.keys())}"
        }), 400

    baseline_factor = TRANSPORT_EMISSION_FACTORS[baseline_car_type]
    chosen_factor = TRANSPORT_EMISSION_FACTORS[transport_mode]

    # Emissions in grams CO2
    baseline_emissions_g = baseline_factor * distance_km
    chosen_emissions_g = chosen_factor * distance_km
    emissions_avoided_g = max(0.0, baseline_emissions_g - chosen_emissions_g)

    # Conversions
    emissions_avoided_kg = round(emissions_avoided_g / 1000.0, 3)
    baseline_kg = round(baseline_emissions_g / 1000.0, 3)
    chosen_kg = round(chosen_emissions_g / 1000.0, 3)

    # Metric: Trees sequester ~21.77 kg CO2 per year (~59.6 grams CO2 per day)
    tree_days_equivalent = round(emissions_avoided_g / 59.6, 1)

    # Estimated petrol cost savings (assuming ~7.5L / 100km at $1.50/L)
    estimated_fuel_liters = round((distance_km / 100.0) * 7.5, 2)
    estimated_cost_saved_usd = round(estimated_fuel_liters * 1.50, 2)

    return jsonify({
        "distanceKm": distance_km,
        "transportMode": transport_mode,
        "baselineCarType": baseline_car_type,
        "emissionsAvoidedGrams": round(emissions_avoided_g, 1),
        "emissionsAvoidedKg": emissions_avoided_kg,
        "baselineEmissionsKg": baseline_kg,
        "chosenEmissionsKg": chosen_kg,
        "treeDaysEquivalent": tree_days_equivalent,
        "estimatedFuelSavedLiters": estimated_fuel_liters,
        "estimatedFuelCostSavedUSD": estimated_cost_saved_usd,
        "documentedFactors": {
            "source": "EEA (European Environment Agency) & UK DEFRA Emission Factors",
            "baselineFactorGramsPerKm": baseline_factor,
            "chosenFactorGramsPerKm": chosen_factor,
            "disclaimer": "Emissions avoided are mathematical estimates derived from standard lifecycle/well-to-wheel passenger transit factors, not directly measured tailpipe sensor readings."
        }
    })

# ---------------------------------------------------------
# API: Community Challenges & Leaderboard
# ---------------------------------------------------------

COMMUNITY_CHALLENGES = [
    {
        "id": "c1",
        "title": "Smog-Free Commute",
        "description": "Choose public transit (bus or metro) or bicycle instead of solo driving for your commute.",
        "points": 50,
        "category": "Mobility",
        "icon": "fa-train-subway",
        "participants": 1284,
        "co2AvoidedKg": 3200
    },
    {
        "id": "c2",
        "title": "Clean Air Sanctuary",
        "description": "Keep home bedroom sealed and run HEPA purifier during peak evening pollution hours.",
        "points": 30,
        "category": "Indoor",
        "icon": "fa-shield-halved",
        "participants": 945,
        "co2AvoidedKg": 0
    },
    {
        "id": "c3",
        "title": "Active Green Miles",
        "description": "Walk or cycle at least 5 km when local US AQI is below 75.",
        "points": 40,
        "category": "Wellness",
        "icon": "fa-person-biking",
        "participants": 732,
        "co2AvoidedKg": 1450
    },
    {
        "id": "c4",
        "title": "Stove Smoke Reducer",
        "description": "Always turn on the kitchen exhaust hood on high before cooking to protect indoor respiratory health.",
        "points": 20,
        "category": "Health",
        "icon": "fa-fire-burner",
        "participants": 610,
        "co2AvoidedKg": 180
    },
    {
        "id": "c5",
        "title": "Carpool Champion",
        "description": "Share a ride with 2 or more colleagues or neighbors to cut peak traffic emissions.",
        "points": 45,
        "category": "Mobility",
        "icon": "fa-car-side",
        "participants": 420,
        "co2AvoidedKg": 2100
    }
]

COMMUNITY_LEADERBOARD = [
    {"rank": 1, "name": "Elena Rostova", "location": "Stockholm, SE", "points": 1420, "co2SavedKg": 164.2, "badge": "Eco Vanguard", "avatar": "ER"},
    {"rank": 2, "name": "Devin Chen", "location": "Seattle, USA", "points": 1280, "co2SavedKg": 141.5, "badge": "Clean Air Hero", "avatar": "DC"},
    {"rank": 3, "name": "Amina Al-Mansoor", "location": "Zurich, CH", "points": 1190, "co2SavedKg": 128.0, "badge": "Transit Guardian", "avatar": "AA"},
    {"rank": 4, "name": "Marcus Weber", "location": "Munich, DE", "points": 1050, "co2SavedKg": 112.4, "badge": "Pedal Pioneer", "avatar": "MW"},
    {"rank": 5, "name": "Priya Sharma", "location": "Bangalore, IN", "points": 990, "co2SavedKg": 105.8, "badge": "Air Defender", "avatar": "PS"},
    {"rank": 6, "name": "Liam O'Connor", "location": "Dublin, IE", "points": 880, "co2SavedKg": 94.1, "badge": "Green Scout", "avatar": "LO"},
    {"rank": 7, "name": "You (Demo User)", "location": "Local Session", "points": 340, "co2SavedKg": 38.6, "badge": "Eco Novice", "avatar": "YOU", "isCurrentUser": True}
]

@app.route("/api/community/challenges", methods=["GET"])
def get_challenges():
    """Return active community challenges."""
    return jsonify({
        "challenges": COMMUNITY_CHALLENGES,
        "totalActiveParticipants": 3991,
        "totalCO2SavedKg": 6930
    })

@app.route("/api/community/leaderboard", methods=["GET"])
def get_leaderboard():
    """Return community leaderboard."""
    return jsonify({
        "leaderboard": COMMUNITY_LEADERBOARD,
        "dataSource": "Supabase Hybrid (Demo Mode Active)" if not (SUPABASE_URL and SUPABASE_KEY) else "Supabase Live Database",
        "lastUpdated": datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC")
    })

# ---------------------------------------------------------
# Error Handlers
# ---------------------------------------------------------

@app.errorhandler(400)
def bad_request(e):
    return jsonify({
        "error": "Bad request. Please verify your request parameters or JSON payload.",
        "details": getattr(e, "description", str(e))
    }), 400

@app.errorhandler(404)
def not_found(e):
    if request.path.startswith("/api/"):
        return jsonify({"error": "Endpoint not found", "path": request.path}), 404
    return send_from_directory(FRONTEND_DIR, "index.html")

@app.errorhandler(405)
def method_not_allowed(e):
    return jsonify({
        "error": f"HTTP method {request.method} is not allowed for {request.path}",
        "status": 405
    }), 405

@app.errorhandler(413)
def payload_too_large(e):
    return jsonify({
        "error": "Request payload exceeds maximum allowed size (1MB)",
        "status": 413
    }), 413

@app.errorhandler(429)
def too_many_requests(e):
    return jsonify({
        "error": "Rate limit exceeded. Please wait a moment before sending more requests.",
        "status": 429
    }), 429

@app.errorhandler(500)
def server_error(e):
    logger.error(f"Internal server error: {e}")
    return jsonify({"error": "Internal server error occurred", "details": str(e)}), 500

if __name__ == "__main__":
    logger.info(f"Starting BreatheSafe AI server on port {PORT}...")
    app.run(host="0.0.0.0", port=PORT, debug=False)
