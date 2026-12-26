# Page-Type Craft Cards (Building From Scratch)

When remaking ("swiping") a reference URL, ignore these cards — the reference page sets the structure. Use these cards only when building a landing page from scratch.

---

## Listicle

PAGE-TYPE CRAFT CARD — LISTICLE:
- Job: Convert ad-click skimmers by giving them distinct, scannable reasons to believe and act, each backed by its own concrete detail, example, or visual.
- Opening hook & lead: Continue the exact promise from the incoming ad above the fold. Pair a curiosity or concrete-benefit H1 with a crisp 1–2 sentence deck that sets up why these points matter right now.
- Exact numbered rhythm: If the headline promises N reasons, signs, steps, or mistakes, deliver EXACTLY N distinct numbered points in order — never repeat the same argument twice.
- Per-item structure: Punchy numbered subhead → relatable friction or insight → clear mechanism or proof explaining why this brand solves it → short 1–3 sentence paragraphs that scan cleanly on mobile.
- Mid-page & closing bridge: Let proof and contrast build naturally into a comparison or offer summary block with one clear, action-verb CTA tied to the exact offer.

---

## Advertorial

PAGE-TYPE CRAFT CARD — ADVERTORIAL:
- Job: Warm up cold or skeptical readers with a credible editorial story, discovery, or investigation that shifts their core belief before inviting them to the offer.
- Editorial arc & handoffs: Each section answers the question the previous section opened:
  1. Hook & lead (eyebrow, publication-style headline, concise byline/date, lived-moment opening that matches the incoming ad).
  2. Problem agitation (name the real daily cost and explain why conventional fixes miss the root cause).
  3. Mechanism discovery (the clear 'aha' turning point — explain how and why the new approach works in plain, vivid language).
  4. Proof & evidence (real-world demonstration, customer quotes, specifics, or before/after contrast that make the claim believable).
  5. Soft-to-direct offer bridge (transition naturally from the discovery into the exact offer, risk reversal, and primary CTA).
- Voice & pacing: Conversational editorial prose, short 1–3 sentence paragraphs, concrete details over vague hype, and clean visual pairing between each story beat and its picture.

---

## Sales / Direct Offer Page

PAGE-TYPE CRAFT CARD — DIRECT SALES / OFFER PAGE:
- Job: Close product-aware or solution-aware buyers by proving the value clearly, dismantling objections, and making the offer easy to choose.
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
- Job: Hold attention on the video pitch above the fold while backing it up below with scannable proof, mechanism highlights, offer tiers, and an unmissable CTA for viewers ready to buy now.
- Structure: Sharp curiosity/benefit headline + subhead → clean 16:9 video stage / poster frame → concise bullet takeaways ("Inside this short presentation...") → offer stack & bundle tiers → proof / customer outcomes → FAQ & final CTA.
- Keep copy tight around the video stage so the player/poster stays the centerpiece on desktop and phone.

---

## Quiz Lander

PAGE-TYPE CRAFT CARD — QUIZ:
- Job: Turn low-friction self-identification into a tailored product recommendation without scripts.
- Structure: Compelling promise headline + time cue ("60-second assessment") → pure-CSS multi-step question flow wrapping each question in `data-quiz-question="<id>"` with `<input type="radio" name="..." value="<the visible answer text>">` / `<input type="checkbox" value="<the visible answer text>">` + `<label for="...">` (no `<script>`, never omit `value` or the next page receives `"on"`, and do NOT replace quiz steps with `<details>` since downloaded quiz funnels read checked inputs inside `data-quiz-question="<id>"` and pass them forward; use `<details>` for FAQs only) → clear personalized result/recommendation reveal tying the buyer's symptom to the product's mechanism → social proof + direct offer CTA.
- For a separate funnel result, mark the quiz's results link `<a data-cta="true" href="RESULT_URL">See my results</a>`. Put `<p data-quiz-answers></p>` where the selected answers should appear on the result page. Exodus adds the answer script when publishing the funnel.
