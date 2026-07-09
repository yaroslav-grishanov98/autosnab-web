# Pilot runbook

Use this 15-minute flow to prove the current v1 in a near-real process:

1. Prepare a catalog JSON from CSV:

```bash
npm run catalog:import -- data/catalog.sample.csv data/catalog.json
```

2. Run the vector backend and app against that catalog:

```bash
AUTOSNAB_CATALOG_PATH=data/catalog.json npm run vector:dev
AUTOSNAB_CATALOG_PATH=data/catalog.json npm run dev
```

3. Open the catalog UI and run 10-15 realistic queries:

- камчатский краб
- что есть из рыбы
- тунец
- кофе для бара
- томаты резаные
- салфетки
- молочка для сырников
- дешевый соус
- неточный артикул
- товар, которого точно нет в каталоге

4. For each bad result:

- click `Не то` on the wrong product;
- fill what was expected;
- add a short comment if the failure is obvious.

5. For a missing product:

- click `Не нашли товар?`;
- fill the expected product name;
- submit the request.

6. Review collected feedback:

```bash
npm run search:feedback
```

7. Promote confirmed failures into regression cases in `scripts/search_regression.mjs`.

8. Run the quality gate:

```bash
npm run search:regression
npm run lint
npm run build
```

Pilot success means:

- the catalog can be swapped without code changes;
- users can search, add to order, and report bad results;
- feedback is visible in `npm run search:feedback`;
- the next search improvement is tied to a concrete logged failure.
