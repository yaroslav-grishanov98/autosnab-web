# Search QA loop

For a quick end-to-end pilot, use `docs/pilot-runbook.md` first.

Use this loop for text, voice, and photo search quality work:

1. Run the app with the vector backend:

```bash
npm run vector:dev
npm run dev
```

2. Test 15-30 real queries or photos.
3. In Langfuse, check:
   - `source`: `text`, `voice`, `image`, or `image-suggestion`;
   - `vision`: raw recognized text, mode, fallback, suggestions;
   - `vector.engine`: expected `minilm-l12-qdrant-cloud`;
   - `vector.queryUnderstanding`: Groq query, intent, category hint;
   - `semanticCategories`;
   - `resultReasons`;
   - action events: `open_favorite`, `add_to_favorites`, `add_to_favorite_list`, `open_add_to_order`, `add_to_cart`;
   - feedback events: `bad_result`, `expected_product_missing`.
4. Review local feedback fallback:

```bash
npm run search:feedback
```

5. For every confirmed bad result, add or update a case in `scripts/search_regression.mjs`.
6. Fix the smallest layer that explains the failure:
   - taxonomy terms/exclusions;
   - vision prompt;
   - Groq query-understanding prompt;
   - category guard;
   - RRF weights.
7. Run:

```bash
npm run search:regression
npm run lint
npm run build
```

Photo cases to cover:

- clear product packaging;
- dish photo with ingredients;
- bad/blurred photo;
- several products in one frame;
- Russian label;
- English label;
- flavor trap, for example strawberry tea vs real berries.
