/**
 * BreatheSafe AI â€” Frontend Application Script
 * Orchestrates Air Quality Intelligence, Leaflet Map, Chart.js Visualizations,
 * Gemini AI Integration, Family Protections, and Sustainability Modules.
 */

// Application Global State
const state = {
  currentLocation: {
    name: "Chennai, Tamil Nadu, India",
    latitude: 13.0827,
    longitude: 80.2707,
    timezone: "Asia/Kolkata"
  },
  airQuality: null,
  activeProfile: "General Adult",
  customGeminiKey: localStorage.getItem("breathesafe_gemini_key") || "",
  units: localStorage.getItem("breathesafe_units") || "metric",
  autoRefreshIntervalSecs: parseInt(localStorage.getItem("breathesafe_refresh_interval") || "300", 10),
  refreshTimer: null,
  refreshCountdown: 300,
  countdownTimer: null,
  
  // Client-side cache to prevent redundant API calls
  clientCache: {
    airQuality: new Map(),       // "lat:lon" -> data
    recommendations: new Map()   // "aqi:profile" -> cards
  },

  // Eco Tracker
  tracker: {
    totalPoints: parseInt(localStorage.getItem("breathesafe_points") || "340", 10),
    totalCo2Kg: parseFloat(localStorage.getItem("breathesafe_co2") || "38.6"),
    actionsCount: parseInt(localStorage.getItem("breathesafe_actions_count") || "14", 10),
    history: JSON.parse(localStorage.getItem("breathesafe_history") || "null") || [
      { id: 1, title: "Took Metro Commute (15 km)", date: "Today, 08:30 AM", points: 50, co2Kg: 2.1 },
      { id: 2, title: "Ran HEPA Air Sanctuary overnight", date: "Yesterday, 10:15 PM", points: 30, co2Kg: 0.3 },
      { id: 3, title: "Walked 3 km for neighborhood groceries", date: "Nov 27, 04:00 PM", points: 40, co2Kg: 0.5 }
    ]
  },

  // Family Roster
  familyMembers: JSON.parse(localStorage.getItem("breathesafe_family") || "null") || [
    { id: "f1", name: "Aarav", type: "Child (Under 12)", notes: "Plays outdoor soccer; developing lungs" },
    { id: "f2", name: "Grandma Kamala", type: "Older Adult (65+)", notes: "Mild hypertension; cardiovascular caution" },
    { id: "f3", name: "Rohit", type: "Respiratory Sensitivity / Asthma", notes: "Uses albuterol inhaler; allergic to dust" },
    { id: "f4", name: "Meera", type: "General Adult", notes: "Daily office commuter" }
  ],

  // Simulator
  simulator: {
    distanceKm: 15,
    transportMode: "metro_train",
    baselineCarType: "car_solo_petrol"
  },

  // City presets
  cityPresets: [
    { name: "Chennai, IN", lat: 13.0827, lon: 80.2707, tz: "Asia/Kolkata" },
    { name: "New Delhi, IN", lat: 28.6139, lon: 77.2090, tz: "Asia/Kolkata" },
    { name: "London, UK", lat: 51.5074, lon: -0.1278, tz: "Europe/London" },
    { name: "New York, USA", lat: 40.7128, lon: -74.0060, tz: "America/New_York" },
    { name: "Tokyo, Japan", lat: 35.6762, lon: 139.6503, tz: "Asia/Tokyo" },
    { name: "Paris, France", lat: 48.8566, lon: 2.3522, tz: "Europe/Paris" },
    { name: "Los Angeles, USA", lat: 34.0522, lon: -118.2437, tz: "America/Los_Angeles" },
    { name: "Dubai, UAE", lat: 25.2048, lon: 55.2708, tz: "Asia/Dubai" },
    { name: "Beijing, China", lat: 39.9042, lon: 116.4074, tz: "Asia/Shanghai" }
  ],

  // Leaflet map instance & markers
  map: null,
  mapMarker: null,

  // Chart instances
  hourlyChart: null,
  simChart: null,
  weeklyChart: null
};

// Transport emission factors (g CO2 per km)
const EMISSION_FACTORS = {
  car_solo_petrol: 170.0,
  car_solo_diesel: 165.0,
  car_hybrid: 105.0,
  car_ev: 45.0,
  carpool_2: 85.0,
  bus: 68.0,
  metro_train: 28.0,
  bicycle: 0.0,
  walking: 0.0
};

// ==========================================================================
// Centralized API Client with Timeout & Error Handling
// ==========================================================================
async function apiFetch(endpoint, options = {}) {
  const headers = {
    "Content-Type": "application/json",
    ...(options.headers || {})
  };
  if (state.customGeminiKey) {
    headers["X-Gemini-Key"] = state.customGeminiKey;
  }

  // Setup timeout controller (10s default)
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), options.timeoutMs || 10000);

  if (options.signal) {
    options.signal.addEventListener("abort", () => controller.abort());
  }

  try {
    const res = await fetch(endpoint, {
      ...options,
      headers,
      signal: controller.signal
    });
    clearTimeout(timeoutId);

    if (!res.ok) {
      let errDetails = `HTTP ${res.status}`;
      try {
        const errJson = await res.json();
        errDetails = errJson.error || errDetails;
      } catch (_) {}
      throw new Error(errDetails);
    }
    return await res.json();
  } catch (err) {
    clearTimeout(timeoutId);
    if (err.name === "AbortError") {
      throw new Error("Request timed out. Please check your connection.");
    }
    throw err;
  }
}

// ==========================================================================
// Initialization
// ==========================================================================
document.addEventListener("DOMContentLoaded", () => {
  setupNavigation();
  setupSearch();
  setupSettings();
  setupSimulator();
  setupTracker();
  setupFamilyModule();
  setupAIChat();
  setupQuickActions();
  setupAutoRefresh();
  setupConnectivityListeners();

  // Load initial air quality data
  fetchAirQuality(state.currentLocation.latitude, state.currentLocation.longitude, state.currentLocation.name);
  fetchCommunityData();

  // Update UI indicators
  updateTrackerUI();
  if (state.customGeminiKey) {
    const keyInput = document.getElementById("customGeminiKeyInput");
    if (keyInput) keyInput.value = state.customGeminiKey;
    const statusNotice = document.getElementById("geminiKeyStatusNotice");
    if (statusNotice) {
      statusNotice.innerHTML = 
        `<i class="fa-solid fa-circle-check text-green"></i> Custom client Gemini Key configured (${state.customGeminiKey.slice(0, 6)}...)`;
    }
  }
});

function setupConnectivityListeners() {
  window.addEventListener("online", () => {
    showToast("Internet connection restored. Synchronizing...", "success");
    fetchAirQuality(state.currentLocation.latitude, state.currentLocation.longitude, state.currentLocation.name);
  });
  window.addEventListener("offline", () => {
    showToast("You are currently offline. Displaying cached environmental data.", "error");
  });
}

// ==========================================================================
// Navigation & Tab Switching
// ==========================================================================
function setupNavigation() {
  const navItems = document.querySelectorAll(".nav-item");
  navItems.forEach(item => {
    item.addEventListener("click", () => {
      const tabId = item.getAttribute("data-tab");
      switchTab(tabId);

      // Close mobile sidebar if open
      const sidebar = document.getElementById("sidebar");
      if (sidebar) sidebar.classList.remove("open");
      const toggle = document.getElementById("mobileToggleBtn");
      if (toggle) toggle.setAttribute("aria-expanded", "false");
    });
  });

  // Mobile menu buttons
  const mobileToggle = document.getElementById("mobileToggleBtn");
  const mobileClose = document.getElementById("mobileCloseBtn");
  const sidebar = document.getElementById("sidebar");

  if (mobileToggle) {
    mobileToggle.addEventListener("click", () => {
      if (window.innerWidth > 768) { const closed = sidebar.classList.toggle("closed"); const main = document.querySelector(".main-content"); if (main) main.classList.toggle("sidebar-expanded", closed); mobileToggle.setAttribute("aria-expanded", String(!closed)); } else { const opened = sidebar.classList.toggle("open"); mobileToggle.setAttribute("aria-expanded", String(opened)); }
    });
  }
  if (mobileClose) {
    mobileClose.addEventListener("click", () => {
      sidebar.classList.remove("open");
      if (mobileToggle) mobileToggle.setAttribute("aria-expanded", "false");
    });
  }

  // Topbar profile selector change
  const topbarProfile = document.getElementById("topbarProfileSelect");
  if (topbarProfile) {
    topbarProfile.addEventListener("change", (e) => {
      state.activeProfile = e.target.value;
      const defaultProf = document.getElementById("defaultProfileSelect");
      if (defaultProf) defaultProf.value = state.activeProfile;
      updateProfileGuidance();
      showToast(`Household profile switched to: ${state.activeProfile}`, "info");
      fetchRecommendations();
    });
  }
}

function switchTab(tabId) {
  window.scrollTo({ top: 0, behavior: "smooth" });
  // Update nav buttons
  document.querySelectorAll(".nav-item").forEach(btn => {
    const isActive = btn.getAttribute("data-tab") === tabId;
    btn.classList.toggle("active", isActive);
    btn.setAttribute("aria-selected", isActive ? "true" : "false");
  });

  // Update tab sections
  document.querySelectorAll(".tab-content").forEach(section => {
    section.classList.toggle("active", section.id === `tab-${tabId}`);
  });

  // Special triggers on tab switch
  if (tabId === "map") {
    initOrUpdateMap();
  } else if (tabId === "simulator") {
    updateSimulator();
  } else if (tabId === "tracker") {
    renderWeeklyChart();
  }
}

// ==========================================================================
// API Calls: Air Quality & Weather
// ==========================================================================
async function fetchAirQuality(lat, lon, locationName = null, forceRefresh = false) {
  const refreshIcon = document.getElementById("refreshIcon");
  if (refreshIcon) refreshIcon.classList.add("fa-spin");

  const cacheKey = `${lat.toFixed(2)}:${lon.toFixed(2)}`;

  // Check client cache if not force refresh
  if (!forceRefresh && state.clientCache.airQuality.has(cacheKey)) {
    const cachedData = state.clientCache.airQuality.get(cacheKey);
    applyAirQualityData(cachedData, lat, lon, locationName);
    if (refreshIcon) refreshIcon.classList.remove("fa-spin");
    return;
  }

  try {
    const url = `/api/air-quality?latitude=${lat}&longitude=${lon}&timezone=auto`;
    const data = await apiFetch(url);

    // Save to client cache (max 20 entries)
    if (state.clientCache.airQuality.size >= 20) {
      const first = state.clientCache.airQuality.keys().next().value;
      state.clientCache.airQuality.delete(first);
    }
    state.clientCache.airQuality.set(cacheKey, data);

    applyAirQualityData(data, lat, lon, locationName);
    state.refreshCountdown = state.autoRefreshIntervalSecs;

  } catch (err) {
    console.error("fetchAirQuality error:", err);
    showToast(err.message || "Failed to update air quality data. Please retry.", "error");
  } finally {
    if (refreshIcon) refreshIcon.classList.remove("fa-spin");
  }
}

function applyAirQualityData(data, lat, lon, locationName) {
  state.airQuality = data;
  if (locationName) {
    state.currentLocation.name = locationName;
  }
  state.currentLocation.latitude = lat;
  state.currentLocation.longitude = lon;
  state.currentLocation.timezone = data.timezone || "auto";

  renderDashboard(data);
  updateProfileGuidance();
  updateVentilationAdvisor();
  renderDailyPlanner();
  fetchRecommendations();

  if (state.map) {
    updateMapMarker(lat, lon, data.indices.us_aqi);
  }
}

// ==========================================================================
// Dashboard Rendering
// ==========================================================================
function renderDashboard(data) {
  const indices = data.indices || {};
  const pollutants = data.pollutants || {};
  const weather = data.weather || {};

  // Location and update time
  const locNameEl = document.getElementById("currentLocationName");
  if (locNameEl) locNameEl.textContent = state.currentLocation.name;

  const coordsLabel = document.getElementById("currentCoordsLabel");
  if (coordsLabel) {
    coordsLabel.textContent = `${data.coordinates.latitude.toFixed(2)}Â° N, ${data.coordinates.longitude.toFixed(2)}Â° E`;
  }

  const updatedLabel = document.getElementById("lastUpdatedLabel");
  if (updatedLabel) updatedLabel.textContent = `Updated: ${data.last_updated}`;

  // Weather snapshot
  if (weather.temperature !== undefined && weather.temperature !== null) {
    const tempEl = document.getElementById("weatherTemp");
    if (tempEl) tempEl.textContent = `${Math.round(weather.temperature)}Â°C`;
  }
  if (weather.humidity !== undefined && weather.humidity !== null) {
    const humEl = document.getElementById("weatherHumidity");
    if (humEl) humEl.textContent = `${weather.humidity}% RH`;
  }
  if (weather.wind_speed !== undefined && weather.wind_speed !== null) {
    const windEl = document.getElementById("weatherWind");
    if (windEl) windEl.textContent = `${Math.round(weather.wind_speed)} km/h`;
  }

  // Hero AQI Display
  const usAqi = indices.us_aqi !== null && indices.us_aqi !== undefined ? Math.round(indices.us_aqi) : "--";
  const aqiNumEl = document.getElementById("usAqiValue");
  if (aqiNumEl) aqiNumEl.textContent = usAqi;

  const aqiRing = document.getElementById("aqiRing");
  const aqiColor = indices.us_aqi_color || "#00F5A0";
  if (aqiRing) {
    aqiRing.style.borderColor = aqiColor;
    aqiRing.style.boxShadow = `0 0 28px ${hexToRgba(aqiColor, 0.45)}`;
  }

  // Status dot in sidebar
  const statusDot = document.getElementById("aqiStatusDot");
  if (statusDot) {
    statusDot.style.background = aqiColor;
    statusDot.style.boxShadow = `0 0 8px ${aqiColor}`;
  }

  // Severity Title & Badge
  const sevTitle = indices.us_aqi_category || "Unknown";
  const titleEl = document.getElementById("aqiSeverityTitle");
  if (titleEl) {
    titleEl.textContent = sevTitle;
    titleEl.style.color = aqiColor;
  }
  
  const sevBadge = document.getElementById("aqiSeverityBadge");
  if (sevBadge) {
    sevBadge.textContent = sevTitle;
    sevBadge.style.color = aqiColor;
    sevBadge.style.borderColor = hexToRgba(aqiColor, 0.5);
    sevBadge.style.background = hexToRgba(aqiColor, 0.12);
  }

  const healthMsgEl = document.getElementById("aqiHealthMessage");
  if (healthMsgEl) {
    healthMsgEl.textContent = indices.health_advisory || "Monitoring regional air quality.";
  }

  // Secondary metrics
  const euroVal = document.getElementById("europeanAqiValue");
  if (euroVal) euroVal.textContent = indices.european_aqi !== null ? Math.round(indices.european_aqi) : "--";
  const euroLabel = document.getElementById("europeanAqiLabel");
  if (euroLabel) euroLabel.textContent = indices.european_aqi_label || "--";
  const domVal = document.getElementById("dominantPollutantValue");
  if (domVal) domVal.textContent = indices.dominant_pollutant || "PM2.5";

  // Precautionary advisory bar
  updateAdvisoryBar(indices.us_aqi);

  // Pollutants Breakdown Grid
  renderPollutantsGrid(pollutants);

  // Render 48-Hour Hourly Chart
  renderHourlyChart("us_aqi");

  // Update AI Chat Context Pill
  const chatContextPill = document.getElementById("chatContextText");
  if (chatContextPill) {
    chatContextPill.textContent = 
      `Active Context: ${state.currentLocation.name.split(",")[0]} (US AQI ${usAqi} - ${sevTitle}) â€¢ Profile: ${state.activeProfile}`;
  }
}

function updateAdvisoryBar(aqi) {
  const bar = document.getElementById("heroAdvisoryBar");
  const textEl = document.getElementById("heroAdvisoryText");
  if (!bar || !textEl) return;

  if (aqi === null || aqi === undefined) {
    textEl.textContent = "Atmospheric data currently synchronizing.";
    return;
  }

  if (aqi <= 50) {
    bar.style.borderColor = "rgba(0, 245, 160, 0.3)";
    bar.style.background = "rgba(0, 245, 160, 0.08)";
    textEl.innerHTML = "<strong>Favorable Air Quality:</strong> Ideal conditions for outdoor recreation, window ventilation, and active cycling commutes.";
  } else if (aqi <= 100) {
    bar.style.borderColor = "rgba(255, 209, 102, 0.3)";
    bar.style.background = "rgba(255, 209, 102, 0.08)";
    textEl.innerHTML = "<strong>Acceptable Air Quality:</strong> Unusually sensitive individuals should monitor throat irritation and limit prolonged heavy exertion near highways.";
  } else if (aqi <= 150) {
    bar.style.borderColor = "rgba(255, 159, 28, 0.3)";
    bar.style.background = "rgba(255, 159, 28, 0.08)";
    textEl.innerHTML = "<strong>Sensitive Groups Caution:</strong> Children, asthmatics, and older adults should shift vigorous cardio indoors. Wear N95 during rush-hour commutes.";
  } else if (aqi <= 200) {
    bar.style.borderColor = "rgba(239, 71, 111, 0.35)";
    bar.style.background = "rgba(239, 71, 111, 0.1)";
    textEl.innerHTML = "<strong>Unhealthy Smog Alert:</strong> Everyone should reduce heavy outdoor exertion. Keep windows closed, run bedroom HEPA purifiers, and wear sealed respirators outdoors.";
  } else {
    bar.style.borderColor = "rgba(157, 78, 221, 0.4)";
    bar.style.background = "rgba(157, 78, 221, 0.12)";
    textEl.innerHTML = "<strong>Severe / Hazardous Air Warning:</strong> Avoid all outdoor physical activity. Create an airtight indoor clean-air sanctuary with continuous mechanical HEPA filtration.";
  }
}

// Render Pollutants Cards
function renderPollutantsGrid(pollutants) {
  const grid = document.getElementById("pollutantsGrid");
  if (!grid) return;

  const fragment = document.createDocumentFragment();
  const keys = ["pm2_5", "pm10", "nitrogen_dioxide", "ozone", "sulphur_dioxide", "carbon_monoxide", "dust", "uv_index"];

  keys.forEach(key => {
    const item = pollutants[key];
    if (!item) return;

    const val = item.value !== null && item.value !== undefined ? roundToTwo(item.value) : "N/A";
    const unit = item.unit || "";
    
    // Calculate progress fill percentage relative to guideline reference
    let pct = 25;
    let color = "var(--neon-green)";

    if (key === "pm2_5" && item.value !== null) {
      pct = Math.min(100, (item.value / 75) * 100);
      if (item.value > 35) color = "var(--neon-red)";
      else if (item.value > 15) color = "var(--neon-amber)";
    } else if (key === "pm10" && item.value !== null) {
      pct = Math.min(100, (item.value / 150) * 100);
      if (item.value > 100) color = "var(--neon-red)";
      else if (item.value > 45) color = "var(--neon-amber)";
    } else if (key === "nitrogen_dioxide" && item.value !== null) {
      pct = Math.min(100, (item.value / 100) * 100);
      if (item.value > 50) color = "var(--neon-amber)";
    } else if (key === "ozone" && item.value !== null) {
      pct = Math.min(100, (item.value / 120) * 100);
      if (item.value > 100) color = "var(--neon-orange)";
    }

    const card = document.createElement("div");
    card.className = "pollutant-card";
    card.innerHTML = `
      <div class="pollutant-top">
        <span class="pollutant-name">${item.name}</span>
        <i class="fa-solid fa-atom text-cyan" aria-hidden="true"></i>
      </div>
      <div class="pollutant-val-row">
        <span class="pollutant-val">${val}</span>
        <span class="pollutant-unit">${unit}</span>
      </div>
      <div class="pollutant-meter" role="progressbar" aria-valuenow="${Math.round(pct)}" aria-valuemin="0" aria-valuemax="100">
        <div class="meter-fill" style="width: ${pct}%; background: ${color};"></div>
      </div>
      <div class="pollutant-guideline">
        <i class="fa-solid fa-circle-check" aria-hidden="true"></i>
        <span>${item.who_guideline ? `WHO Limit: ${item.who_guideline}` : item.description || ''}</span>
      </div>
    `;
    fragment.appendChild(card);
  });

  grid.innerHTML = "";
  grid.appendChild(fragment);
}

// ==========================================================================
// Chart.js: 48-Hour Forecast Trajectory
// ==========================================================================
function renderHourlyChart(pollutantKey = "us_aqi") {
  const ctx = document.getElementById("hourlyAqiChart");
  if (!ctx || !state.airQuality || !state.airQuality.hourly_forecast) return;

  const hourly = state.airQuality.hourly_forecast;
  const rawTimes = hourly.times || [];
  const rawValues = hourly[pollutantKey] || [];

  const labels = rawTimes.slice(0, 36).map(t => {
    const d = new Date(t);
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  });
  const dataPoints = rawValues.slice(0, 36);

  const pollutantTitles = {
    us_aqi: "US EPA AQI",
    pm2_5: "PM2.5 (Î¼g/mÂ³)",
    pm10: "PM10 (Î¼g/mÂ³)",
    no2: "Nitrogen Dioxide NOâ‚‚ (Î¼g/mÂ³)",
    ozone: "Ground-Level Ozone Oâ‚ƒ (Î¼g/mÂ³)"
  };

  const colors = {
    us_aqi: { border: "#00F5A0", bg: "rgba(0, 245, 160, 0.12)" },
    pm2_5: { border: "#00D2FF", bg: "rgba(0, 210, 255, 0.12)" },
    pm10: { border: "#FFD166", bg: "rgba(255, 209, 102, 0.12)" },
    no2: { border: "#EF476F", bg: "rgba(239, 71, 111, 0.12)" },
    ozone: { border: "#9D4EDD", bg: "rgba(157, 78, 221, 0.12)" }
  };

  const themeColor = colors[pollutantKey] || colors.us_aqi;
  const labelText = pollutantTitles[pollutantKey] || "Atmospheric Index";

  // If chart already exists, update data smoothly rather than destroying canvas
  if (state.hourlyChart) {
    state.hourlyChart.data.labels = labels;
    state.hourlyChart.data.datasets[0].label = labelText;
    state.hourlyChart.data.datasets[0].data = dataPoints;
    state.hourlyChart.data.datasets[0].borderColor = themeColor.border;
    state.hourlyChart.data.datasets[0].backgroundColor = themeColor.bg;
    state.hourlyChart.update();
  } else {
    state.hourlyChart = new Chart(ctx, {
      type: 'line',
      data: {
        labels: labels,
        datasets: [{
          label: labelText,
          data: dataPoints,
          borderColor: themeColor.border,
          backgroundColor: themeColor.bg,
          fill: true,
          tension: 0.35,
          pointRadius: 2,
          pointHoverRadius: 6,
          borderWidth: 2
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: { duration: 400 },
        plugins: {
          legend: {
            display: true,
            labels: { color: "#94A3B8", font: { family: 'Plus Jakarta Sans', size: 12 } }
          },
          tooltip: {
            backgroundColor: '#0F172A',
            titleColor: '#F8FAFC',
            bodyColor: '#00F5A0',
            borderColor: 'rgba(255, 255, 255, 0.1)',
            borderWidth: 1,
            padding: 10
          }
        },
        scales: {
          x: {
            grid: { color: 'rgba(255, 255, 255, 0.04)' },
            ticks: { color: '#64748B', font: { family: 'JetBrains Mono', size: 11 }, maxTicksLimit: 12 }
          },
          y: {
            grid: { color: 'rgba(255, 255, 255, 0.06)' },
            ticks: { color: '#64748B', font: { family: 'JetBrains Mono', size: 11 } }
          }
        }
      }
    });
  }

  // Update chart tab button visual state
  document.querySelectorAll(".chart-tab-btn").forEach(btn => {
    btn.classList.toggle("active", btn.getAttribute("data-pollutant") === pollutantKey);
  });
}

function setupQuickActions() {
  document.querySelectorAll(".chart-tab-btn").forEach(btn => {
    btn.addEventListener("click", () => {
      const p = btn.getAttribute("data-pollutant");
      renderHourlyChart(p);
    });
  });

  // GPS Geolocation
  const geoBtn = document.getElementById("geoLocateBtn");
  if (geoBtn) {
    geoBtn.addEventListener("click", detectUserLocation);
  }

  // Manual Refresh Button (bypasses cache)
  const refBtn = document.getElementById("refreshBtn");
  if (refBtn) {
    refBtn.addEventListener("click", () => {
      fetchAirQuality(state.currentLocation.latitude, state.currentLocation.longitude, state.currentLocation.name, true);
      showToast("Atmospheric models refreshed from live grid.", "info");
    });
  }

  // Regenerate recommendations
  const regenBtn = document.getElementById("regenerateRecsBtn");
  if (regenBtn) {
    regenBtn.addEventListener("click", () => {
      state.clientCache.recommendations.clear();
      fetchRecommendations();
    });
  }

  // Quick prompt chips
  document.querySelectorAll(".chip-btn").forEach(chip => {
    chip.addEventListener("click", () => {
      const prompt = chip.getAttribute("data-prompt");
      switchTab("ai-assistant");
      submitAIChatMessage(prompt);
    });
  });

  const quickSubmit = document.getElementById("quickAiSubmitBtn");
  const quickInput = document.getElementById("quickAiInput");
  if (quickSubmit && quickInput) {
    const handleQuick = () => {
      const val = quickInput.value.trim();
      if (!val) return;
      quickInput.value = "";
      switchTab("ai-assistant");
      submitAIChatMessage(val);
    };
    quickSubmit.addEventListener("click", handleQuick);
    quickInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter") handleQuick();
    });
  }
}

// ==========================================================================
// Geocoding Search with AbortController & Keyboard Navigation
// ==========================================================================
let searchDebounceTimeout = null;
let searchAbortController = null;
let activeResultIndex = -1;

function setupSearch() {
  const input = document.getElementById("citySearchInput");
  const dropdown = document.getElementById("searchResultsDropdown");
  const clearBtn = document.getElementById("searchClearBtn");

  if (!input || !dropdown) return;

  input.addEventListener("input", (e) => {
    const query = e.target.value.trim();
    if (clearBtn) clearBtn.style.display = query ? "block" : "none";
    activeResultIndex = -1;

    clearTimeout(searchDebounceTimeout);
    if (searchAbortController) searchAbortController.abort();

    if (query.length < 2) {
      dropdown.style.display = "none";
      dropdown.innerHTML = "";
      return;
    }

    searchDebounceTimeout = setTimeout(async () => {
      searchAbortController = new AbortController();
      try {
        const data = await apiFetch(`/api/geocoding/search?q=${encodeURIComponent(query)}`, {
          signal: searchAbortController.signal
        });
        renderSearchResults(data.results || []);
      } catch (err) {
        if (err.name !== "AbortError") {
          console.warn("Geocoding lookup notice:", err.message);
        }
      }
    }, 250);
  });

  // Keyboard navigation inside dropdown
  input.addEventListener("keydown", (e) => {
    const items = dropdown.querySelectorAll(".search-result-item");
    if (!items.length || dropdown.style.display === "none") return;

    if (e.key === "ArrowDown") {
      e.preventDefault();
      activeResultIndex = (activeResultIndex + 1) % items.length;
      updateActiveSearchItem(items);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      activeResultIndex = (activeResultIndex - 1 + items.length) % items.length;
      updateActiveSearchItem(items);
    } else if (e.key === "Enter" && activeResultIndex >= 0) {
      e.preventDefault();
      items[activeResultIndex].click();
    } else if (e.key === "Escape") {
      dropdown.style.display = "none";
    }
  });

  if (clearBtn) {
    clearBtn.addEventListener("click", () => {
      input.value = "";
      clearBtn.style.display = "none";
      dropdown.style.display = "none";
      input.focus();
    });
  }

  // Close dropdown when clicking outside
  document.addEventListener("click", (e) => {
    if (!e.target.closest(".search-container")) {
      dropdown.style.display = "none";
    }
  });
}

function updateActiveSearchItem(items) {
  items.forEach((item, idx) => {
    item.classList.toggle("selected", idx === activeResultIndex);
    if (idx === activeResultIndex) item.scrollIntoView({ block: "nearest" });
  });
}

function renderSearchResults(results) {
  const dropdown = document.getElementById("searchResultsDropdown");
  if (!dropdown) return;

  if (results.length === 0) {
    dropdown.innerHTML = `<div class="search-result-item" role="option"><span class="item-text" style="color:var(--text-muted)">No matching locations found</span></div>`;
    dropdown.style.display = "block";
    return;
  }

  const fragment = document.createDocumentFragment();
  results.forEach(item => {
    const row = document.createElement("div");
    row.className = "search-result-item";
    row.setAttribute("role", "option");
    row.setAttribute("tabindex", "0");
    row.innerHTML = `
      <i class="fa-solid fa-location-dot" aria-hidden="true"></i>
      <span class="item-text">${item.label}</span>
      <span class="item-sub">${item.latitude.toFixed(2)}Â°, ${item.longitude.toFixed(2)}Â°</span>
    `;

    const selectLocation = () => {
      document.getElementById("citySearchInput").value = item.label;
      dropdown.style.display = "none";
      fetchAirQuality(item.latitude, item.longitude, item.label);
      showToast(`Selected location: ${item.name}`, "success");
    };

    row.addEventListener("click", selectLocation);
    row.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        selectLocation();
      }
    });

    fragment.appendChild(row);
  });

  dropdown.innerHTML = "";
  dropdown.appendChild(fragment);
  dropdown.style.display = "block";
}

function detectUserLocation() {
  if (!navigator.geolocation) {
    showToast("Geolocation is not supported by your browser.", "error");
    return;
  }
  showToast("Detecting coordinates via GPS...", "info");
  navigator.geolocation.getCurrentPosition(
    (pos) => {
      const lat = pos.coords.latitude;
      const lon = pos.coords.longitude;
      const label = `Current GPS Position (${lat.toFixed(2)}Â°, ${lon.toFixed(2)}Â°)`;
      fetchAirQuality(lat, lon, label);
      showToast("Location updated to GPS position!", "success");
    },
    (err) => {
      console.warn("Geolocation denied or error:", err.message);
      showToast("Unable to retrieve GPS coordinates. Defaulting to Chennai.", "error");
    },
    { timeout: 8000 }
  );
}

// ==========================================================================
// Structured Recommendations
// ==========================================================================
async function fetchRecommendations() {
  const grid = document.getElementById("recommendationsGrid");
  if (!grid) return;

  const aqi = state.airQuality ? state.airQuality.indices.us_aqi : 65;
  const cacheKey = `${aqi}:${state.activeProfile}`;

  if (state.clientCache.recommendations.has(cacheKey)) {
    renderRecommendations(state.clientCache.recommendations.get(cacheKey));
    return;
  }

  grid.innerHTML = `<div class="loading-placeholder"><i class="fa-solid fa-spinner fa-spin" aria-hidden="true"></i> Generating recommendations with AI...</div>`;

  try {
    const data = await apiFetch("/api/ai/recommendations", {
      method: "POST",
      body: JSON.stringify({
        airQualityData: state.airQuality,
        userContext: {
          profile: state.activeProfile,
          commute: "Public transit"
        }
      })
    });

    const recs = data.recommendations || [];
    state.clientCache.recommendations.set(cacheKey, recs);
    renderRecommendations(recs);
  } catch (err) {
    console.error("Recommendations error:", err);
    grid.innerHTML = `<div class="loading-placeholder">Failed to generate AI recommendations. Please retry.</div>`;
  }
}

function renderRecommendations(recs) {
  const grid = document.getElementById("recommendationsGrid");
  if (!grid) return;

  if (recs.length === 0) {
    grid.innerHTML = `<div class="loading-placeholder">No active action items required.</div>`;
    return;
  }

  const fragment = document.createDocumentFragment();
  recs.forEach(rec => {
    const pClass = (rec.priority || "Medium").toLowerCase();
    const card = document.createElement("div");
    card.className = "rec-card";
    card.innerHTML = `
      <div class="rec-header">
        <span class="rec-cat-tag">${rec.category || 'General Advice'}</span>
        <span class="rec-priority-badge ${pClass}">${rec.priority || 'Medium'} Priority</span>
      </div>
      <h4 class="rec-action-title">${rec.action}</h4>
      <p class="rec-reason">${rec.reason}</p>
      <div class="rec-benefit">
        <i class="fa-solid fa-heart-pulse text-cyan" aria-hidden="true"></i> <strong>Benefit:</strong> ${rec.benefit}
      </div>
    `;
    fragment.appendChild(card);
  });

  grid.innerHTML = "";
  grid.appendChild(fragment);
}

// ==========================================================================
// Module 2: Leaflet Interactive Map
// ==========================================================================
function initOrUpdateMap() {
  const container = document.getElementById("pollutionMap");
  if (!container) return;

  if (!state.map) {
    state.map = L.map('pollutionMap', {
      zoomControl: true,
      minZoom: 2,
      maxZoom: 18
    }).setView([state.currentLocation.latitude, state.currentLocation.longitude], 10);

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      maxZoom: 19
    }).addTo(state.map);

    state.map.on('click', (e) => {
      inspectMapCoordinates(e.latlng.lat, e.latlng.lng);
    });

    renderCityPresets();
  }

  state.map.setView([state.currentLocation.latitude, state.currentLocation.longitude], 10);
  updateMapMarker(
    state.currentLocation.latitude,
    state.currentLocation.longitude,
    state.airQuality ? state.airQuality.indices.us_aqi : 75
  );
  state.map.invalidateSize();
}

function updateMapMarker(lat, lon, aqi) {
  if (!state.map) return;

  const color = aqi !== null && aqi !== undefined ? getAqiColorHex(aqi) : "#00F5A0";
  const customIcon = L.divIcon({
    className: 'custom-map-pin',
    html: `<div style="
      width: 28px;
      height: 28px;
      border-radius: 50%;
      background: ${color};
      border: 3px solid #070B14;
      box-shadow: 0 0 15px ${color};
      display: flex;
      align-items: center;
      justify-content: center;
      font-weight: 800;
      font-size: 10px;
      color: #070B14;
    ">${aqi ? Math.round(aqi) : '--'}</div>`,
    iconSize: [28, 28],
    iconAnchor: [14, 14]
  });

  if (state.mapMarker) {
    state.mapMarker.setLatLng([lat, lon]);
    state.mapMarker.setIcon(customIcon);
  } else {
    state.mapMarker = L.marker([lat, lon], { icon: customIcon }).addTo(state.map);
  }

  state.mapMarker.bindPopup(`
    <div style="font-family:sans-serif; min-width:140px; padding:4px;">
      <strong style="color:#070B14;">${state.currentLocation.name}</strong><br>
      <span style="color:#333; font-size:12px;">US AQI: <strong>${aqi !== null ? Math.round(aqi) : 'N/A'}</strong></span>
    </div>
  `).openPopup();
}

async function inspectMapCoordinates(lat, lon) {
  const labelEl = document.getElementById("inspectCoordsLabel");
  const aqiEl = document.getElementById("inspectAqiVal");
  if (labelEl) labelEl.textContent = `${lat.toFixed(4)}Â° N, ${lon.toFixed(4)}Â° E`;
  if (aqiEl) aqiEl.textContent = "Querying...";

  try {
    const data = await apiFetch(`/api/air-quality?latitude=${lat.toFixed(4)}&longitude=${lon.toFixed(4)}`);
    const aqi = data.indices.us_aqi;
    if (aqiEl) {
      aqiEl.textContent = aqi !== null ? `${Math.round(aqi)} (${data.indices.us_aqi_category})` : "Unavailable";
      aqiEl.style.color = data.indices.us_aqi_color || "#00F5A0";
    }

    const loadBtn = document.getElementById("loadInspectedLocationBtn");
    if (loadBtn) {
      loadBtn.onclick = () => {
        const spotName = `Inspected Coordinate (${lat.toFixed(2)}Â°, ${lon.toFixed(2)}Â°)`;
        fetchAirQuality(lat, lon, spotName);
        switchTab("dashboard");
        showToast("Switched active location.", "success");
      };
    }
  } catch (err) {
    if (aqiEl) aqiEl.textContent = "Error";
  }
}

function renderCityPresets() {
  const container = document.getElementById("cityPresetList");
  if (!container) return;

  const fragment = document.createDocumentFragment();
  state.cityPresets.forEach(city => {
    const btn = document.createElement("button");
    btn.className = `city-preset-btn ${city.name.includes(state.currentLocation.name.split(",")[0]) ? 'active' : ''}`;
    btn.setAttribute("type", "button");
    btn.innerHTML = `
      <span>${city.name}</span>
      <span class="preset-aqi"><i class="fa-solid fa-arrow-right" aria-hidden="true"></i></span>
    `;
    btn.addEventListener("click", () => {
      fetchAirQuality(city.lat, city.lon, city.name);
      document.querySelectorAll(".city-preset-btn").forEach(b => b.classList.remove("active"));
      btn.classList.add("active");
      showToast(`Loaded ${city.name}`, "info");
    });
    fragment.appendChild(btn);
  });

  container.innerHTML = "";
  container.appendChild(fragment);
}

// ==========================================================================
// Module 3: Gemini AI Assistant Chat
// ==========================================================================
function setupAIChat() {
  const form = document.getElementById("chatForm");
  const input = document.getElementById("chatInput");
  const clearBtn = document.getElementById("clearChatBtn");

  if (form && input) {
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const message = input.value.trim();
      if (!message) return;
      input.value = "";
      submitAIChatMessage(message);
    });
  }

  if (clearBtn) {
    clearBtn.addEventListener("click", () => {
      const container = document.getElementById("chatMessages");
      if (container) {
        container.innerHTML = `
          <div class="chat-message assistant">
            <div class="msg-avatar"><i class="fa-solid fa-wind" aria-hidden="true"></i></div>
            <div class="msg-bubble">
              <p>Conversation history reset. Ask me anything about environmental health, mask choices, or winter smog precautions.</p>
            </div>
          </div>
        `;
      }
    });
  }

  document.querySelectorAll(".prompt-pill").forEach(pill => {
    pill.addEventListener("click", () => {
      const p = pill.getAttribute("data-prompt");
      submitAIChatMessage(p);
    });
  });
}

async function submitAIChatMessage(userMessage) {
  const container = document.getElementById("chatMessages");
  if (!container) return;

  appendChatMessage("user", userMessage);

  const loadingId = "loadingMsg_" + Date.now();
  const loadingBubble = document.createElement("div");
  loadingBubble.className = "chat-message assistant";
  loadingBubble.id = loadingId;
  loadingBubble.innerHTML = `
    <div class="msg-avatar"><i class="fa-solid fa-wand-magic-sparkles fa-spin" aria-hidden="true"></i></div>
    <div class="msg-bubble">
      <p style="color:var(--text-muted);"><i class="fa-solid fa-spinner fa-spin" aria-hidden="true"></i> Reasoning with live air quality data...</p>
    </div>
  `;
  container.appendChild(loadingBubble);
  container.scrollTop = container.scrollHeight;

  try {
    const data = await apiFetch("/api/ai/chat", {
      method: "POST",
      body: JSON.stringify({
        message: userMessage,
        airQualityData: state.airQuality,
        userContext: {
          profile: state.activeProfile,
          commute: "Public Transit / Metro"
        }
      })
    });

    const placeholder = document.getElementById(loadingId);
    if (placeholder) placeholder.remove();

    appendChatMessage("assistant", data.reply || "No response received.", data.notice);
  } catch (err) {
    console.error("Chat error:", err);
    const placeholder = document.getElementById(loadingId);
    if (placeholder) placeholder.remove();
    appendChatMessage("assistant", `âš ï¸ ${err.message || "Connection error while consulting Gemini environmental advisor."}`);
  }
}

function appendChatMessage(sender, content, notice = null) {
  const container = document.getElementById("chatMessages");
  if (!container) return;

  const msgDiv = document.createElement("div");
  msgDiv.className = `chat-message ${sender}`;

  const avatarIcon = sender === "user" ? "fa-user" : "fa-wind";
  const formattedHtml = parseMarkdownToHtml(content);

  msgDiv.innerHTML = `
    <div class="msg-avatar"><i class="fa-solid ${avatarIcon}" aria-hidden="true"></i></div>
    <div class="msg-bubble">
      ${formattedHtml}
      ${notice ? `<div class="medical-disclaimer-note"><em>${notice}</em></div>` : ''}
    </div>
  `;

  container.appendChild(msgDiv);
  container.scrollTop = container.scrollHeight;
}

// Clean markdown parser with proper continuous list grouping
function parseMarkdownToHtml(text) {
  if (!text) return "";

  // Escape HTML entities to prevent XSS injection
  let safe = text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");

  // Headings
  safe = safe.replace(/^### (.*$)/gim, '<h4>$1</h4>');
  safe = safe.replace(/^## (.*$)/gim, '<h3>$1</h3>');
  safe = safe.replace(/^# (.*$)/gim, '<h2>$1</h2>');

  // Bold & Italic
  safe = safe.replace(/\*\*(.*?)\*\*/gim, '<strong>$1</strong>');
  safe = safe.replace(/\*(.*?)\*/gim, '<em>$1</em>');

  // Bullet points: convert lines starting with - to <li>
  safe = safe.replace(/^\s*-\s+(.*$)/gim, '<li class="md-bullet">$1</li>');

  // Wrap consecutive <li> tags in a single <ul>
  safe = safe.replace(/(<li class="md-bullet">[\s\S]*?<\/li>)(?!\s*<li class="md-bullet">)/gim, '<ul>$1</ul>');
  safe = safe.replace(/<\/li>\s*<li class="md-bullet">/gim, '</li><li class="md-bullet">');

  // Numbered list items
  safe = safe.replace(/^\s*\d+\.\s+(.*$)/gim, '<li class="md-num">$1</li>');
  safe = safe.replace(/(<li class="md-num">[\s\S]*?<\/li>)(?!\s*<li class="md-num">)/gim, '<ol>$1</ol>');
  safe = safe.replace(/<\/li>\s*<li class="md-num">/gim, '</li><li class="md-num">');

  // Paragraph breaks
  safe = safe.replace(/\n\n/gim, '<br><br>');

  return safe;
}

// ==========================================================================
// Module 4: Family Protection
// ==========================================================================
function setupFamilyModule() {
  const addBtn = document.getElementById("addFamilyMemberBtn");
  const modal = document.getElementById("familyModal");
  const closeBtn = document.getElementById("closeFamilyModalBtn");
  const cancelBtn = document.getElementById("cancelFamilyModalBtn");
  const form = document.getElementById("addFamilyForm");

  if (addBtn && modal) {
    addBtn.addEventListener("click", () => modal.style.display = "flex");
  }
  if (closeBtn) closeBtn.addEventListener("click", () => modal.style.display = "none");
  if (cancelBtn) cancelBtn.addEventListener("click", () => modal.style.display = "none");

  if (form) {
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const name = document.getElementById("memberNameInput").value.trim();
      const type = document.getElementById("memberTypeSelect").value;
      const notes = document.getElementById("memberNotesInput").value.trim();

      if (!name) return;

      const newMember = {
        id: "f" + Date.now(),
        name: name,
        type: type,
        notes: notes || "No specific conditions logged"
      };

      state.familyMembers.push(newMember);
      localStorage.setItem("breathesafe_family", JSON.stringify(state.familyMembers));
      renderFamilyRoster();
      modal.style.display = "none";
      form.reset();
      showToast(`Added ${name} to household protection roster.`, "success");
    });
  }

  renderFamilyRoster();
}

function renderFamilyRoster() {
  const container = document.getElementById("familyRosterGrid");
  if (!container) return;

  const aqi = state.airQuality ? state.airQuality.indices.us_aqi : 75;
  const fragment = document.createDocumentFragment();

  state.familyMembers.forEach(member => {
    const risk = evaluateMemberRisk(member.type, aqi);
    let avatarClass = "adult";
    let avatarIcon = "fa-user";

    if (member.type.includes("Child")) {
      avatarClass = "child";
      avatarIcon = "fa-child";
    } else if (member.type.includes("Older")) {
      avatarClass = "senior";
      avatarIcon = "fa-person-cane";
    } else if (member.type.includes("Asthma")) {
      avatarClass = "asthma";
      avatarIcon = "fa-lungs";
    } else if (member.type.includes("Pregnancy")) {
      avatarClass = "child";
      avatarIcon = "fa-person-breastfeeding";
    }

    const card = document.createElement("div");
    card.className = "family-card";
    card.innerHTML = `
      <div class="family-card-top">
        <div style="display:flex; align-items:center; gap:0.75rem;">
          <div class="family-avatar ${avatarClass}">
            <i class="fa-solid ${avatarIcon}" aria-hidden="true"></i>
          </div>
          <div class="family-meta">
            <h4>${member.name}</h4>
            <span>${member.type}</span>
          </div>
        </div>
        <span class="family-risk-badge" style="background:${hexToRgba(risk.color, 0.15)}; color:${risk.color}; border:1px solid ${hexToRgba(risk.color, 0.4)};">
          ${risk.level}
        </span>
      </div>
      <p style="font-size:0.78rem; color:var(--text-muted); margin-bottom:0.4rem;">
        <strong>Notes:</strong> ${member.notes}
      </p>
      <div class="family-guidance-box">
        <strong>Precautionary Protocol:</strong><br>
        ${risk.guidance}
      </div>
    `;
    fragment.appendChild(card);
  });

  container.innerHTML = "";
  container.appendChild(fragment);
}

function evaluateMemberRisk(type, aqi) {
  if (aqi === null || aqi === undefined) aqi = 60;

  if (type.includes("Child")) {
    if (aqi <= 50) return { level: "Low Risk", color: "var(--neon-green)", guidance: "Normal outdoor playtime; no physical restrictions." };
    if (aqi <= 100) return { level: "Moderate Risk", color: "var(--neon-amber)", guidance: "Allow playground activity; ensure hydration; observe for coughing." };
    if (aqi <= 150) return { level: "High Risk", color: "var(--neon-orange)", guidance: "Move school sports indoors. Avoid playing near heavy traffic arterial roads." };
    return { level: "Severe Risk", color: "var(--neon-red)", guidance: "Strictly keep indoors. Fit certified pediatric respirator (KF94) if transit is necessary." };
  } else if (type.includes("Older")) {
    if (aqi <= 50) return { level: "Low Risk", color: "var(--neon-green)", guidance: "Great time for outdoor walking and garden recreation." };
    if (aqi <= 100) return { level: "Moderate Caution", color: "var(--neon-amber)", guidance: "Pace outdoor walks; avoid early morning smog pockets." };
    if (aqi <= 150) return { level: "High Alert", color: "var(--neon-orange)", guidance: "Avoid strenuous exertion. Systemic inflammation risks cardiovascular stress." };
    return { level: "Severe Hazard", color: "var(--neon-red)", guidance: "Stay indoors with HEPA filtration. Keep medications and pulse oximeter accessible." };
  } else if (type.includes("Asthma")) {
    if (aqi <= 50) return { level: "Low Risk", color: "var(--neon-green)", guidance: "Normal activity. Standard baseline inhaler schedule." };
    if (aqi <= 75) return { level: "Moderate Alert", color: "var(--neon-amber)", guidance: "Carry quick-relief rescue bronchodilator; avoid cold smog inhalation." };
    if (aqi <= 120) return { level: "High Risk", color: "var(--neon-orange)", guidance: "Wear N95 outdoors. Pre-treat with prescribed maintenance therapies as directed by physician." };
    return { level: "Critical Warning", color: "var(--neon-red)", guidance: "Remain in sealed HEPA room. Contact physician if peak flow decreases or wheezing occurs." };
  }

  // General Adult
  if (aqi <= 50) return { level: "Low Risk", color: "var(--neon-green)", guidance: "Optimal conditions for all outdoor athletics and commutes." };
  if (aqi <= 100) return { level: "Acceptable", color: "var(--neon-amber)", guidance: "Normal activity; sensitive individuals may limit heavy cardio." };
  if (aqi <= 150) return { level: "Moderate Alert", color: "var(--neon-orange)", guidance: "Shift prolonged workouts indoors. Close vehicle AC vents." };
  return { level: "High Hazard", color: "var(--neon-red)", guidance: "Avoid outdoor cardio. Wear sealed N95 near traffic." };
}

function updateProfileGuidance() {
  const aqi = state.airQuality ? state.airQuality.indices.us_aqi : 75;
  const risk = evaluateMemberRisk(state.activeProfile, aqi);

  const riskEl = document.getElementById("activeProfileRisk");
  const labelEl = document.getElementById("activeProfileLabel");
  if (riskEl) {
    riskEl.textContent = risk.level.replace(" Risk", "").replace(" Alert", "");
    riskEl.style.color = risk.color;
  }
  if (labelEl) {
    labelEl.textContent = state.activeProfile.split(" ")[0];
  }
}

// ==========================================================================
// Module 5: Indoor Air Advisor
// ==========================================================================
function updateVentilationAdvisor() {
  const outdoorAqi = state.airQuality ? state.airQuality.indices.us_aqi : 65;
  
  const aqiEl = document.getElementById("ventOutdoorAqi");
  const decEl = document.getElementById("ventRecommendation");
  const titleEl = document.getElementById("ventStatusTitle");
  const descEl = document.getElementById("ventStatusDesc");
  const iconBox = document.getElementById("ventStatusIcon");
  const winEl = document.getElementById("ventBestWindow");

  if (aqiEl) aqiEl.textContent = outdoorAqi !== null ? Math.round(outdoorAqi) : "--";

  if (outdoorAqi <= 50) {
    if (decEl) { decEl.textContent = "Open Windows Safely"; decEl.style.color = "var(--neon-green)"; }
    if (titleEl) titleEl.textContent = "Optimal Natural Ventilation Conditions";
    if (descEl) descEl.textContent = "Ambient outdoor air is clean. Opening opposite windows for 20-30 minutes will clear accumulated carbon dioxide, indoor moisture, and VOCs without particulate ingress.";
    if (iconBox) { iconBox.innerHTML = '<i class="fa-solid fa-wind text-green" aria-hidden="true"></i>'; iconBox.style.borderColor = "var(--neon-green)"; }
    if (winEl) winEl.textContent = "All Day Favorable";
  } else if (outdoorAqi <= 100) {
    if (decEl) { decEl.textContent = "Selective Ventilation"; decEl.style.color = "var(--neon-amber)"; }
    if (titleEl) titleEl.textContent = "Brief Controlled Air Exchange";
    if (descEl) descEl.textContent = "Moderate ambient pollution. Ventilate for 10-15 minutes during early afternoon when atmospheric mixing is highest. Avoid opening windows facing busy streets.";
    if (iconBox) { iconBox.innerHTML = '<i class="fa-solid fa-arrows-split-up-and-left text-warning" aria-hidden="true"></i>'; iconBox.style.borderColor = "var(--neon-amber)"; }
    if (winEl) winEl.textContent = "01:00 PM - 03:00 PM";
  } else {
    if (decEl) { decEl.textContent = "Keep Tightly Sealed"; decEl.style.color = "var(--neon-red)"; }
    if (titleEl) titleEl.textContent = "Windows Closed â€” Run Mechanical Filtration";
    if (descEl) descEl.textContent = "Outdoor pollution exceeds health thresholds. Infiltrating PM2.5 will degrade indoor air. Keep perimeter sealed, run True HEPA purifiers, and use kitchen exhaust on high during cooking.";
    if (iconBox) { iconBox.innerHTML = '<i class="fa-solid fa-shield-halved text-danger" aria-hidden="true"></i>'; iconBox.style.borderColor = "var(--neon-red)"; }
    if (winEl) winEl.textContent = "Avoid Natural Ingress";
  }
}

// ==========================================================================
// Module 6: Smart Daily Planner
// ==========================================================================
function renderDailyPlanner() {
  const container = document.getElementById("plannerTimeline");
  if (!container) return;

  const aqi = state.airQuality ? state.airQuality.indices.us_aqi : 80;
  const lifestyle = document.getElementById("plannerLifestyleSelect")?.value || "commuter";

  const slots = [
    {
      time: "06:00 - 09:00",
      label: "Morning Commute & Wakeup",
      aqiOffset: +15,
      title: "Morning Smog Peak Caution",
      desc: aqi > 100 
        ? "Morning thermal inversion traps vehicle exhaust near ground level. Take metro instead of motorcycling or walking along highway corridors. Wear a fitted N95 respirator."
        : "Favorable morning airshed. Natural ventilation permissible before road traffic accelerates."
    },
    {
      time: "09:00 - 13:00",
      label: "Work & Indoor Session",
      aqiOffset: -5,
      title: "Workspace Air Management",
      desc: "Maintain indoor airflow. If in an office, verify HVAC filters are rated MERV 13+. In home offices, keep purifier on low acoustic mode to control CO2 and fine particulates."
    },
    {
      time: "13:00 - 17:00",
      label: "Exercise & Afternoon Movement",
      aqiOffset: -10,
      title: aqi > 100 ? "âš ï¸ Indoor Exercise Only" : "âœ… Outdoor Cardio Permissible",
      desc: aqi > 100
        ? "CRITICAL RULE: Outdoor intense aerobic workout is NOT recommended today. Hyperventilation bypasses nasal defense and drives microscopic soot into capillaries. Choose indoor gym or home yoga."
        : "Afternoon atmospheric mixing disperses surface particulate concentrations. Ideal time window for running or outdoor sports."
    },
    {
      time: "17:00 - 20:00",
      label: "Evening Rush Hour",
      aqiOffset: +20,
      title: "Evening Smog Accumulation",
      desc: "Peak commuting hours. Switch vehicle cabin ventilation to full recirculation to block diesel fumes. Keep home windows latched as nocturnal inversion sets in."
    },
    {
      time: "20:00 - 06:00",
      label: "Overnight Sanctuary",
      aqiOffset: +5,
      title: "Sleeping Air Quality Protocol",
      desc: "Run bedroom HEPA purifier continuously on whisper mode. Avoid indoor combustion such as mosquito coils, unvented heating, or incense sticks."
    }
  ];

  const fragment = document.createDocumentFragment();
  slots.forEach(slot => {
    const slotAqi = Math.max(20, Math.round(aqi + slot.aqiOffset));
    const card = document.createElement("div");
    card.className = "timeline-slot";
    card.innerHTML = `
      <div class="slot-time">
        <span class="time-range">${slot.time}</span>
        <span class="slot-aqi">Forecast AQI ~${slotAqi}</span>
      </div>
      <div class="slot-body">
        <h4>${slot.title}</h4>
        <p>${slot.desc}</p>
        <div class="slot-precautions">
          <span class="precaution-tag"><i class="fa-solid fa-clock" aria-hidden="true"></i> ${slot.label}</span>
          <span class="precaution-tag"><i class="fa-solid fa-user-check" aria-hidden="true"></i> ${lifestyle.toUpperCase()}</span>
        </div>
      </div>
    `;
    fragment.appendChild(card);
  });

  container.innerHTML = "";
  container.appendChild(fragment);

  const selectEl = document.getElementById("plannerLifestyleSelect");
  if (selectEl && !selectEl.hasAttribute("data-bound")) {
    selectEl.setAttribute("data-bound", "true");
    selectEl.addEventListener("change", renderDailyPlanner);
  }
}

// ==========================================================================
// Module 7: Eco Impact Simulator
// ==========================================================================
function setupSimulator() {
  const slider = document.getElementById("simDistanceSlider");
  const display = document.getElementById("simDistanceDisplay");

  if (slider && display) {
    slider.addEventListener("input", (e) => {
      state.simulator.distanceKm = parseFloat(e.target.value);
      display.textContent = `${state.simulator.distanceKm} km`;
      updateSimulator();
    });
  }

  const modeButtons = document.querySelectorAll(".mode-btn");
  modeButtons.forEach(btn => {
    btn.addEventListener("click", () => {
      modeButtons.forEach(b => b.classList.remove("active"));
      btn.classList.add("active");
      state.simulator.transportMode = btn.getAttribute("data-mode");
      updateSimulator();
    });
  });

  updateSimulator();
}

function updateSimulator() {
  const dist = state.simulator.distanceKm;
  const mode = state.simulator.transportMode;

  const baselineFactor = EMISSION_FACTORS.car_solo_petrol; // 170 g/km
  const chosenFactor = EMISSION_FACTORS[mode] !== undefined ? EMISSION_FACTORS[mode] : 28.0;

  const baselineGrams = baselineFactor * dist;
  const chosenGrams = chosenFactor * dist;
  const avoidedGrams = Math.max(0, baselineGrams - chosenGrams);
  const avoidedKg = (avoidedGrams / 1000).toFixed(2);

  const treeDays = (avoidedGrams / 59.6).toFixed(1);
  const litersSaved = ((dist / 100) * 7.5).toFixed(2);
  const dollarsSaved = (litersSaved * 1.50).toFixed(2);
  const noxPreventedGrams = (dist * 0.3).toFixed(1);

  document.getElementById("simCo2Avoided").textContent = `${avoidedKg} kg`;
  document.getElementById("simTreeDays").textContent = treeDays;
  document.getElementById("simFuelSaved").textContent = `$${dollarsSaved}`;
  document.getElementById("simLitersSaved").textContent = `~${litersSaved} L petrol saved`;
  document.getElementById("simNoxReduction").textContent = `~${noxPreventedGrams} g`;

  renderSimulatorComparisonChart(dist);
}

function renderSimulatorComparisonChart(dist) {
  const ctx = document.getElementById("simComparisonChart");
  if (!ctx) return;

  const labels = ["Solo Petrol Car", "Electric Car (EV)", "Carpool (2)", "Urban Bus", "Metro / Rail", "Bicycle / Walk"];
  const emissions = [
    Math.round(EMISSION_FACTORS.car_solo_petrol * dist),
    Math.round(EMISSION_FACTORS.car_ev * dist),
    Math.round(EMISSION_FACTORS.carpool_2 * dist),
    Math.round(EMISSION_FACTORS.bus * dist),
    Math.round(EMISSION_FACTORS.metro_train * dist),
    0
  ];

  if (state.simChart) {
    state.simChart.data.labels = labels;
    state.simChart.data.datasets[0].label = `Grams COâ‚‚ Generated (${dist} km trip)`;
    state.simChart.data.datasets[0].data = emissions;
    state.simChart.update();
  } else {
    state.simChart = new Chart(ctx, {
      type: 'bar',
      data: {
        labels: labels,
        datasets: [{
          label: `Grams COâ‚‚ Generated (${dist} km trip)`,
          data: emissions,
          backgroundColor: [
            'rgba(239, 71, 111, 0.75)',
            'rgba(0, 210, 255, 0.75)',
            'rgba(255, 209, 102, 0.75)',
            'rgba(157, 78, 221, 0.75)',
            'rgba(0, 245, 160, 0.85)',
            'rgba(0, 245, 160, 0.3)'
          ],
          borderRadius: 6
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: { duration: 300 },
        plugins: {
          legend: { display: false }
        },
        scales: {
          x: {
            ticks: { color: '#94A3B8', font: { size: 11 } },
            grid: { display: false }
          },
          y: {
            ticks: { color: '#64748B' },
            grid: { color: 'rgba(255, 255, 255, 0.05)' }
          }
        }
      }
    });
  }
}

// ==========================================================================
// Module 8: Eco Impact Tracker
// ==========================================================================
function setupTracker() {
  const form = document.getElementById("logActionForm");
  if (form) {
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const select = document.getElementById("actionSelect");
      const opt = select.options[select.selectedIndex];
      const pts = parseInt(opt.getAttribute("data-pts") || "30", 10);
      const co2 = parseFloat(opt.getAttribute("data-co2") || "1.0");
      const notes = document.getElementById("actionNotes").value.trim();

      const newAction = {
        id: Date.now(),
        title: notes || opt.text.split(" [")[0],
        date: "Just now",
        points: pts,
        co2Kg: co2
      };

      state.tracker.totalPoints += pts;
      state.tracker.totalCo2Kg = parseFloat((state.tracker.totalCo2Kg + co2).toFixed(2));
      state.tracker.actionsCount += 1;
      state.tracker.history.unshift(newAction);

      localStorage.setItem("breathesafe_points", state.tracker.totalPoints.toString());
      localStorage.setItem("breathesafe_co2", state.tracker.totalCo2Kg.toString());
      localStorage.setItem("breathesafe_actions_count", state.tracker.actionsCount.toString());
      localStorage.setItem("breathesafe_history", JSON.stringify(state.tracker.history));

      updateTrackerUI();
      renderWeeklyChart();
      form.reset();
      showToast(`Logged action! +${pts} Eco Points earned & ${co2} kg COâ‚‚ saved.`, "success");
    });
  }

  updateTrackerUI();
}

function updateTrackerUI() {
  const totalCo2El = document.getElementById("trackerTotalCo2");
  if (totalCo2El) totalCo2El.textContent = `${state.tracker.totalCo2Kg.toFixed(1)} kg`;

  const ptsEl = document.getElementById("trackerTotalPoints");
  if (ptsEl) ptsEl.textContent = `${state.tracker.totalPoints} pts`;

  const actEl = document.getElementById("trackerTotalActions");
  if (actEl) actEl.textContent = state.tracker.actionsCount;

  const sideBadge = document.getElementById("sidebarPointsBadge");
  if (sideBadge) sideBadge.textContent = `${state.tracker.totalPoints} pts`;

  const list = document.getElementById("actionHistoryList");
  if (!list) return;

  const fragment = document.createDocumentFragment();
  state.tracker.history.slice(0, 10).forEach(item => {
    const row = document.createElement("div");
    row.className = "history-item";
    row.innerHTML = `
      <div>
        <div class="item-title">${item.title}</div>
        <div class="item-date">${item.date}</div>
      </div>
      <div class="item-gains">
        <span class="text-cyan">+${item.points} pts</span>
        <span class="text-green">${item.co2Kg} kg COâ‚‚</span>
      </div>
    `;
    fragment.appendChild(row);
  });

  list.innerHTML = "";
  list.appendChild(fragment);
}

function renderWeeklyChart() {
  const ctx = document.getElementById("weeklyProgressChart");
  if (!ctx) return;

  const days = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  const co2Data = [3.2, 4.5, 2.8, 5.1, 4.2, 6.4, parseFloat((state.tracker.totalCo2Kg % 10).toFixed(1)) || 3.8];

  if (state.weeklyChart) {
    state.weeklyChart.data.labels = days;
    state.weeklyChart.data.datasets[0].data = co2Data;
    state.weeklyChart.update();
  } else {
    state.weeklyChart = new Chart(ctx, {
      type: 'line',
      data: {
        labels: days,
        datasets: [{
          label: "Estimated COâ‚‚ Avoided (kg)",
          data: co2Data,
          borderColor: "#00F5A0",
          backgroundColor: "rgba(0, 245, 160, 0.15)",
          fill: true,
          tension: 0.4,
          borderWidth: 2
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: {
          x: { ticks: { color: '#94A3B8' }, grid: { display: false } },
          y: { ticks: { color: '#64748B' }, grid: { color: 'rgba(255, 255, 255, 0.05)' } }
        }
      }
    });
  }
}

// ==========================================================================
// Module 9: Community Challenges & Leaderboard
// ==========================================================================
async function fetchCommunityData() {
  try {
    const [cData, lData] = await Promise.all([
      apiFetch("/api/community/challenges"),
      apiFetch("/api/community/leaderboard")
    ]);
    renderCommunityChallenges(cData.challenges || []);
    renderLeaderboard(lData.leaderboard || []);
  } catch (err) {
    console.error("Community data fetch error:", err);
  }
}

function renderCommunityChallenges(challenges) {
  const grid = document.getElementById("communityChallengesGrid");
  if (!grid) return;

  const fragment = document.createDocumentFragment();
  challenges.forEach(c => {
    const card = document.createElement("div");
    card.className = "challenge-card";
    card.innerHTML = `
      <div class="challenge-top">
        <div class="challenge-icon"><i class="fa-solid ${c.icon}" aria-hidden="true"></i></div>
        <div>
          <span class="challenge-category">${c.category}</span>
          <h4 class="challenge-title">${c.title}</h4>
        </div>
      </div>
      <p class="challenge-desc">${c.description}</p>
      <div class="challenge-footer">
        <span class="challenge-points">+${c.points} PTS</span>
        <button class="btn-primary" type="button" style="padding:0.4rem 0.85rem; font-size:0.78rem;" onclick="joinChallenge('${c.title}', ${c.points})">
          Participate
        </button>
      </div>
    `;
    fragment.appendChild(card);
  });

  grid.innerHTML = "";
  grid.appendChild(fragment);
}

window.joinChallenge = function(title, points) {
  state.tracker.totalPoints += points;
  localStorage.setItem("breathesafe_points", state.tracker.totalPoints.toString());
  updateTrackerUI();
  showToast(`Joined "${title}"! +${points} Community pts added.`, "success");
};

function renderLeaderboard(leaderboard) {
  const tbody = document.getElementById("leaderboardTbody");
  if (!tbody) return;

  const fragment = document.createDocumentFragment();
  leaderboard.forEach(user => {
    const tr = document.createElement("tr");
    if (user.isCurrentUser) tr.className = "current-user-row";

    tr.innerHTML = `
      <td style="font-weight:800; font-family:var(--font-mono); color:${user.rank <= 3 ? 'var(--neon-green)' : 'var(--text-muted)'};">
        #${user.rank}
      </td>
      <td>
        <div class="contributor-cell">
          <div class="contributor-avatar">${user.avatar}</div>
          <strong>${user.name}</strong>
        </div>
      </td>
      <td>${user.location}</td>
      <td><span class="badge-tag">${user.badge}</span></td>
      <td style="font-family:var(--font-mono); color:var(--neon-cyan);">${user.co2SavedKg} kg</td>
      <td style="font-family:var(--font-mono); font-weight:800; color:var(--neon-purple);">${user.points}</td>
    `;
    fragment.appendChild(tr);
  });

  tbody.innerHTML = "";
  tbody.appendChild(fragment);
}

// ==========================================================================
// Module 10: Settings & Local Storage
// ==========================================================================
function setupSettings() {
  const saveKeyBtn = document.getElementById("saveGeminiKeyBtn");
  const keyInput = document.getElementById("customGeminiKeyInput");

  if (saveKeyBtn && keyInput) {
    saveKeyBtn.addEventListener("click", () => {
      const key = keyInput.value.trim();
      state.customGeminiKey = key;
      localStorage.setItem("breathesafe_gemini_key", key);

      const notice = document.getElementById("geminiKeyStatusNotice");
      if (key) {
        if (notice) notice.innerHTML = `<i class="fa-solid fa-circle-check text-green"></i> Key saved successfully for this session.`;
        showToast("Gemini API key configured.", "success");
      } else {
        if (notice) notice.innerHTML = `<i class="fa-solid fa-shield-halved"></i> Key cleared. Backend or rule-engine active.`;
        showToast("Custom Gemini key removed.", "info");
      }
    });
  }

  const savePrefBtn = document.getElementById("savePreferencesBtn");
  if (savePrefBtn) {
    savePrefBtn.addEventListener("click", () => {
      const defProf = document.getElementById("defaultProfileSelect").value;
      const units = document.getElementById("unitsSelect").value;
      const refFreq = parseInt(document.getElementById("autoRefreshSelect").value, 10);

      state.activeProfile = defProf;
      const topProf = document.getElementById("topbarProfileSelect");
      if (topProf) topProf.value = defProf;
      state.units = units;
      state.autoRefreshIntervalSecs = refFreq;

      localStorage.setItem("breathesafe_units", units);
      localStorage.setItem("breathesafe_refresh_interval", refFreq.toString());

      setupAutoRefresh();
      updateProfileGuidance();
      showToast("User preferences successfully saved.", "success");
    });
  }
}

function setupAutoRefresh() {
  if (state.refreshTimer) clearInterval(state.refreshTimer);
  if (state.countdownTimer) clearInterval(state.countdownTimer);

  const freq = state.autoRefreshIntervalSecs;
  if (freq <= 0) {
    const cdLabel = document.getElementById("refreshCountdownLabel");
    if (cdLabel) cdLabel.textContent = "â€¢ Manual Refresh";
    return;
  }

  state.refreshCountdown = freq;
  state.countdownTimer = setInterval(() => {
    state.refreshCountdown -= 1;
    if (state.refreshCountdown <= 0) {
      state.refreshCountdown = freq;
    }
    const mins = Math.floor(state.refreshCountdown / 60);
    const secs = state.refreshCountdown % 60;
    const label = document.getElementById("refreshCountdownLabel");
    if (label) {
      label.textContent = `â€¢ auto-refresh in ${mins}m ${secs < 10 ? '0' : ''}${secs}s`;
    }
  }, 1000);

  state.refreshTimer = setInterval(() => {
    fetchAirQuality(state.currentLocation.latitude, state.currentLocation.longitude, state.currentLocation.name);
  }, freq * 1000);
}

// ==========================================================================
// Toast Notification Utility
// ==========================================================================
function showToast(message, type = "info") {
  const container = document.getElementById("toastContainer");
  if (!container) return;

  const toast = document.createElement("div");
  toast.className = `toast ${type}`;
  toast.setAttribute("role", "alert");
  toast.setAttribute("aria-live", "polite");

  const icon = type === "success" ? "fa-circle-check" : type === "error" ? "fa-circle-exclamation" : "fa-circle-info";
  toast.innerHTML = `<i class="fa-solid ${icon}" aria-hidden="true"></i><span>${message}</span>`;

  container.appendChild(toast);

  setTimeout(() => {
    toast.style.opacity = "0";
    toast.style.transform = "translateX(20px)";
    toast.style.transition = "all 0.3s ease";
    setTimeout(() => toast.remove(), 300);
  }, 3500);
}

// Helpers
function getAqiColorHex(aqi) {
  if (aqi <= 50) return "#00F5A0";
  if (aqi <= 100) return "#FFD166";
  if (aqi <= 150) return "#FF9F1C";
  if (aqi <= 200) return "#EF476F";
  if (aqi <= 300) return "#9D4EDD";
  return "#7209B7";
}

function hexToRgba(hex, alpha) {
  hex = hex.replace('#', '');
  if (hex.length === 3) {
    hex = hex.split('').map(c => c + c).join('');
  }
  const num = parseInt(hex, 16);
  if (isNaN(num)) return `rgba(0, 245, 160, ${alpha})`;
  return `rgba(${(num >> 16) & 255}, ${(num >> 8) & 255}, ${num & 255}, ${alpha})`;
}

function roundToTwo(num) {
  return typeof num === "number" ? Math.round(num * 100) / 100 : num;
}






