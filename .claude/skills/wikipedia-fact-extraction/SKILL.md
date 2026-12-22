---
name: wikipedia-fact-extraction
description: "Use when turning Wikipedia or Wikidata into checked facts, cards or questions at build time. Triggers: MediaWiki API, SPARQL, infobox parsing, question generation, trivia corpus, distractors, pageviews, on this day, answer leakage."
---

# Wikipedia fact extraction

## What this covers

Use when an app turns Wikipedia or Wikidata into checked facts, cards, or questions at build time. Carries the MediaWiki and Wikimedia API surface to build on (full-body extracts, parse wikitext, morelike search, page assessments, pageviews, on-this-day, distinguish hatnotes, Wikidata SPARQL), the rate-limit and User-Agent rules, a stdlib precision-first extraction pipeline (depth-counting infobox scanner as the verification oracle, protect-then-split sentence segmentation, lead-definition parsing, title-as-anaphora coreference, coordinator splitting, precision-tagged dates and numbers), question construction by answer type, distractor sourcing by answer type (morelike, typed siblings, distinguish confusables, numeric ratio bands, era-tiered dates), the cheapest-first reject funnel that keeps a wrong fact from shipping, and count-based difficulty. Triggers on Wikipedia parsing, MediaWiki API, Wikidata, SPARQL, infobox parsing, article extraction, fact extraction, fact triple, question generation, quiz from Wikipedia, trivia corpus, distractors, morelike, pageviews difficulty, on this day, answer leakage, "make better questions".

A method for turning Wikipedia (the MediaWiki API, the Wikimedia REST
API, and Wikidata) into facts a person can trust, and from those facts
into questions, cards, or entries. It draws on the long history of
Wikipedia-based question generation (Heilman and Smith 2010;
Seyler, Yahya, and Berberich 2015 and 2017; Du and Cardie 2018; Mitkov
and Ha; Susanti 2018; Stasaski and Hearst 2017; the WikiTrivia and
linkeddata-trivia open-source recipes) and the 2025-2026 Wikimedia API
surface. Measured building the offline corpus generator of Tidbits
Trivia, 2026.

This is the Wikipedia-specific companion to `content-corpus-derivation`,
which carries the general rules (the corpus is the filter, build-time not
runtime, an oracle source, overgenerate then rank, rank-window
distractors, leak stripping). Read that first; this skill is how those
rules land on Wikipedia.

## The one rule

**The corpus is the filter, not the fetch.** The open Wikipedia API is a
firehose of true-but-misleading, ambiguous, vandalized, and
out-of-context facts. Value comes from *rejecting* most of them. Every
stage below has an explicit drop-exit; a fact must survive all of them to
reach a person.

**Precision far above recall.** A wrong "fact" is far worse than a missed
one: it teaches the person something false and destroys trust. When in
doubt, drop the candidate. Three excellent questions from an article beat
twelve shaky ones.

**Build-time, not runtime.** Extraction is a corpus-build step. Clients
consume the published artifact (a SQLite file or JSON; see
`shared-data-plane-contract`) and never parse Wikipedia, so the method
can be as heavy as it needs to be: it runs once, offline, cached, and
every platform inherits the quality.

## Stack constraint

Write the extractor **stdlib-only** (`urllib`, `re`, `html`,
`unicodedata` in Python): no spaCy, NLTK, or transformers, and no
third-party dependencies. Everything here is achievable with rules,
regular expressions, and the Wikimedia APIs. That is a feature:
rule-based extraction is high-precision and auditable, which is the
trade a fact-bearing app wants.

---

## A. The API surface: six endpoints to build on

Every call sends a descriptive User-Agent with a real contact:

```
User-Agent: YourApp/1.0 (contact: you@example.com)
```

Wikimedia's User-Agent policy requires a real way to reach the app's
operator (an address or a project page); generic or missing agents are
throttled or blocked. Use the app's own contact, never a placeholder, in
anything that runs.

Add `&maxlag=5` to bulk requests, make requests serially (not in
parallel), back off exponentially on 429 and 503, and honor
`Retry-After`. Wikimedia began enforcing REST rate limits in 2026 (phase
1 in March, phase 2 in April), so **cache every response to disk** and
make a regeneration never re-hit the network for what it already has.

1. **`action=parse&prop=wikitext|parsetree|sections`**: the foundation.
   The only way to get the **infobox as structured key-to-value facts**
   and a real section table of contents. One title per call; cache hard.
   Core REST `/w/rest.php/v1/page/{title}` returns the same wikitext and
   the Wikidata id in one call, and is a fine alternative.
2. **`action=query&prop=extracts&explaintext=1&exsectionformat=wiki`**:
   **drop `exintro`** to get the FULL body as plain text split by
   `== headers ==`. This is the single biggest upgrade over "first
   sentence." Full-body extracts are *not* batchable (`exintro` is
   required for multiple titles), so fetch bodies one at a time and
   batch only intros, 20 per call.
3. **`list=search&srsearch=morelike:TITLE`**, with `hastemplate:"Infobox
   X"` and `deepcat:TOPIC`: distractors done right. `morelike:` returns
   semantically confusable same-domain entities (the best distractor
   source in the whole API); `hastemplate:` and `deepcat:` build
   type-matched candidate pools.
4. **`prop=pageassessments`** and
   **`/api/rest_v1/metrics/pageviews/per-article/.../user/...`**: quality
   and difficulty. Assessments give the FA/GA `class` and the
   `Top`/`High` `importance` (pick fact-dense, safe subjects); pageviews
   with `agent=user` tier easy against obscure and match distractor fame.
5. **`/api/rest_v1/feed/onthisday/{events|births|deaths}/{MM}/{DD}`**:
   turnkey date facts, pre-vetted notable items already linked to
   articles and extracts. `selected` is editor-curated (highest quality).
   The endpoint is marked experimental: pin and test its behavior.
6. **`{{distinguish}}` and `{{about}}` hatnotes** (from `prop=wikitext`,
   or the `hatnote` divs in `prop=text` HTML): editor-curated "things
   people mistake this for," the most plausible confusable distractors
   that exist.

Keep a **Wikidata SPARQL path** alongside for bounded famous domains:
triples give a single answer and typed distractors by construction. The
free-text pipeline below exists to make the prose path nearly as good.

---

## B. The extraction pipeline (stdlib, precision-first)

Order is load-bearing: the two most reliable sources (infobox, lead
definition) are mined first and become the **verification oracle** for
riskier body prose.

```
Stage 0  Fetch      action=parse&prop=wikitext (full) + full-body extracts. Cache both.
Stage 1  Infobox    depth-counting brace scanner -> {key: cleaned value}.   <- oracle
Stage 2  Clean      comments -> refs (record had_ref) -> templates -> links -> tags
                    -> entities -> pronunciation/IPA parens (DROP) -> superscripts
                    -> whitespace. KEEP the (1867-1934) life-dates paren;
                    DROP the (/ˈkjʊəri/) paren.
Stage 3  Segment    protect abbreviations/initials/decimals/acronyms -> split only on
                    a terminal followed by a capital -> restore. Tag each sentence
                    (index, from_lead, had_ref).
Stage 4  Define     copula / appositive definition on the LEAD sentence only ->
                    subject-is-title GATE -> parse paren (birth/death) ->
                    split type -> nationality + occupation facts.
Stage 5  Coref      leading pronoun / "The city" -> title; DROP if any pronoun or
                    deixis remains (mid-sentence "it/they/this" = non-title referent).
Stage 6  Relate     per surviving sentence, split on coordinators -> verb patterns
                    (won/founded/wrote/directed/discovered/located_in/capital_of...),
                    object-sanity GATE; date/number/superlative regexes, normalized.
Stage 7  Score+gate score each fact; infobox match is a GATE for numeric facts;
                    keep only confidence >= threshold; dedup (lead + infobox agree
                    = 1 fact, higher confidence).
Stage 8  Emit       (subject, relation, object, value_type, precision, confidence,
                    source_url). Precision drives the template: never ask for more
                    precision than was extracted.
```

### Technique notes (do not re-derive these)

- **The infobox needs a depth-counting scanner, not a regex.** Templates
  nest (`{{convert|{{...}}}}`) and `|` appears inside `[[a|b]]` links, so
  a `\{\{.*?\}\}` regex corrupts every value. Match braces by depth and
  split fields on `|` only at template depth 0 AND link depth 0. About 30
  lines; it is what `wikitextparser` does internally. The infobox is also
  the **oracle**: a prose `born 1867` that equals `infobox.born` is near
  certain; a mismatch DROPS the prose fact.
- **Sentence segmentation is protect-then-split** (the pySBD strategy).
  Do not write one perfect boundary regex. Replace every *non-terminal*
  period (abbreviations, `U.S.`, middle initials as in `Marie S. Curie`,
  decimals as in `3.14`) with a sentinel, split on the terminals that
  remain (requiring a capital, quote, or parenthesis after), then
  restore. The capital-follower lookahead is the biggest precision lever.
- **The title is a free anaphora anchor.** The page is about exactly one
  entity, so a clause whose subject is a pronoun or absent resolves to
  the title. That is the whole coreference trick, and the reason to DROP
  any sentence still carrying a *mid-sentence* pronoun: it refers to
  something introduced earlier.
- **Tag precision on every date and number.** `(1867-1934)` gives
  year-precision facts, not a fake ISO date. The precision tag chooses
  the template ("In what year...?" against "On what date...?"), so the
  app never asks for precision it did not extract.
- **Split clauses on coordinators before verb patterns.** "won the Nobel
  Prize in Physics in 1903 and the ... in Chemistry in 1911" must split
  on ` and ` first, or a non-greedy object swallows both.

---

## C. Question construction and answer type

Adopt **overgenerate, then rank** (Heilman and Smith 2010 nearly doubled
the acceptable-question yield with it): emit several candidate shapes
from each fact liberally, then keep the best by cheap proxies (a short
stem and a short answer, a clean question word, no residual pronoun or
negation, anchored on a superlative, an answer that is a proper noun,
date, or number).

**Answer type chooses the question word** (one table kills mismatched
questions): person, Who; date or year, When (or "In what year"); place,
Where; number, How many or How much; organization, work, or thing, What
or Which.

Favor **inference over recall**, which serves the person's learning
(`learning-orientation-design`): superlatives ("first," "largest,"
"only"), chronology ("which came first"), and relation triples ask for
more thinking than "name the definition."

---

## D. Distractors by answer type (the wrong-answer half)

The rule everywhere: **bucket by type, then select from a rank window of
2 to N: never the top 1, never random.** Too close (a synonym or alias of
the key) is also correct; too far (wrong type, unit, or magnitude) is
obviously wrong. Hard but fair lives in the band between.

- **Entities**: the primary pool comes from `morelike:ANSWER`
  (Wikipedia's own similarity graph) or same-`P31` or same-category
  siblings; rank by pageview or sitelink fame near the answer's, and
  reject any alias or redirect of the key. **`{{distinguish}}` hatnote
  targets are the best pick**: editor-curated confusables.
- **Dates and years**: era-tiered near-miss offsets (modern plus or minus
  1 to 5, ancient plus or minus 10 to 100), the same calendar precision,
  consistent decades, and never the exact median of the set.
- **Numbers**: multiplicative ratio bands straddling the truth (for
  example 0.4, 0.6, and 2.5 times), jittered, in a consistent format and
  the same unit, never all on one side.
- **Length and specificity parity**: distractors within about 1.3 times
  the key's length; distinguishing detail belongs in the stem, not the
  key (the "longest option is the answer" tell).

Tune difficulty by the distractors' **semantic-distance band**, not by
changing the fact. Match distractor fame to the answer's (pageviews) so
the item is not trivially eliminable.

---

## E. The reject funnel (cheapest first; the value is here)

A candidate dies at the first failing gate. In rough cost order:

1. **List, disambiguation, and meta pages**: titles matching
   `^(List|Index|Timeline|Glossary) of` or `(disambiguation)`;
   `{{disambiguation}}` or `__DISAMBIG__`; meta descriptions.
2. **Answer-alias leakage**: strip the answer and ALL its aliases (title,
   bare title, redirects, Wikidata labels), folded for case and
   punctuation, from the stem; reject if any distinctive (non-common)
   token survives (Seyler, ICTIR, section 3.2). In Tidbits Trivia this
   took leaked questions from 48% to 0%. Also reject if any distractor
   equals the key.
3. **Pronoun or deixis in the stem**: reject sentences with a residual
   mid-sentence `it/they/he/she/this/these/the former` after coreference.
4. **Hedges, NPOV, and words to watch**: reject `alleged`, `so-called`,
   `reportedly`, `arguably`, `notably`, `some say`; `{{citation needed}}`,
   `{{POV}}`, `{{disputed}}`; contested topics (sovereignty, the ethnicity
   or religion of individuals).
5. **Relative time and unanchored superlatives**: reject `currently`,
   `now`, `today`, `recently`, `as of`, and present-tense superlatives
   **unless** a year was captured and is stamped into the stem ("As of
   {year}..."). Pin time-varying facts.
6. **Ambiguity**: build "what is the X of Y?" only from single-valued
   properties (capital, birth year, director), where the subject and
   relation give exactly one object.
7. **Foreign script, math, and oversized text**: non-Latin scripts,
   LaTeX, and anything longer than about 320 characters.
8. **Verification**: a numeric prose fact must match the infobox (a gate,
   not a bonus); prefer the lead and `<ref>`-backed sentences; when prose
   and infobox disagree, trust the infobox and drop the prose fact.

---

## F. Difficulty (cheap, no machine learning)

Seyler's 2015 scalar: `difficulty ≈ popularity + selectivity +
coherence`, all from counts.

- **Popularity**: pageviews (`agent=user`) or the sitelink count of the
  answer, banded on a log scale.
- **Selectivity**: `1 / (number of entities sharing that relation
  value)`; a rare value is harder.
- **Coherence**: the overlap of the cue's and the answer's backlink or
  category sets; a famous answer becomes *hard* when paired with a
  low-coherence (surprising) cue.

Serve at about 60 to 70% predicted success (the flow channel) and bookend
with easy items. Never trust automatic difficulty blindly: humans agree
with ground truth only about 62.5% of the time (Seyler).

---

## G. Where it lands in an app

The shape that worked in Tidbits Trivia, 2026 (its paths are examples,
not requirements):

- **An extraction library** (there `tools/corpus/wiki_extract.py`)
  implements stages 1 to 8 and has a demo entry point that fetches a few
  real titles and prints the extracted facts. **Read that printout before
  regenerating the corpus**: observe, do not iterate blind.
- **A corpus generator** (there `tools/corpus/generate_corpus.py`) calls
  the library to add fact-based question shapes beside simpler ones; the
  Wikidata SPARQL path stays the structured source for bounded domains.
- **A binding question-quality rulebook** (there
  `docs/QUESTION-QUALITY.md`): the gates in the code must match it. Fix
  the doc first, then the feature, when they diverge.
- **Regeneration is build-time**: clients reload the published artifact;
  bump the corpus version the clients log, and re-sync any copy bundled
  into an app.
- **A live, on-device fallback** (there a Swift `TemplateEngine` working
  from summaries) mirrors only the *gates* (leakage, the reject funnel),
  never the heavy extraction.

## What good looks like

Before: "How is {X} best described?" with the article's own fuller
description as the key. After: "Marie Curie won this prize in both
Physics (1903) and Chemistry (1911). What field did the Physics prize
honor?" or "In what year was {redacted subject}, the {type}, founded?":
a verifiable single answer, type-matched confusable distractors, and a
form that reveals nothing.

## See also

- `content-corpus-derivation`: the general rules this skill applies to
  Wikipedia.
- `shared-data-plane-contract`: publishing the corpus once for every
  client.
- `evidence-gated-catalog-curation`: what a catalog you did not author
  may show or say.
- `third-party-revocation-resilience`: when an API you depend on changes
  its limits or terms.
