import json
import unittest
from unittest.mock import patch

import httpx
from fastapi.testclient import TestClient

from app.main import app
from app.routers import text_analysis
from app.services.opencode_client import OPENAI_URL, OPENCODE_GO_URL, OPENCODE_ZEN_URL, OpenCodeClient


class CustomModelTests(unittest.TestCase):
    def test_custom_models_reach_the_correct_provider_for_all_workflows(self):
        async_client = httpx.AsyncClient
        provider_client = OpenCodeClient()
        provider_client.openai_api_key = "test-openai"
        provider_client.opencode_api_key = "test-opencode"
        provider_client.opencode_go_api_key = "test-opencode"
        provider_client.openai_api_url = OPENAI_URL
        provider_client.opencode_api_url = OPENCODE_GO_URL

        for prefix, url, key in [
            ("openai", OPENAI_URL, "test-openai"),
            ("opencode-go", OPENCODE_GO_URL, "test-opencode"),
            ("opencode", OPENCODE_ZEN_URL, "test-opencode"),
        ]:
            for path, mode in [("/api/check", "Prüfen"), ("/api/check", "Lektorieren"), ("/api/followup", "Prüfen")]:
                with self.subTest(provider=prefix, path=path, mode=mode):
                    captured = []

                    def provider(request):
                        body = json.loads(request.content)
                        captured.append(body)
                        self.assertEqual(str(request.url), url)
                        self.assertEqual(request.headers["Authorization"], f"Bearer {key}")
                        self.assertEqual(body["model"], "new-model/2026:latest")
                        if prefix == "openai":
                            self.assertIn("max_completion_tokens", body)
                            self.assertNotIn("temperature", body)
                            self.assertNotIn("reasoning_effort", body)
                        else:
                            self.assertIn("max_tokens", body)
                            self.assertIn("x-opencode-session", request.headers)
                        content = "Eine Antwort vom eigenen Modell."
                        if path == "/api/check":
                            content = json.dumps({"corrected_text": "Korrigiert.", "explanation": "Vom eigenen Modell.", "comments": []})
                        return httpx.Response(200, json={"choices": [{"message": {"content": content}}]})

                    def make_client(**kwargs):
                        return async_client(transport=httpx.MockTransport(provider), **kwargs)

                    payload = {"text": "Text.", "question": "Warum?", "model": f"{prefix}/new-model/2026:latest", "mode": mode}
                    with patch.object(text_analysis, "client", provider_client), patch(
                        "app.services.opencode_client.httpx.AsyncClient", side_effect=make_client,
                    ), TestClient(app) as api:
                        response = api.post(path, json=payload)
                    self.assertEqual(response.status_code, 200, response.text)
                    self.assertEqual(len(captured), 1)
                    self.assertEqual(response.json().get("corrected_text", response.json().get("answer")),
                                     "Korrigiert." if path == "/api/check" else "Eine Antwort vom eigenen Modell.")

    def test_invalid_model_ids_are_rejected_before_a_provider_call(self):
        with TestClient(app) as api:
            for model in ["", "unknown/model", "https://example.com/model", "openai/", "openai/has spaces", "openai/" + "x" * 200]:
                for path in ["/api/check", "/api/followup"]:
                    with self.subTest(model=model, path=path):
                        response = api.post(path, json={"model": model, "text": "Text.", "question": "Warum?"})
                        self.assertEqual(response.status_code, 422)


if __name__ == "__main__":
    unittest.main()
