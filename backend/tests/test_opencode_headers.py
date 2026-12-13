import unittest

from app.services.opencode_client import OPENAI_URL, OpenCodeClient


class OpenCodeRequestHeaderTests(unittest.TestCase):
    def setUp(self):
        self.client = OpenCodeClient()

    def test_opencode_requests_send_required_session_header(self):
        # OpenCode Go rejects requests without x-opencode-session with 400 MissingSessionID.
        headers = self.client._headers("secret", "https://opencode.ai/zen/go/v1/chat/completions")

        self.assertEqual(headers["Authorization"], "Bearer secret")
        self.assertEqual(headers["x-opencode-session"], self.client.session_id)
        self.assertTrue(headers["x-opencode-session"])

    def test_openai_requests_do_not_send_opencode_session_header(self):
        headers = self.client._headers("secret", OPENAI_URL)

        self.assertNotIn("x-opencode-session", headers)
        self.assertEqual(headers["Authorization"], "Bearer secret")


if __name__ == "__main__":
    unittest.main()
