import os
import unittest
from unittest.mock import patch

import httpx

from app.services.transcribe import TranscriptionError, normalize_audio_filename, transcribe_audio


class TranscriptionServiceTests(unittest.TestCase):
    def test_normalizes_filename_to_browser_container(self):
        self.assertEqual(normalize_audio_filename("recording.webm", "audio/mp4"), "recording.mp4")
        self.assertEqual(
            normalize_audio_filename("recording.webm", "audio/ogg;codecs=opus"),
            "recording.ogg",
        )

    @patch.dict(os.environ, {"OPENAI_API_KEY": "test-key"}, clear=False)
    @patch("app.services.transcribe.httpx.Client")
    def test_sends_filename_matching_content_type(self, client_class):
        request = httpx.Request("POST", "https://api.openai.com/v1/audio/transcriptions")
        response = httpx.Response(200, json={"text": "Hallo"}, request=request)
        client = client_class.return_value.__enter__.return_value
        client.post.return_value = response

        result = transcribe_audio("recording.webm", b"audio", "audio/mp4")

        self.assertEqual(result, "Hallo")
        uploaded_file = client.post.call_args.kwargs["files"]["file"]
        self.assertEqual(uploaded_file, ("recording.mp4", b"audio", "audio/mp4"))

    @patch.dict(os.environ, {"OPENAI_API_KEY": "test-key"}, clear=False)
    @patch("app.services.transcribe.httpx.Client")
    def test_turns_provider_format_error_into_actionable_error(self, client_class):
        request = httpx.Request("POST", "https://api.openai.com/v1/audio/transcriptions")
        response = httpx.Response(400, json={"error": "unsupported format"}, request=request)
        client = client_class.return_value.__enter__.return_value
        client.post.return_value = response

        with self.assertRaises(TranscriptionError) as caught:
            transcribe_audio("recording.webm", b"audio", "audio/webm")

        self.assertEqual(caught.exception.status_code, 400)
        self.assertIn("Audioformat", str(caught.exception))


if __name__ == "__main__":
    unittest.main()
