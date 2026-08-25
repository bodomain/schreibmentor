ANALYSIS_PROMPT = """
Analysiere den deutschen Text knapp auf Rechtschreibung, Grammatik, Zeichensetzung und Stil.
Nutze {locale}-Rechtschreibung und Stil "{style}".

Antworte nur mit validem JSON:
{{
  "issues": [
    {{
      "start": 0,
      "end": 0,
      "category": "Rechtschreibung|Grammatik|Zeichensetzung|Stil",
      "severity": "Fehler|Warnung|Vorschlag",
      "message": "kurz",
      "explanation": "kurz",
      "suggestions": ["kurze Korrektur"],
      "rationale": "kurz"
    }}
  ]
}}

Text: {text}
""".strip()
