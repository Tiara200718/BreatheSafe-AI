# 🍃 BreatheSafe AI — Breathe Smarter. Live Healthier.

> **Next-Generation Environmental Intelligence & Family Respiratory Defense Platform**  
> Navigating urban air pollution, winter smog, and indoor air risks through live atmospheric modeling, personalized Google Gemini AI reasoning, and sustainable lifestyle alternatives.

---

## 🌟 Executive Summary

**BreatheSafe AI** is an advanced, production-grade environmental intelligence platform designed for urban families, individuals with respiratory vulnerabilities, and eco-conscious communities. During periods of severe urban smog and seasonal thermal inversions, families struggle to make informed decisions about school commutes, outdoor exercise, indoor ventilation, mask efficacy, and personal carbon emissions.

BreatheSafe AI bridges this critical gap by fusing:
1. **Live High-Resolution Atmospheric Modeling** from Open-Meteo (European CAMS & NOAA GFS simulations)
2. **Context-Aware Generative AI** using the official Google GenAI Python SDK (`google-genai`)
3. **Evidence-Based Precautionary Guidance** tailored to vulnerable household demographics (infants, asthmatics, older adults)
4. **Actionable Indoor Air Engineering** (source control, true HEPA filtration, targeted ventilation)
5. **A Documented Mobility Emissions Simulator & Community Impact Engine** using verified IPCC/EEA/DEFRA lifecycle emission factors.

---

## 🏛️ System Architecture

```
+-----------------------------------------------------------------------------------+
|                            CLIENT FRONTEND (SPA)                                  |
|   HTML5 + Futuristic CSS3 (Dark Navy, Neon Green/Cyan, Glassmorphism) + Vanilla JS|
|   Leaflet (OpenStreetMap Map) | Chart.js 4.4 | FontAwesome 6 | Google Fonts       |
+-----------------------------------------+-----------------------------------------+
                                          | REST API Requests (/api/*)
                                          v
+-----------------------------------------------------------------------------------+
|                             BACKEND ENGINE (Flask)                                |
|   Rate Limiting | Input Validation | CORS | Error Handling | Hybrid Local Storage|
+-----------------------------------------+-----------------------------------------+
       |                                  |                                   |
       v                                  v                                   v
+------------------+             +--------------------+             +------------------+
|  Google Gemini   |             |  Open-Meteo APIs   |             | Supabase (Design)|
|  GenAI SDK 2.5   |             |  Air Quality Grid  |             | PostgreSQL Sync  |
|  Reasoning & JSON|             |  Geocoding Search  |             | Leaderboard &    |
|  Recommendations |             |  Ambient Weather   |             | Community Store  |
+------------------+             +--------------------+             +------------------+
```

---

## 🚀 Key Modules & Capabilities

### 1. 📊 Live Multi-Pollutant Dashboard
- **EPA & European AQI Gauges:** Instant visual severity levels (Good, Moderate, Sensitive Groups, Unhealthy, Very Unhealthy, Hazardous) with dynamic color-matched rings.
- **Pollutant Breakdown Grid:** Real-time concentrations for **PM2.5, PM10, Nitrogen Dioxide (NO₂), Sulphur Dioxide (SO₂), Ground-Level Ozone (O₃), Carbon Monoxide (CO), Atmospheric Dust, and UV Index**, plotted alongside WHO 24-hour guidelines.
- **48-Hour Predictive Trajectory:** Interactive Chart.js graph forecasting pollution peaks to help schedule commutes and exercise windows.
- **Scientific Transparency Disclaimer:** Prominently clarifies that atmospheric model grids represent regional air mass simulations (CAMS/GFS) rather than hyper-local micro-sensors.

### 2. 🗺️ Interactive Pollution Map
- Full Leaflet integration with standard OpenStreetMap tiles.
- Interactive click-to-inspect: click anywhere across the globe to immediately sample regional atmospheric pollution and set it as your active location.
- Global city quick presets (Delhi, London, New York, Tokyo, Paris, Los Angeles, Dubai, Beijing).
- GPS geolocation one-click detection.

### 3. 🤖 Gemini AI Assistant (google-genai SDK)
- Grounded conversational assistant that ingests the exact live air metrics and active household context.
- **Strict Ethical Boundaries:** Explains the physiological *why* behind each action without ever inventing readings or providing clinical medical diagnoses.
- Explains why N95/KF94 respirators with perimeter seals capture sub-micron PM2.5 while loose cloth masks leak.
- Fallback reasoning engine ensures 100% uptime even if external API limits are reached.

### 4. 👨‍👩‍👧‍👦 Family Protection & Household Roster
- Configurable profiles: **Children (Under 12), Older Adults (65+), People with Asthma / COPD, Healthy Adults, and Pregnancy**.
- Dynamically recalculates vulnerability risk scores and actionable safety rules whenever ambient AQI changes.
- Add and manage custom family members with persistent localStorage.

### 5. 🏠 Indoor Air Advisor
- **Dynamic Ventilation Decision Index:** Real-time recommendation on whether to open windows or keep them tightly latched, indicating the optimal forecast ventilation window.
- **Room-Specific Defense:** Tailored checklists for Master Bedroom (clean air sanctuary), Children's Nursery, Kitchen (cooking exhaust & back-burner rules), and Living Room.
- **Scientific Fact-Check:** Clarifies the persistent myth regarding houseplants, noting that potted plants cannot replace mechanical True HEPA filtration in real residential air exchange rates.

### 6. 📅 Smart Daily Planner
- Organizes the day into 5 critical time blocks (Morning Commute, Workspace, Afternoon Exercise, Evening Smog, and Overnight Sanctuary).
- **Exercise Safety Guardrail:** Strictly advises against intense outdoor aerobic cardio when AQI > 100 to prevent alveolar particulate loading, recommending indoor filtered alternatives.

### 7. 🚗 Eco Impact Simulator
- Compares travel alternatives (Solo Petrol Car, EV, Hybrid, Carpool, Urban Bus, Metro/Rail, Walking, Cycling) across customizable trip distances (1–80 km).
- Calculates estimated CO₂ avoided, tree-days equivalent sequestration, fuel dollars saved, and urban NOx/soot prevented using documented **EEA & UK DEFRA lifecycle emission factors**.

### 8. 📈 Eco Action Tracker
- Personal log to record sustainable actions (taking the metro, cycling, sealing bedroom sanctuaries, stove exhaust).
- Real-time eco score, badge progression, and rolling 7-day avoided emissions chart.

### 9. 🏆 Community Challenges & Leaderboard
- Collaborative neighborhood challenges ("Smog-Free Commute", "Clean Air Sanctuary").
- Live leaderboard syncing user contributions into a community showcase (Supabase ready).

### 10. ⚙️ Settings & Configuration
- Custom Gemini API key input directly in the browser UI or via backend `.env`.
- Profile defaults, measurement units (Metric/Imperial), and automatic refresh intervals (1 min, 5 min, 10 min, manual).

---

## 🛠️ Tech Stack

| Layer | Technology |
|---|---|
| **Frontend** | HTML5, CSS3 (Custom Glassmorphism, Dark Mode, CSS Grid/Flexbox), Vanilla JavaScript (ES6+) |
| **Backend** | Python Flask, Flask-CORS, Requests, Python-Dotenv |
| **AI Integration** | Google GenAI SDK (`google-genai>=0.1.1`), Google Gemini 2.5 Flash |
| **Air Quality & Weather** | Open-Meteo Air Quality API & Open-Meteo Weather Forecast API (No API key required) |
| **Geocoding** | Open-Meteo Geocoding Search API |
| **Mapping** | Leaflet.js 1.9 + OpenStreetMap |
| **Charts** | Chart.js 4.4.2 |
| **Database Design** | Supabase PostgreSQL (Configurable via environment variables with resilient client fallback) |
| **Deployment** | Render (`render.yaml` configuration with Gunicorn) |

---

## 💻 Local Development Setup (Windows PowerShell)

Follow these exact steps in Windows PowerShell to set up and run BreatheSafe AI locally:

### 1. Clone or Open Workspace
```powershell
cd "c:\Users\Kailash\Downloads\Air Quality Index"
```

### 2. Create and Activate Python Virtual Environment (Recommended)
```powershell
# Create venv
python -m venv .venv

# Activate venv in PowerShell
.venv\Scripts\Activate.ps1
```
*(If script execution is restricted in PowerShell, run `Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass` first).*

### 3. Install Required Dependencies
```powershell
pip install -r backend/requirements.txt
```

### 4. Configure Environment Variables
Copy the example environment file:
```powershell
Copy-Item backend\.env.example backend\.env
```
Open `backend\.env` in your text editor and add your Google Gemini API key:
```env
PORT=5000
GEMINI_API_KEY=your_actual_gemini_api_key_here
GEMINI_MODEL=gemini-2.5-flash
```
*(Get your free API key at [Google AI Studio](https://aistudio.google.com/)).*

> **Note:** If you don't have a Gemini API key immediately, the platform automatically activates its **BreatheSafe Environmental Rules Engine** fallback so that every feature, chart, calculation, and recommendation functions seamlessly! You can also paste your Gemini API key in the **Settings** tab inside the web app.

### 5. Launch the Application
```powershell
python backend/app.py
```
Open your browser and navigate to:
👉 **`http://localhost:5000`**

---

## 🌐 Deploy to Render

BreatheSafe AI is fully configured for continuous deployment on [Render](https://render.com) using the included `render.yaml`.

### Option A: Blueprints (1-Click Deployment)
1. Push this repository to GitHub or GitLab.
2. In the [Render Dashboard](https://dashboard.render.com), click **New +** > **Blueprint**.
3. Select your repository. Render will automatically parse `render.yaml` and provision the Web Service.
4. Set the `GEMINI_API_KEY` secret under Environment Variables in the Render dashboard.

### Option B: Manual Web Service Creation
- **Environment:** `Python 3`
- **Build Command:** `pip install -r backend/requirements.txt`
- **Start Command:** `cd backend && gunicorn app:app --bind 0.0.0.0:$PORT`
- **Environment Variables:**
  - `PYTHON_VERSION`: `3.11.8`
  - `GEMINI_API_KEY`: *(Your key from Google AI Studio)*
  - `GEMINI_MODEL`: `gemini-2.5-flash`

---

## 📡 REST API Reference

### 1. Health Status
- **`GET /api/health`**
  - Returns operational status of subsystems (Gemini, Open-Meteo, Supabase).

### 2. Geocoding Search
- **`GET /api/geocoding/search?q={city}`**
  - Autocomplete search for global coordinates and timezones via Open-Meteo.

### 3. Air Quality & Weather
- **`GET /api/air-quality?latitude={lat}&longitude={lon}&timezone=auto`**
  - Returns current US AQI, European AQI, PM2.5, PM10, NO₂, SO₂, O₃, CO, weather metrics, and 48-hour hourly forecasts.

### 4. Gemini AI Assistant Chat
- **`POST /api/ai/chat`**
  - **Headers:** `Content-Type: application/json`, `X-Gemini-Key: [optional]`
  - **Body:** `{ message: string, airQualityData: object, userContext: object }`
  - Returns context-grounded AI recommendations with zero medical diagnoses.

### 5. Structured Action Recommendations
- **`POST /api/ai/recommendations`**
  - Returns categorized action cards with specific mechanisms and benefits.

### 6. Eco Impact Calculation
- **`POST /api/eco/calculate`**
  - **Body:** `{ distanceKm: number, transportMode: string, baselineCarType: string }`
  - Returns avoided CO₂ (grams & kg), tree-days sequestration equivalent, and fuel savings based on DEFRA/EEA factors.

### 7. Community Challenges & Leaderboard
- **`GET /api/community/challenges`**
- **`GET /api/community/leaderboard`**

---

## 🔒 Security & Data Hygiene
- **No Hardcoded Secrets:** All credentials strictly read from environment variables or custom runtime headers.
- **Input Sanitization:** Latitudes/longitudes bounded to $[-90, 90]$ and $[-180, 180]$; distance inputs bounded to $[0.1, 1000]\text{ km}$.
- **In-Memory Rate Limiting:** Flask decorator protects endpoints against automated request surges.
- **Fail-Safe Fallbacks:** Robust error handling ensures the UI remains fully functional even when external APIs encounter timeouts.

---

## 👥 Hackathon Demonstration Guide

When presenting BreatheSafe AI to judges:
1. **Live Atmospheric Fetch:** Demonstrate searching for high-smog cities (e.g. *New Delhi*) vs cleaner cities (e.g. *Stockholm* or *Seattle*). Notice how the entire UI, gauges, risk matrices, and charts dynamically adapt.
2. **Interactive Map Click:** Open the Map tab, click on any random coordinate in the world, and watch the platform sample atmospheric grid simulations on the fly.
3. **AI Exposure Reasoning:** Ask Gemini *"Can my 7-year-old child run outside in this smog?"* Notice how the AI references the exact PM2.5 measurement, explains the fast respiratory rate of children, advises against intense outdoor cardio, and refrains from offering medical prescriptions.
4. **Indoor Ventilation Index:** Point out the intelligent ventilation advisor, which calculates whether opening windows introduces hazardous particulates vs clears indoor CO₂.
5. **Eco Simulator & Tracker:** Adjust the commute distance slider to 25 km, select *Metro / Rail*, observe the avoided emissions and tree sequestration metrics, and log the action into the personal Eco Tracker.

---

*BreatheSafe AI — Breathe Smarter. Live Healthier.*
