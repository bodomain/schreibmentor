import json
import unittest
from unittest.mock import patch

import httpx
from fastapi.testclient import TestClient

from app.main import app
from app.routers import text_analysis
from app.services.opencode_client import OpenCodeClient, current_opencode_url


class OpenCodeInferenceTests(unittest.IsolatedAsyncioTestCase):
    async def test_go_models_use_their_current_endpoint_and_protocol(self):
        cases = [
            ("glm-5.2", "openai/v1/chat/completions"),
            ("qwen3.7-plus", "anthropic/v1/messages"),
            ("minimax-m3", "anthropic/v1/messages"),
            ("minimax-m3.1-flash", "openai/v1/chat/completions"),
            ("gpt-6-luna", "openai/v1/responses"),
        ]
        async_client = httpx.AsyncClient
        for model, path in cases:
            with self.subTest(model=model):
                provider = OpenCodeClient()
                provider.opencode_api_key = "test-zen"
                provider.opencode_go_api_key = "test-go"
                provider.opencode_api_url = "https://opencode.ai/inference/go/openai/v1/chat/completions"
                captured = []

                def transport(request):
                    captured.append(request)
                    self.assertEqual(str(request.url), f"https://opencode.ai/inference/go/{path}")
                    self.assertEqual(request.headers["Authorization"], "Bearer test-go")
                    self.assertTrue(request.headers["x-opencode-session"])
                    body = json.loads(request.content)
                    self.assertEqual(body["model"], model)
                    text = json.dumps({"corrected_text": "Mit einem Fehler.", "explanation": "Dativ."})
                    if path.endswith("messages"):
                        self.assertTrue(body["system"])
                        self.assertTrue(all(item["role"] != "system" for item in body["messages"]))
                        self.assertIn("max_tokens", body)
                        self.assertNotIn("response_format", body)
                        self.assertEqual(request.headers["anthropic-version"], "2023-06-01")
                        payload = {"content": [{"type": "thinking", "thinking": "private"}, {"type": "text", "text": text}]}
                    elif path.endswith("responses"):
                        self.assertTrue(body["input"])
                        self.assertIn("max_output_tokens", body)
                        self.assertEqual(body["text"]["format"]["type"], "json_object")
                        self.assertNotIn("messages", body)
                        payload = {"status": "completed", "output": [{"type": "message", "content": [{"type": "output_text", "text": text}]}]}
                    else:
                        self.assertTrue(body["messages"])
                        payload = {"choices": [{"message": {"content": text}}]}
                    return httpx.Response(200, json=payload)

                def make_client(**kwargs):
                    return async_client(transport=httpx.MockTransport(transport), **kwargs)

                with patch("app.services.opencode_client.httpx.AsyncClient", side_effect=make_client):
                    corrected, explanation = await provider.check_orthography("Mit ein Fehler.", model=f"opencode-go/{model}")
                self.assertEqual(corrected, "Mit einem Fehler.")
                self.assertEqual(explanation, "Dativ.")
                self.assertEqual(len(captured), 1)

    async def test_legacy_go_url_is_migrated(self):
        with patch.dict("os.environ", {"OPENCODE_API_URL": "https://opencode.ai/zen/go/v1/chat/completions"}):
            provider = OpenCodeClient()
        url, _, _ = provider._resolve_endpoint("opencode-go/glm-5.2")
        self.assertEqual(url, "https://opencode.ai/inference/go/openai/v1/chat/completions")

    async def test_messages_and_responses_preserve_editorial_and_followup_content(self):
        async_client = httpx.AsyncClient
        for model, field in [("qwen3.7-plus", "content"), ("gpt-6-luna", "output")]:
            for workflow in ["editorial", "followup"]:
                with self.subTest(model=model, workflow=workflow):
                    provider = OpenCodeClient()
                    provider.opencode_go_api_key = "test-go"
                    reply = "Wegen des Dativs."
                    if workflow == "editorial":
                        reply = json.dumps({"corrected_text": "Mit einem Fehler.", "explanation": "Dativ.", "comments": [
                            {"category": "Stil", "title": "Klarer", "comment": "Klarer formuliert.", "original": "Mit ein Fehler.", "suggestion": "Mit einem Fehler."},
                        ]})

                    def transport(request):
                        body = json.loads(request.content)
                        if workflow == "followup":
                            messages = body.get("input", body.get("messages"))
                            self.assertEqual(messages[-1]["content"], "Warum?")
                            self.assertIn({"role": "assistant", "content": "Vorherige Antwort."}, messages)
                        payload = {"content": [{"type": "text", "text": reply}]} if field == "content" else {
                            "status": "completed", "output": [{"type": "message", "content": [{"type": "output_text", "text": reply}]}],
                        }
                        return httpx.Response(200, json=payload)

                    def make_client(**kwargs):
                        return async_client(transport=httpx.MockTransport(transport), **kwargs)

                    with patch("app.services.opencode_client.httpx.AsyncClient", side_effect=make_client):
                        if workflow == "editorial":
                            corrected, explanation, comments = await provider.proofread("Mit ein Fehler.", "DE", "DE", "Neutral", model=f"opencode-go/{model}")
                            self.assertEqual(corrected, "Mit einem Fehler.")
                            self.assertEqual(comments[0].title, "Klarer")
                        else:
                            answer = await provider.answer_followup(
                                question="Warum?", original_text="Mit ein Fehler.", corrected_text="Mit einem Fehler.",
                                explanation="Dativ.", comments=[], source_language="DE", target_language="DE", style="Neutral", mode="Prüfen",
                                history=[{"role": "assistant", "content": "Vorherige Antwort."}], model=f"opencode-go/{model}",
                            )
                            self.assertEqual(answer, "Wegen des Dativs.")

    async def test_provider_keys_and_custom_gateway_urls_are_preserved(self):
        with patch.dict("os.environ", {"OPENCODE_API_KEY": "zen-key", "OPENCODE_GO_API_KEY": "go-key", "OPENCODE_API_URL": "https://gateway.example/v1/chat/completions"}):
            provider = OpenCodeClient()
        self.assertEqual(provider._resolve_endpoint("opencode-go/qwen3.7-plus"), ("https://gateway.example/v1/chat/completions", "go-key", "qwen3.7-plus"))
        provider.opencode_api_url = "https://gateway.example/openai/v1/chat/completions"
        self.assertEqual(provider._resolve_endpoint("opencode-go/qwen3.7-plus")[0], provider.opencode_api_url)
        self.assertEqual(provider._resolve_endpoint("opencode/glm-5.2")[1], "zen-key")
        self.assertEqual(current_opencode_url("https://opencode.ai/zen/go/v1/messages"), "https://opencode.ai/inference/go/anthropic/v1/messages")


class OpenCodeFailureTests(unittest.TestCase):
    def test_connection_failures_are_explained_for_checks_and_followups(self):
        async_client = httpx.AsyncClient
        for exception, expected in [
            (httpx.ConnectTimeout, "nicht rechtzeitig aufgebaut"),
            (httpx.ConnectError, "nicht erreichbar"),
            (httpx.ReadTimeout, "Antwort von OpenCode Go"),
        ]:
            for path in ["/api/check", "/api/followup"]:
                with self.subTest(error=exception.__name__, path=path):
                    provider = OpenCodeClient()
                    provider.opencode_go_api_key = "test-go"

                    def transport(request):
                        raise exception("private transport diagnostic", request=request)

                    def make_client(**kwargs):
                        return async_client(transport=httpx.MockTransport(transport), **kwargs)

                    with patch.object(text_analysis, "client", provider), patch(
                        "app.services.opencode_client.httpx.AsyncClient", side_effect=make_client,
                    ), TestClient(app) as api:
                        response = api.post(path, json={"text": "Text.", "question": "Warum?", "model": "opencode-go/beam-free"})
                    self.assertEqual(response.status_code, 200 if path == "/api/check" else 502)
                    message = response.json().get("explanation", response.json().get("detail", ""))
                    self.assertIn("OpenCode Go", message)
                    self.assertIn(expected, message)
                    self.assertNotIn("private transport diagnostic", message)

    def test_expired_go_key_is_explained_in_the_check_result(self):
        provider = OpenCodeClient()
        provider.opencode_api_key = "test-zen"
        provider.opencode_go_api_key = "test-go"
        async_client = httpx.AsyncClient

        def make_client(**kwargs):
            return async_client(transport=httpx.MockTransport(lambda request: httpx.Response(
                401, json={"error": {"code": "api_key_expired", "message": "private upstream message"}},
            )), **kwargs)

        with patch.object(text_analysis, "client", provider), patch(
            "app.services.opencode_client.httpx.AsyncClient", side_effect=make_client,
        ), TestClient(app) as api:
            response = api.post("/api/check", json={"text": "Text.", "model": "opencode-go/glm-5.2"})
        self.assertEqual(response.status_code, 200)
        self.assertIn("OpenCode Go", response.json()["explanation"])
        self.assertIn("abgelaufen", response.json()["explanation"])
        self.assertNotIn("private upstream message", response.text)


if __name__ == "__main__":
    unittest.main()
