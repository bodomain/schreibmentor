import unittest
from unittest.mock import AsyncMock, patch

from fastapi import HTTPException

from app.models.schemas import Language, TranslateRequest
from app.prompts.analysis import translation_prompt
from app.routers import translation
from app.services.opencode_client import (
    LLMProviderError,
    normalize_language_code,
    normalize_translation_response,
)


class TranslationPromptTests(unittest.TestCase):
    def test_prompt_uses_target_language_and_auto_detection(self):
        prompt = translation_prompt("Bonjour le monde.", "AUTO", "DE", "Formell", alternatives=True)

        self.assertIn("automatischer Spracherkennung", prompt)
        self.assertIn("ins Deutsche", prompt)
        self.assertIn("Formell", prompt)
        self.assertIn('"translation"', prompt)
        self.assertIn('"alternatives"', prompt)
        self.assertIn("detected_source_language", prompt)

    def test_prompt_can_disable_alternatives(self):
        prompt = translation_prompt("Hello.", "EN", "FR", "Neutral", alternatives=False)

        self.assertIn("englischen Ausgangstext", prompt)
        self.assertIn("ins Französische", prompt)
        self.assertIn("leere Liste", prompt)


class TranslationNormalizationTests(unittest.TestCase):
    def test_parses_translation_alternatives_and_detected_language(self):
        payload = {
            "choices": [
                {
                    "message": {
                        "content": (
                            '{"translation": "Guten Morgen!", '
                            '"alternatives": ["Guten Morgen!", "Einen schönen guten Morgen!"], '
                            '"detected_source_language": "en", '
                            '"explanation": "Begrüßung übersetzt."}'
                        )
                    }
                }
            ]
        }

        translation_text, alternatives, detected, explanation = normalize_translation_response(
            payload,
            fallback_text="Good morning!",
            source_language="AUTO",
            target_language="DE",
        )

        self.assertEqual(translation_text, "Guten Morgen!")
        self.assertEqual(alternatives, ["Einen schönen guten Morgen!"])
        self.assertEqual(detected, "EN")
        self.assertEqual(explanation, "Begrüßung übersetzt.")

    def test_language_code_normalization(self):
        self.assertEqual(normalize_language_code("de-DE"), "DE")
        self.assertEqual(normalize_language_code("English"), "EN")
        self.assertEqual(normalize_language_code("französisch"), "FR")
        self.assertIsNone(normalize_language_code("klingon"))

    def test_falls_back_for_plain_text_response(self):
        payload = {"choices": [{"message": {"content": "Bonjour le monde"}}]}

        translation_text, alternatives, _, _ = normalize_translation_response(
            payload,
            fallback_text="Hello world",
            source_language="EN",
            target_language="FR",
        )

        self.assertEqual(translation_text, "Bonjour le monde")
        self.assertEqual(alternatives, [])


class TranslationEndpointTests(unittest.IsolatedAsyncioTestCase):
    async def test_translate_endpoint_passes_detected_source(self):
        payload = TranslateRequest(
            text="This is a sufficiently long English sentence for detection.",
            source_language="AUTO",
            target_language=Language.de,
            style="Formell",
        )

        with patch.object(
            translation.client,
            "translate",
            new=AsyncMock(return_value=("Dies ist ein ausreichend langer englischer Satz.", ["Alternative."], "EN", "Übersetzt.")),
        ) as translate:
            response = await translation.translate_text(payload)

        self.assertEqual(response.translation, "Dies ist ein ausreichend langer englischer Satz.")
        self.assertEqual(response.alternatives, ["Alternative."])
        self.assertEqual(response.detected_source_language, Language.en)
        self.assertEqual(translate.await_args.kwargs["source_language"], "EN")
        self.assertEqual(translate.await_args.kwargs["target_language"], "DE")
        self.assertEqual(translate.await_args.kwargs["style"], "Formell")

    async def test_translate_endpoint_returns_text_when_languages_match(self):
        payload = TranslateRequest(text="Hallo Welt", source_language="DE", target_language=Language.de)

        with patch.object(translation.client, "translate", new=AsyncMock()) as translate:
            response = await translation.translate_text(payload)

        translate.assert_not_awaited()
        self.assertEqual(response.translation, "Hallo Welt")
        self.assertEqual(response.detected_source_language, Language.de)
        self.assertIn("identisch", response.explanation)

    async def test_translate_endpoint_rejects_whitespace_only_text(self):
        payload = TranslateRequest(text="   ", source_language="DE", target_language=Language.en)

        with self.assertRaises(HTTPException) as caught:
            await translation.translate_text(payload)

        self.assertEqual(caught.exception.status_code, 400)

    async def test_translate_endpoint_rejects_unsupported_language_pair(self):
        payload = TranslateRequest(text="Bonjour le monde", source_language="FR", target_language=Language.en)

        with patch.object(translation.client, "translate", new=AsyncMock()) as translate:
            with self.assertRaises(HTTPException) as caught:
                await translation.translate_text(payload)

        translate.assert_not_awaited()
        self.assertEqual(caught.exception.status_code, 400)
        self.assertIn("Deutsch und Englisch", caught.exception.detail)

    async def test_translate_endpoint_rejects_unsupported_auto_detected_language(self):
        payload = TranslateRequest(
            text="Bonjour le monde, comment allez-vous aujourd'hui ?",
            source_language="AUTO",
            target_language=Language.en,
        )

        with patch.object(translation.client, "translate", new=AsyncMock()) as translate:
            with self.assertRaises(HTTPException) as caught:
                await translation.translate_text(payload)

        translate.assert_not_awaited()
        self.assertEqual(caught.exception.status_code, 400)

    async def test_translate_endpoint_maps_provider_errors_to_502(self):
        payload = TranslateRequest(text="Hallo Welt", source_language="DE", target_language=Language.en)

        with patch.object(
            translation.client,
            "translate",
            new=AsyncMock(side_effect=LLMProviderError("Anbieter nicht erreichbar.")),
        ):
            with self.assertRaises(HTTPException) as caught:
                await translation.translate_text(payload)

        self.assertEqual(caught.exception.status_code, 502)
        self.assertEqual(caught.exception.detail, "Anbieter nicht erreichbar.")


if __name__ == "__main__":
    unittest.main()
