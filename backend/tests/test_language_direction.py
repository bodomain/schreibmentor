import unittest
from unittest.mock import AsyncMock, patch

from app.models.schemas import CheckRequest, Language
from app.prompts.analysis import editorial_prompt, orthography_prompt
from app.routers import text_analysis


class LanguageDirectionPromptTests(unittest.TestCase):
    def test_same_language_uses_language_specific_correction_prompt(self):
        prompt = orthography_prompt("This is teh text.", "EN", "EN", "Neutral")

        self.assertIn("following English text", prompt)
        self.assertNotIn("übersetze", prompt.lower())

    def test_cross_language_prompt_corrects_and_translates(self):
        prompt = orthography_prompt("Das ist ein Text.", "DE", "EN", "Formell")

        self.assertIn("deutschen Ausgangstext", prompt)
        self.assertIn("ins Englische", prompt)
        self.assertIn("Korrigiere", prompt)
        self.assertIn("übersetze", prompt)

    def test_cross_language_editorial_prompt_keeps_comment_languages_clear(self):
        prompt = editorial_prompt("This is a draft.", "EN", "DE", "Akademisch")

        self.assertIn("englischen Ausgangstext", prompt)
        self.assertIn("vollständig ins Deutsche", prompt)
        self.assertIn("Kommentare auf Deutsch", prompt)


class LanguageDirectionEndpointTests(unittest.IsolatedAsyncioTestCase):
    async def test_check_passes_explicit_source_and_target_to_model(self):
        payload = CheckRequest(
            text="Das ist ein Text.",
            source_language=Language.de,
            target_language=Language.en,
        )

        with patch.object(
            text_analysis.client,
            "check_orthography",
            new=AsyncMock(return_value=("This is a text.", "Korrigiert und übersetzt.")),
        ) as check:
            response = await text_analysis.check_text(payload)

        self.assertEqual(response.corrected_text, "This is a text.")
        self.assertEqual(check.await_args.kwargs["language"], "DE")
        self.assertEqual(check.await_args.kwargs["target_language"], "EN")

    async def test_cross_language_fallback_does_not_claim_to_have_translated(self):
        payload = CheckRequest(
            text="Im Vorraus.",
            source_language=Language.de,
            target_language=Language.en,
        )

        with patch.object(
            text_analysis.client,
            "check_orthography",
            new=AsyncMock(side_effect=RuntimeError("provider unavailable")),
        ):
            response = await text_analysis.check_text(payload)

        self.assertIn("Im Voraus", response.corrected_text)
        self.assertIn("Übersetzung", response.explanation)
        self.assertIn("nicht möglich", response.explanation)


if __name__ == "__main__":
    unittest.main()
