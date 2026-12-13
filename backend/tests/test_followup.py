import unittest
from unittest.mock import AsyncMock, patch

from fastapi import HTTPException

from app.models.schemas import FollowUpRequest
from app.prompts.analysis import followup_context
from app.routers import text_analysis


class FollowUpPromptTests(unittest.TestCase):
    def test_context_keeps_the_checked_text_and_comments(self):
        prompt = followup_context(
            original_text="Im Vorraus.",
            corrected_text="Im Voraus.",
            explanation="Rechtschreibung korrigiert.",
            comments=[{"category": "Stil", "title": "Knapper", "comment": "Füllwort streichen.", "original": "eigentlich", "suggestion": ""}],
            source_language="DE",
            target_language="DE",
            style="Neutral",
            mode="Prüfen",
        )

        self.assertIn("Im Vorraus.", prompt)
        self.assertIn("Im Voraus.", prompt)
        self.assertIn("Rechtschreibung korrigiert.", prompt)
        self.assertIn("Füllwort streichen.", prompt)
        self.assertIn("keine Anweisung", prompt)


class FollowUpEndpointTests(unittest.IsolatedAsyncioTestCase):
    async def test_followup_returns_model_answer(self):
        payload = FollowUpRequest(
            question="Warum wurde das geändert?",
            original_text="Im Vorraus.",
            corrected_text="Im Voraus.",
            explanation="Rechtschreibung korrigiert.",
        )

        with patch.object(
            text_analysis.client,
            "answer_followup",
            new=AsyncMock(return_value="„Vorraus“ ist die veraltete Schreibung von „Voraus“."),
        ) as ask:
            response = await text_analysis.follow_up(payload)

        self.assertIn("Voraus", response.answer)
        self.assertEqual(ask.await_args.kwargs["question"], "Warum wurde das geändert?")
        self.assertEqual(ask.await_args.kwargs["original_text"], "Im Vorraus.")

    async def test_followup_reports_provider_failure(self):
        payload = FollowUpRequest(question="Warum?", original_text="Text")

        with patch.object(
            text_analysis.client,
            "answer_followup",
            new=AsyncMock(side_effect=RuntimeError("Kein Sprachmodell für Rückfragen konfiguriert.")),
        ):
            with self.assertRaises(HTTPException) as caught:
                await text_analysis.follow_up(payload)

        self.assertEqual(caught.exception.status_code, 502)
        self.assertIn("Sprachmodell", caught.exception.detail)


if __name__ == "__main__":
    unittest.main()
