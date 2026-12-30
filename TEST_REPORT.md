# VoiceFollow AI — Test Report

## Automated checks

| Check | Result |
|---|---|
| Backend `npm test` | **35 passed, 0 failed** |
| Frontend `npm test` | **12 passed, 0 failed** |
| Frontend `npm run build` | **Passed**; Vite transformed 1,710 modules |

Backend tests cover customer matching and ambiguity, relative dates, audio validation, Groq cooldown handling, extraction schema/evidence checks, and transcription response handling. Frontend tests cover local draft persistence, transliteration, and silence detection. Automated tests do not establish speech-recognition accuracy.

## Integration and audio evidence

- **Customer registration and persistence:** The review-page registration flow created a customer through the backend, returned its database-generated ID, and selected it in the current review. A confirmed follow-up persisted with that customer ID; subsequent read-only checks confirmed the customer and linked follow-up remained available.
- **Realtime streaming, synthesized audio:** An authenticated Saaras v4 realtime connection accepted a locally synthesized 7.165-second English clip. Partial results arrived before the end event and final results followed. This verifies connection and event flow, not recognition accuracy on human speech.
- **Final transcription, genuine AAC audio:** A supplied 11.75-second AAC recording was submitted to Saaras v4 REST. The returned Hindi-English mixed-script transcript was: “पटेल से बात हुई अभी उनका bill 64,000 pending है पर 20,000 अगले सोमवार को transfer कर देंगे।” This records the provider output; the words were not independently checked against a ground-truth transcript.
- **Fallback transcription, synthesized audio:** Groq Whisper Large V3 transcribed a synthesized 5-second English WAV as: “spoke to Sharma Traders. They will pay 40,000 next Friday.” This is not a genuine-speaker accuracy result.

## Remaining manual verification

Genuine Hindi and Kannada recordings, isolated customer names, additional code-switched samples, and live microphone recording behavior still need manual evaluation. Verify recognized names, amounts, dates, and mixed-language script against the recording before saving; no claim of complete or guaranteed transcription accuracy is made.
