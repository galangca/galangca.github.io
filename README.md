# Carl Michael Galang’s personal website

Open [index.html](index.html) to view the homepage. The site was redesigned with generative AI. The [previous design](archive/legacy-site/) is archived.

## Where to find things

| Area | Files and folders |
| --- | --- |
| Main pages | [Homepage and papers](index.html), [CV](cv.html), and [reading list](reading.html) |
| Site design | [Shared styles and dark mode](assets/css/site.css), [navigation](assets/js/nav.js), and [images](assets/images/) |
| Research tools | [Tools directory](tools/index.html), [scripts for the site](assets/js/), and [data](assets/data/) |
| Studies and prototypes | [Experiments](experiments/) and [design prototypes](prototype/) |
| Documents | [Public documents](documents/) and [editable sources](documents/source/) |
| Maintenance | [Python scripts](scripts/) and [GitHub Actions](.github/workflows/) |

Keep the existing root PDFs in place so older links continue to work. The search files also belong at the root, including `sitemap.xml`, `robots.txt`, and `googlebce983d8863e843d.html` for Search Console.

## Updating the CV

Replace **[Galang_CV.pdf](Galang_CV.pdf)** to update the download and embedded preview on [the CV page](cv.html).

The [Word workflow](.github/workflows/cv-pdf.yml) converts [the older Word document](documents/source/C.V.%20Carl%20Michael%20Galang.docx) to [C.V. Carl Michael Galang.pdf](C.V.%20Carl%20Michael%20Galang.pdf). Running it leaves the current CV unchanged.

## Local working files

Keep unpublished notes and drafts under `_local/`, grouped by project. Git ignores this folder, and GitHub Pages excludes it. Back up these files separately.

## Experiments and research tools

- [Workplace Evaluation Study](experiments/llm_resp.html) and [prior work](experiments/llm_resp_prior_work.html)
- [Rapport game demo](experiments/rapport-game/demo.html) links to each version of the jsPsych cooperative coding game and shows both scripts. The game is unlisted, uses `noindex`, and stores nothing online.
- [AI Adoption Evidence Garden](tools/ai-adoption-garden.html) maps 269 evidence-rated records and 396 links from `ai-first.company` (Paweł Szczęsny, CC BY 4.0). See [data provenance and licensing](tools/ai-adoption-garden-about.html).
- [ABDC Journal Quality Explorer](tools/ABDC_Explorer.html) is a standalone page with inline styles.
- [LLM Scale Finder](tools/llm-scales.html) uses [scales.js](assets/js/scales.js) to search [the scale catalogue](assets/data/llm-scales.json). See [the method](tools/llm-scales-method.html) and [workflow script](assets/data/llm-scales-workflow.js).

## Adding a paper

1. Copy an existing `<li>` in the appropriate list in [index.html](index.html) (`preprints`, `under-review`, `published`, or `in-prep`).
2. Set `data-tags` to one or more of `empathy`, `agency`, `human-ai`, `metascience`, or `other`, and update the matching `#tag` chips.

[The paper script](assets/js/papers.js) calculates publication and first-author counts from published papers. Research thread counts also include preprints and papers under review. The numbers in the HTML serve as fallbacks.

The [Scholar workflow](.github/workflows/scholar.yml) runs [update_scholar.py](scripts/update_scholar.py) every Monday to refresh the citation count and h-index in [scholar.json](assets/data/scholar.json). It requires the `SERPAPI_KEY` repository secret. You can also run it from the Actions tab.

## Adding a scale to the LLM Scale Finder

1. Copy an existing record in `scales` in [llm-scales.json](assets/data/llm-scales.json) and update `updated` at the top. Add validated translations to the original scale’s `adaptations` list.
2. Set `evidence` to `verified` if the scale meets the criteria. For `partial` or `unconfirmed` evidence, include a one-sentence `flag_reason`. Flagged scales stay hidden until visitors opt in.
3. Use the vocabulary in [check_scales.py](scripts/check_scales.py) for `constructs`.
4. Set `language` to the language used for validation. For scales without English validation, set `english` to `translation` (published but untested English wording), `none`, or `unknown`.
5. Run `python scripts/check_scales.py --resolve` to check for missing fields, duplicate IDs, and DOIs that fail to resolve.
