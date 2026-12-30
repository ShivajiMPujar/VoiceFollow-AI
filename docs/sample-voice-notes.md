# Sample Voice Note Scripts (Reference Text Only)

> **Important Honesty Note:** This document contains **reference text scripts**, **NOT** actual audio recordings.
> Record these manually (≤ 60 seconds each) and save them inside `sample-audio/` for manual testing of the configured transcription pipeline.

## How to Record Your Manual Samples
1. Use Windows **Sound Recorder**, your phone Voice Memo app, or the built-in **Record Audio** tab inside VoiceFollow AI.
2. Speak naturally at normal pace (under 60 seconds per clip).
3. Export or save as `.wav`, `.mp3`, `.m4a`, `.ogg`, or `.webm` (max 10 MB) inside `VoiceFollow-AI/sample-audio/`.
4. Local audio files are ignored by `.gitignore`; only publish a recording after confirming it contains no private or real customer information.

---

## 10 Sample Scripts & Expected Outputs
*(Reference call date example: Tuesday, `2026-12-29` IST)*

| # | Suggested Filename | Language | Script Text | Expected Structured Output |
|---|---|---|---|---|
| 1 | `01-en-sharma-traders-next-friday.wav` | English | *"Spoke to Sharma Traders. They will pay forty thousand next Friday."* | `customer_match`: `exact` (**Sharma Traders**) · `promised_amount`: `40000` · `outstanding`: `null` · `paid`: `null` · `call_result`: `promised_payment` · `follow_up_date`: `2027-01-08` (Mon–Sun next-week rule + review warning) |
| 2 | `02-en-ambiguous-sharma.wav` | English | *"Called Sharma about the pending invoice. They promised twenty-five thousand tomorrow."* | `customer_match`: **`ambiguous`** (**Sharma Traders** vs **Sharma Hardware** — MUST ask user to choose!) · `promised_amount`: `25000` · `follow_up_date`: `2026-12-30` |
| 3 | `03-en-outstanding-vs-promised-patel.wav` | English | *"Spoke to Patel Enterprises. Their total outstanding bill is one lakh twenty thousand, but they agreed to pay fifty thousand in three days."* | `customer_match`: `exact` (**Patel Enterprises**) · `promised_amount`: **`50000`** · `outstanding_amount_mentioned`: **`120000`** (kept separate!) · `follow_up_date`: `2027-01-01` |
| 4 | `04-en-missing-amount-vague-date-mehta.wav` | English | *"Called Mehta Textiles, they said the accounts manager is out of town and asked us to call back soon."* | `customer_match`: `exact` (**Mehta Textiles**) · `promised_amount`: `null` · `follow_up_date`: **`null`** (vague `"soon"` warning!) · `call_result`: `callback_requested` |
| 5 | `05-en-no-answer-rao-electricals.wav` | English | *"Tried calling Rao Electricals twice, nobody picked up the phone."* | `customer_match`: `exact` (**Rao Electricals**) · `promised_amount`: `null` · `follow_up_date`: `null` · `call_result`: `no_answer` |
| 6 | `06-hi-verma-medicals-parso.wav` | Hindi | *"मैंने वर्मा मेडिकल्स से बात की। वे पंद्रह हजार रुपये परसों भेज देंगे।"* | `customer_match`: `exact` (**Verma Medicals** via Devanagari alias) · `promised_amount`: `15000` · `follow_up_date`: `2026-12-31` (`परसों` future-context inferred + review note) |
| 7 | `07-kn-cauvery-agro-nale.wav` | Kannada | *"ಕಾವೇರಿ ಅಗ್ರೋ ಟೆಕ್ ಅವರೊಂದಿಗೆ ಮಾತನಾಡಿದೆ. ಅವರು ನಾಳೆ ಇಪ್ಪತ್ತು ಸಾವಿರ ರೂಪಾಯಿ ಕೊಡುವುದಾಗಿ ಹೇಳಿದ್ದಾರೆ."* | `customer_match`: `exact` (**Cauvery Agro Tech** via Kannada alias) · `promised_amount`: `20000` · `follow_up_date`: `2026-12-30` (`ನಾಳೆ` = +1 day) |
| 8 | `08-mixed-hinglish-patel-somwar.wav` | Mixed (Hinglish) | *"Patel se baat hui. Abhi unka bill sixty-four thousand pending hai, par twenty thousand agle somwar ko transfer kar denge."* | `customer_match`: **`ambiguous`** (**Patel Enterprises** vs **Patel Building Materials**) · `promised_amount`: `20000` · `outstanding_amount_mentioned`: `64000` · `follow_up_date`: `2027-01-04` (Mon) · `detected_language`: `mixed` |
| 9 | `09-mixed-kanglish-rao-month-end.wav` | Mixed (Kanglish) | *"Rao avaru phone etidru. Month end ge thirty thousand pay madthare anta helidru."* | `customer_match`: **`ambiguous`** (**Rao Electricals** vs **Rao Electronics**) · `promised_amount`: `30000` · `follow_up_date`: `2026-12-31` (`month end`) · `detected_language`: `mixed` |
| 10 | `10-mixed-hinglish-greenline-disputed.wav` | Mixed (Hinglish) | *"Greenline Logistics said unka invoice amount wrong hai — sixty-eight thousand disputed, but they already paid ten thousand today and asked to re-check before Friday."* | `customer_match`: `exact` (**Greenline Logistics**) · `promised_amount`: **`null`** · `outstanding_amount_mentioned`: **`68000`** · `paid_amount_mentioned`: **`10000`** · `follow_up_date`: `2027-01-01` (`on_or_before` review note!) · `detected_language`: `mixed` |
