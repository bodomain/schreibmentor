import json
import unittest
from unittest.mock import patch

import httpx

from app.services.opencode_client import OpenCodeClient


class OpenAIModelTests(unittest.IsolatedAsyncioTestCase):
    async def test_luna_supports_check_editorial_and_followup_requests(self):
        client = OpenCodeClient()
        client.openai_api_key = "test-key"
        requests = []

        def provider(request):
            body = json.loads(request.content)
            requests.append(body)
            # Reproduce the provider's compatibility rules at the HTTP boundary.
            if "max_tokens" in body or "max_completion_tokens" not in body:
                return httpx.Response(400, json={"error": "unsupported token parameter"})
            if "temperature" in body and body.get("reasoning_effort") != "none":
                return httpx.Response(400, json={"error": "temperature requires reasoning disabled"})
            content = "Mit verlangt den Dativ."
            if "response_format" in body:
                content = json.dumps({
                    "corrected_text": "Mit einem Fehler.",
                    "explanation": "Mit verlangt den Dativ.",
                    "comments": [],
                })
            return httpx.Response(200, json={"choices": [{"message": {"content": content}}]})

        http_client = httpx.AsyncClient(transport=httpx.MockTransport(provider))
        with patch("app.services.opencode_client.httpx.AsyncClient", return_value=http_client):
            corrected, _ = await client.check_orthography("Mit ein Fehler.", model="openai/gpt-6-luna")
        self.assertEqual(corrected, "Mit einem Fehler.")

        http_client = httpx.AsyncClient(transport=httpx.MockTransport(provider))
        with patch("app.services.opencode_client.httpx.AsyncClient", return_value=http_client):
            corrected, _, _ = await client.proofread("Mit ein Fehler.", "DE", "DE", "Neutral", model="openai/gpt-6-luna")
        self.assertEqual(corrected, "Mit einem Fehler.")

        http_client = httpx.AsyncClient(transport=httpx.MockTransport(provider))
        with patch("app.services.opencode_client.httpx.AsyncClient", return_value=http_client):
            answer = await client.answer_followup(
                question="Warum?", original_text="Mit ein Fehler.", corrected_text=corrected,
                explanation="", comments=[], source_language="DE", target_language="DE",
                style="Neutral", mode="Prüfen", history=[], model="openai/gpt-6-luna",
            )
        self.assertIn("Dativ", answer)
        self.assertEqual(len(requests), 3)
        self.assertTrue(all(body["model"] == "gpt-6-luna" for body in requests))


if __name__ == "__main__":
    unittest.main()
