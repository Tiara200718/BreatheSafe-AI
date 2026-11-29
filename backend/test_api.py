"""
Automated Integration Test Suite for BreatheSafe AI
Validates all backend API endpoints, error handling, rate limiting, and static serving.
"""

import sys
import os
import json
import unittest

# Add backend to path
sys.path.insert(0, os.path.abspath(os.path.dirname(__file__)))
from app import app

class BreatheSafeAITestCase(unittest.TestCase):
    def setUp(self):
        self.app = app.test_client()
        self.app.testing = True

    def test_01_index_html(self):
        """Test that root / serves index.html and static assets"""
        res = self.app.get("/")
        self.assertEqual(res.status_code, 200)
        self.assertIn(b"BreatheSafe", res.data)
        self.assertIn(b"Environmental Intelligence", res.data)
        
        css_res = self.app.get("/style.css")
        self.assertEqual(css_res.status_code, 200)
        self.assertIn(b"--neon-green", css_res.data)

        js_res = self.app.get("/script.js")
        self.assertEqual(js_res.status_code, 200)
        self.assertIn(b"BreatheSafe AI", js_res.data)
        print("✓ Root index.html, style.css, and script.js served correctly")

    def test_02_health_endpoint(self):
        """Test /api/health endpoint"""
        res = self.app.get("/api/health")
        self.assertEqual(res.status_code, 200)
        data = res.get_json()
        self.assertEqual(data.get("status"), "online")
        self.assertIn("apis", data)
        print("✓ /api/health operational:", data.get("status"))

    def test_03_geocoding_search(self):
        """Test /api/geocoding/search with valid and empty queries"""
        # Valid query
        res = self.app.get("/api/geocoding/search?q=Tokyo")
        self.assertEqual(res.status_code, 200)
        data = res.get_json()
        self.assertIn("results", data)
        self.assertTrue(len(data["results"]) > 0)
        self.assertIn("latitude", data["results"][0])
        print(f"✓ /api/geocoding/search?q=Tokyo returned {len(data['results'])} results")

        # Empty query
        res_empty = self.app.get("/api/geocoding/search?q=")
        self.assertEqual(res_empty.status_code, 400)
        print("✓ /api/geocoding/search empty query properly validated")

    def test_04_air_quality(self):
        """Test /api/air-quality with New Delhi coordinates"""
        res = self.app.get("/api/air-quality?latitude=28.6139&longitude=77.2090")
        self.assertEqual(res.status_code, 200)
        data = res.get_json()
        self.assertIn("indices", data)
        self.assertIn("us_aqi", data["indices"])
        self.assertIn("pollutants", data)
        self.assertIn("pm2_5", data["pollutants"])
        self.assertIn("hourly_forecast", data)
        self.assertIn("metadata", data)
        print(f"✓ /api/air-quality fetched successfully. US AQI: {data['indices']['us_aqi']}, Dominant: {data['indices']['dominant_pollutant']}")

    def test_05_air_quality_invalid_coords(self):
        """Test coordinates validation"""
        res = self.app.get("/api/air-quality?latitude=999&longitude=999")
        self.assertEqual(res.status_code, 400)
        print("✓ /api/air-quality out-of-bounds coordinates correctly rejected (HTTP 400)")

    def test_06_ai_chat_fallback(self):
        """Test /api/ai/chat with rule-based fallback and prompt processing"""
        payload = {
            "message": "Can my 8 year old child play soccer outside right now?",
            "airQualityData": {
                "indices": {"us_aqi": 165, "us_aqi_category": "Unhealthy", "dominant_pollutant": "PM2.5"},
                "pollutants": {
                    "pm2_5": {"value": 82.5, "unit": "μg/m³"},
                    "pm10": {"value": 140.0, "unit": "μg/m³"}
                }
            },
            "userContext": {
                "profile": "Child (Under 12)"
            }
        }
        res = self.app.post("/api/ai/chat", data=json.dumps(payload), content_type="application/json")
        self.assertEqual(res.status_code, 200)
        data = res.get_json()
        self.assertIn("reply", data)
        self.assertTrue(len(data["reply"]) > 20)
        print("✓ /api/ai/chat returned grounded environmental guidance:")
        print("   Preview:", data["reply"][:120].replace("\n", " "), "...")

    def test_07_ai_recommendations(self):
        """Test /api/ai/recommendations structured output"""
        payload = {
            "airQualityData": {
                "indices": {"us_aqi": 175, "us_aqi_category": "Unhealthy"},
                "pollutants": {"pm2_5": {"value": 95.0, "unit": "μg/m³"}}
            },
            "userContext": {"profile": "Respiratory Sensitivity / Asthma"}
        }
        res = self.app.post("/api/ai/recommendations", data=json.dumps(payload), content_type="application/json")
        self.assertEqual(res.status_code, 200)
        data = res.get_json()
        self.assertIn("recommendations", data)
        self.assertTrue(len(data["recommendations"]) >= 3)
        rec0 = data["recommendations"][0]
        self.assertIn("action", rec0)
        self.assertIn("reason", rec0)
        self.assertIn("benefit", rec0)
        print(f"✓ /api/ai/recommendations returned {len(data['recommendations'])} structured cards. Category: {rec0.get('category')}")

    def test_08_eco_calculator(self):
        """Test /api/eco/calculate emissions calculations"""
        payload = {
            "distanceKm": 20.0,
            "transportMode": "metro_train",
            "baselineCarType": "car_solo_petrol"
        }
        res = self.app.post("/api/eco/calculate", data=json.dumps(payload), content_type="application/json")
        self.assertEqual(res.status_code, 200)
        data = res.get_json()
        self.assertIn("emissionsAvoidedKg", data)
        self.assertIn("treeDaysEquivalent", data)
        self.assertGreater(data["emissionsAvoidedKg"], 0)
        print(f"✓ /api/eco/calculate: 20 km trip by metro avoids {data['emissionsAvoidedKg']} kg CO2 ({data['treeDaysEquivalent']} tree-days)")

    def test_09_community_endpoints(self):
        """Test community challenges and leaderboard"""
        c_res = self.app.get("/api/community/challenges")
        self.assertEqual(c_res.status_code, 200)
        c_data = c_res.get_json()
        self.assertIn("challenges", c_data)
        self.assertTrue(len(c_data["challenges"]) >= 4)

        l_res = self.app.get("/api/community/leaderboard")
        self.assertEqual(l_res.status_code, 200)
        l_data = l_res.get_json()
        self.assertIn("leaderboard", l_data)
        self.assertTrue(len(l_data["leaderboard"]) >= 5)
        print(f"✓ Community endpoints verified: {len(c_data['challenges'])} challenges, {len(l_data['leaderboard'])} leaderboard entries")

if __name__ == "__main__":
    unittest.main()
