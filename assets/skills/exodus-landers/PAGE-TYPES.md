# Page-Type Craft Cards (Building From Scratch)

For Templates, follow the matching card alongside the mockup. For Swipe, the chosen level sets the structure; still follow the Quiz Lander interaction contract for quizzes.

---

## Listicle

PAGE-TYPE CRAFT CARD — LISTICLE:
- Goal: Convert ad-click skimmers by giving them distinct, scannable reasons to believe and act, each backed by its own concrete detail, example, or visual.
- Opening hook & lead: Continue the exact promise from the incoming ad above the fold. Pair a curiosity or concrete-benefit H1 with a crisp 1–2 sentence deck that sets up why these points matter right now.
- Exact numbered rhythm: If the headline promises N reasons, signs, steps, or mistakes, deliver EXACTLY N distinct numbered points in order — never repeat the same argument twice.
- Per-item structure: Punchy numbered subhead → relatable friction or insight → clear mechanism or proof explaining why this brand solves it → short 1–3 sentence paragraphs that scan cleanly on mobile.
- Mid-page & closing bridge: Let proof and contrast build naturally into a comparison or offer summary block with one clear, action-verb CTA tied to the exact offer.

---

## Advertorial

PAGE-TYPE CRAFT CARD — ADVERTORIAL:
- Goal: Warm up cold or skeptical readers with a credible editorial story, discovery, or investigation that shifts their core belief before inviting them to the offer.
- Editorial arc & handoffs: Each section answers the question the previous section opened:
  1. Hook & lead (eyebrow, publication-style headline, concise byline/date, lived-moment opening that matches the incoming ad).
  2. Problem agitation (name the real daily cost and explain why conventional fixes miss the root cause).
  3. Mechanism discovery (the clear 'aha' turning point — explain how and why the new approach works in plain, vivid language).
  4. Proof & evidence (real-world demonstration, customer quotes, specifics, or before/after contrast that make the claim believable).
  5. Soft-to-direct offer bridge (transition naturally from the discovery into the exact offer, risk reversal, and primary CTA).
- Voice & pacing: Conversational editorial prose, short 1–3 sentence paragraphs, concrete details over vague hype, and clean visual pairing between each story beat and its image.

---

## Sales / Direct Offer Page

PAGE-TYPE CRAFT CARD — DIRECT SALES / OFFER PAGE:
- Goal: Close product-aware or solution-aware buyers by proving the value clearly, dismantling objections, and making the offer easy to choose.
- Page architecture in buyer order:
  1. Above-the-fold promise: Specific benefit H1, tight supporting subhead, crisp visual proof, key trust cues, and an immediate primary CTA.
  2. Pain-to-mechanism breakdown: Show the exact friction buyers want solved and the concrete mechanism, materials, or workflow that makes this offer outperform alternatives.
  3. Proof & social validation: Specific outcomes, reviews, demonstrations, or side-by-side comparisons grounded in the brand dossier.
  4. Clear offer stack & pricing: Present bundles, inclusions, savings, and shipping/guarantee terms unambiguously with zero price contradictions.
  5. Risk-reversal FAQ & closing CTA: Answer real purchase objections directly (sizing, usage, timeline, guarantee) and close with one decisive CTA.
- Voice: Write directly in confident first-party brand voice with transparent terms.

---

## VSL (Video Sales Letter)

PAGE-TYPE CRAFT CARD — VSL:
- Goal: Hold attention on the video pitch above the fold while backing it up below with scannable proof, mechanism highlights, offer tiers, and an unmissable CTA for viewers ready to buy now.
- Structure: Sharp curiosity/benefit headline + subhead → clean 16:9 video stage / poster frame → concise bullet takeaways ("Inside this short presentation...") → offer stack & bundle tiers → proof / customer outcomes → FAQ & final CTA.
- Keep copy tight around the video stage so the player/poster stays the centerpiece on desktop and phone.

---

## Quiz Lander

Use this interaction contract even on a Swipe. Plan each question, choice, result and offer first. Include a short time cue, a recommendation with a reason and a clear button. Build the navigation in HTML and CSS; no custom scripts or forms collecting private answers.

1. One wrapper with `data-lander-quiz="choice-review"`, `data-quiz-player` and `data-quiz-start="q1"`. Give every panel a unique ID and matching `data-quiz-view` (`q1`, `q2`, `result1`, …). Hide panels by default; show `[data-quiz-view]:target` and show `#q1` when the wrapper has no targeted panel. Keep the first question visible on a fresh open.
2. Mark each question panel `data-quiz-question="q1"` etc. Use readable answer anchors with `data-quiz-option="true"`, `data-answer-for="q1"`, zero-based `data-choice-index="0"` etc. and real fragment links like `#q2`. For tick-all questions, put `data-quiz-option="true"`, `data-answer-for` and `data-choice-index` on each label too. Wrap a named checkbox in each label and set its value to the visible answer. Provide a `quiz-continue` link with `data-quiz-option` to the next panel. Use `quiz-back` links to previous panels. Don’t mark navigation as purchase buttons.
3. Give each result `data-quiz-result="result1"`, `data-quiz-result="result2"` etc. For distinct recommendations map a deciding answer to `data-match-question="q2"` and `data-match-choice="0"` etc., with one unmatched fallback. Link final choices directly to their result IDs even without script. **Quiz before another funnel page:** give each result one onward link with `href="#"`, `data-cta="true"` and `data-route-target="next"`. Set the quiz step’s `button` to `"next"` in the upload-funnel plan. Put the checkout URL only on the last page. For an optional second choice, mark its link `data-no-thanks` and set `noThanks` to its destination in the plan. **Standalone or final quiz:** use `data-cta="true"` on the real offer link. Keep result order consistent across pages. The Exodus player can pass a result number, not raw answers; never put answers in URLs.
4. The kit blocks scripts. Check layout there; **try the saved quiz in Exodus**. Test fresh open, every answer, Back, changed selections, each result and its onward link. If only fragment navigation works, report what remains unverified. Never claim scoring, collection or handoff from a screenshot.
