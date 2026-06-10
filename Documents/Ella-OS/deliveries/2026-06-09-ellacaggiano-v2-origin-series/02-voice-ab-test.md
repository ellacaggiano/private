---
doc: delivery-section
brand: ella-os
delivery-date: 2026-06-09
slug: ellacaggiano-v2-origin-series
section: 02-voice-ab-test
version: 1.0
last-updated: 2026-06-09
status: draft
---

# Voice-Match A/B: does the spec actually sound like you

> [!info] Why this exists
> Before you scale to a two-week batch, prove the voice spec earns its place. This is part 5 of the launch kit: a ten-minute test that compares Fable with the spec, Fable without it, and the human draft. If the spec wins, scale. If it does not, tune the spec, not the posts.

## The test, in five steps

1. Pick one piece. Recommended: **Piece 1, The Turn** (most voice-sensitive) or **Piece 3, The Thesis**.
2. **Control (A):** open Fable with no system prompt. Paste the generic prompt below. Save the output.
3. **Treatment (B):** open a fresh Fable chat. Paste [[fable-voice-spec]] §9 as the system prompt. Then paste that piece's Fable brief from [[01-origin-series]]. Save the output.
4. Line up three versions: A (no spec), B (spec), and the draft in [[01-origin-series]].
5. Score them blind if you can. Then read the decision rule.

## Control prompt (A, paste as-is, no system prompt)

```text
Write a LinkedIn post for my personal brand about how I stopped letting AI distract me,
started writing morning pages by hand, and how getting quiet made my work better.
Make it engaging and authentic.
```

## Treatment (B)

System prompt is the full §9 block from [[fable-voice-spec]]. The user message is the Fable brief for the piece you picked (copy it from [[01-origin-series]]).

## Score sheet

| Dimension | A (no spec) | B (spec) | Draft |
|---|---|---|---|
| Word choice (your words, no slop) | | | |
| Cadence (long on "and", then short) | | | |
| One claim, one receipt | | | |
| Right register, not blended | | | |
| Would I actually post this | | | |

## Decision rule

- **B clearly beats A and feels like you:** the spec works. Scale to the two-week batch.
- **B is only a little better, or still feels generic:** the spec has gaps. Note which lines failed (a banned word slipped in, the register blended, the claim had no receipt) and tighten §9 before you scale. One off-voice spec becomes sixteen off-voice posts.
- **The human draft beats both:** keep a human on the highest-stakes pieces, and use Fable for volume underneath the spec.

> [!tip] What "tune the spec" means
> Every miss maps to a line in [[fable-voice-spec]]. A slop word slipped through, add it to the banned list. Wrong register, sharpen the routing in §3. A flat hook, add an example to the format templates. The spec is the thing that compounds, so fixing it once fixes every future post.
