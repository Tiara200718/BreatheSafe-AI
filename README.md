# 🍃 BreatheSafe AI — Breathe Smarter. Live Healthier.

> **Next-Generation Environmental Intelligence & Family Respiratory Defense Platform**  
> Navigating urban air pollution, winter smog, and indoor air risks through live atmospheric modeling, personalized Google Gemini AI reasoning, and sustainable lifestyle alternatives.

---

## 🌟 Executive Summary

**BreatheSafe AI** is an advanced environmental intelligence platform designed for urban families, individuals with respiratory vulnerabilities, and eco-conscious communities.

Families often struggle to make informed decisions about school commutes, outdoor exercise, indoor ventilation, mask efficacy, and personal carbon emissions during periods of severe urban smog.

BreatheSafe AI bridges this gap by combining:

1. **Live Atmospheric Modeling** from Open-Meteo.
2. **Generative AI** using the official Google GenAI Python SDK (`google-genai`).
3. **Personalized Precautionary Guidance** for vulnerable household members.
4. **Indoor Air Quality Advice** including ventilation and filtration recommendations.
5. **Mobility Emissions Simulation** using documented emission factors.

---
## 🔗 Project Links

- **GitHub Repository:** https://github.com/Tiara200718/BreatheSafe-AI
- **Live Demo:** https://breathesafe-ai-kkfi.onrender.com

## 🏛️ System Architecture

```text
+--------------------------------------------------------------+
|                    CLIENT FRONTEND                           |
|       HTML5 + CSS3 + Vanilla JavaScript                      |
|       Leaflet Maps | Chart.js | Google Fonts                 |
+----------------------------+---------------------------------+
                             |
                       REST API (/api/*)
                             |
+----------------------------v---------------------------------+
|                    BACKEND ENGINE                            |
|                 Python Flask Framework                       |
|       Rate Limiting | Validation | CORS | Error Handling     |
+---------------+------------------+---------------------------+
                |                  |
        +-------v------+   +-------v----------+
        | Google Gemini|   | Open-Meteo APIs  |
        | AI Assistant |   | Air Quality Data |
        +--------------+   +------------------+
                |
        +-------v------+
        | Supabase     |
        | PostgreSQL   |
        +--------------+
```

---

## 🚀 Key Modules & Capabilities

### 1. 📊 Live Multi-Pollutant Dashboard

- EPA and European AQI gauges.
- Real-time PM2.5, PM10, NO₂, SO₂, O₃ and CO readings.
- Dynamic pollution severity indicators.
- Interactive Chart.js graphs for pollution forecasts.
- Scientific transparency about regional atmospheric model data.

### 2. 🗺️ Interactive Pollution Map

- Leaflet integration with OpenStreetMap.
- Interactive click-to-inspect map.
- Global city quick presets.
- GPS-based location detection.
- Location-based pollution information.

### 3. 🤖 Gemini AI Assistant

- Conversational AI powered by Google Gemini.
- Uses live air-quality data to provide contextual recommendations.
- Explains pollution-related precautions.
- Provides general safety guidance without medical diagnoses.
- Fallback reasoning engine when external AI services are unavailable.

### 4. 👨‍👩‍👧‍👦 Family Protection

- Configurable profiles for children, adults and older adults.
- Support for respiratory sensitivity profiles.
- Personalized precautions based on air-quality conditions.
- Custom family member management.

### 5. 🏠 Indoor Air Advisor

- Ventilation recommendations.
- Room-specific air-quality guidance.
- Indoor pollution prevention suggestions.
- HEPA filtration and source-control information.

### 6. 📅 Smart Daily Planner

- Morning commute recommendations.
- Workspace precautions.
- Outdoor exercise planning.
- Evening pollution precautions.
- Overnight indoor air-quality suggestions.

### 7. 🚗 Eco Impact Simulator

- Compare different transportation methods.
- Petrol car, EV, hybrid, carpool, bus, metro, walking and cycling.
- Customizable travel distance.
- Estimated CO₂ savings.
- Environmental impact calculations.

### 8. 📈 Eco Action Tracker

- Record sustainable daily actions.
- Track eco scores.
- Badge progression.
- Weekly avoided-emissions chart.

### 9. 🏆 Community Challenges & Leaderboard

- Neighborhood sustainability challenges.
- Community participation.
- Leaderboard showcasing contributions.
- Supabase-ready community storage.

### 10. ⚙️ Settings & Configuration

- Gemini API configuration.
- Profile preferences.
- Measurement units.
- Automatic refresh intervals.

---

## 🛠️ Tech Stack

| Layer | Technology |
|---|---|
| Frontend | HTML5, CSS3, JavaScript |
| Backend | Python Flask |
| AI Integration | Google Gemini API |
| AI SDK | google-genai |
| Air Quality | Open-Meteo API |
| Geocoding | Open-Meteo Geocoding API |
| Mapping | Leaflet.js, OpenStreetMap |
| Charts | Chart.js |
| Database Design | Supabase PostgreSQL |
| Deployment | Render |

---

## 💻 Local Development Setup (Windows)

### 1. Open the project folder

```powershell
cd "C:\Users\Kailash\Downloads\Air Quality Index"
```

### 2. Create a virtual environment

```powershell
python -m venv .venv
```

Activate it:

```powershell
.venv\Scripts\Activate.ps1
```

If PowerShell blocks script execution:

```powershell
Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass
```

### 3. Install dependencies

```powershell
pip install -r backend/requirements.txt
```

### 4. Configure environment variables

Copy the example environment file:

```powershell
Copy-Item backend\.env.example backend\.env
```

Add your Gemini API key to `backend/.env`:

```env
PORT=5000
GEMINI_API_KEY=your_actual_gemini_api_key
GEMINI_MODEL=gemini-2.5-flash
```

Get your API key from [Google AI Studio](https://aistudio.google.com/).

**Security:** Never upload your `.env` file or expose your API key publicly.

### 5. Run the application

```powershell
python backend/app.py
```

Open your browser:

```text
http://localhost:5000
```

---

## 🌐 Deployment on Render

BreatheSafe AI includes a `render.yaml` configuration for deployment.

### Option A: Blueprint Deployment

1. Push the project to GitHub.
2. Open [Render Dashboard](https://dashboard.render.com/).
3. Select **New + → Blueprint**.
4. Connect your GitHub repository.
5. Configure `GEMINI_API_KEY` in environment variables.
6. Deploy the application.

### Option B: Manual Web Service

- **Environment:** Python 3
- **Build Command:**

```bash
pip install -r backend/requirements.txt
```

- **Start Command:**

```bash
cd backend && gunicorn app:app --bind 0.0.0.0:$PORT
```

- **Environment Variables:**

```text
PYTHON_VERSION=3.11.8
GEMINI_API_KEY=your_gemini_api_key
GEMINI_MODEL=gemini-2.5-flash
```

---

## 📡 REST API Reference

### 1. Health Status

`GET /api/health`

Returns the operational status of the application and its integrated services.

### 2. Geocoding Search

`GET /api/geocoding/search?q={city}`

Searches for global locations and coordinates.

### 3. Air Quality & Weather

`GET /api/air-quality?latitude={lat}&longitude={lon}&timezone=auto`

Returns air-quality readings and available forecast data.

### 4. Gemini AI Assistant
