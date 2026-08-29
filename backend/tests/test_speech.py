import os
import unittest
from unittest.mock import patch

import httpx
from pydantic import ValidationError

from app.models.schemas import SpeechRequest
from app.routers.speech import create_speech
from app.services.speech import SpeechError, speech_instructions, synthesize_speech


class SpeechServiceTests(unittest.TestCase):
    def test_uses_language_specific_instructions(self):
        self.assertIn("Deutsch", speech_instructions("DE"))
        self.assertIn("English", speech_instructions("EN"))

    @patch.dict(
        os.environ,
        {
            "OPENAI_API_KEY": "test-key",
            "OPENAI_TTS_API_URL": "https://api.openai.com/v1/audio/speech",
            "OPENAI_TTS_MODEL": "gpt-4o-mini-tts",
            "OPENAI_TTS_VOICE": "marin",
        },
        clear=False,
    )
    @patch("app.services.speech.httpx.Client")
    def test_sends_configured_speech_request(self, client_class):
        request = httpx.Request("POST", "https://api.openai.com/v1/audio/speech")
        response = httpx.Response(200, content=b"mp3-audio", request=request)
        client = client_class.return_value.__enter__.return_value
        client.post.return_value = response

        result = synthesize_speech("Guten Tag", "DE")

        self.assertEqual(result, b"mp3-audio")
        call = client.post.call_args
        self.assertEqual(call.kwargs["json"]["model"], "gpt-4o-mini-tts")
        self.assertEqual(call.kwargs["json"]["voice"], "marin")
        self.assertEqual(call.kwargs["json"]["input"], "Guten Tag")
        self.assertEqual(call.kwargs["json"]["response_format"], "mp3")
        self.assertIn("Deutsch", call.kwargs["json"]["instructions"])

    @patch.dict(os.environ, {"OPENAI_API_KEY": "test-key"}, clear=False)
    @patch("app.services.speech.httpx.Client")
    def test_turns_rate_limit_into_actionable_error(self, client_class):
        request = httpx.Request("POST", "https://api.openai.com/v1/audio/speech")
        response = httpx.Response(429, request=request)
        client = client_class.return_value.__enter__.return_value
        client.post.return_value = response

        with self.assertRaises(SpeechError) as caught:
            synthesize_speech("Hallo", "DE")

        self.assertEqual(caught.exception.status_code, 503)
        self.assertIn("ausgelastet", str(caught.exception))

    @patch.dict(os.environ, {"OPENAI_API_KEY": "test-key"}, clear=False)
    @patch("app.services.speech.httpx.Client")
    def test_rejects_empty_provider_response(self, client_class):
        request = httpx.Request("POST", "https://api.openai.com/v1/audio/speech")
        response = httpx.Response(200, content=b"", request=request)
        client = client_class.return_value.__enter__.return_value
        client.post.return_value = response

        with self.assertRaises(SpeechError) as caught:
            synthesize_speech("Hallo", "DE")

        self.assertIn("keine Audiodaten", str(caught.exception))

    @patch.dict(os.environ, {"OPENAI_API_KEY": "test-key"}, clear=False)
    @patch("app.services.speech.httpx.Client")
    def test_turns_timeout_into_gateway_timeout(self, client_class):
        request = httpx.Request("POST", "https://api.openai.com/v1/audio/speech")
        client = client_class.return_value.__enter__.return_value
        client.post.side_effect = httpx.ReadTimeout("timed out", request=request)

        with self.assertRaises(SpeechError) as caught:
            synthesize_speech("Hallo", "DE")

        self.assertEqual(caught.exception.status_code, 504)
        self.assertIn("zu lange", str(caught.exception))

    def test_request_rejects_empty_and_oversized_text(self):
        with self.assertRaises(ValidationError):
            SpeechRequest(text="", language="DE")
        with self.assertRaises(ValidationError):
            SpeechRequest(text="x" * 4_097, language="DE")

    def test_router_rejects_whitespace_only_text(self):
        response = create_speech(SpeechRequest(text="   ", language="DE"))

        self.assertEqual(response.status_code, 400)

    @patch("app.routers.speech.synthesize_speech", return_value=b"mp3-audio")
    def test_router_returns_uncached_mp3(self, synthesize):
        response = create_speech(SpeechRequest(text="Hallo", language="DE"))

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.media_type, "audio/mpeg")
        self.assertEqual(response.headers["cache-control"], "no-store")
        synthesize.assert_called_once_with("Hallo", "DE")


if __name__ == "__main__":
    unittest.main()
