# Waterfall deal terms: worked cases

Each CSV recomputes one deal term with plain Excel formulas, puts the engine's figures beside them, and shows the difference. Open any file in Excel: the formulas are live, so you can change an input in column B and watch the case recompute.

All seven files were opened in Excel through automation and recalculated. Results: no formula errors, dollar differences of $0.00000001 or less, and IRR differences of about 0.0000002%.

## The shared deal

Unless a file says otherwise, every case uses the same small deal, so the numbers can be checked by hand:

- $1,000,000 of equity, 10% GP co-invest
- One 8% IRR hurdle, then a 20% promote
- Annual periods, cash flows of (1,000,000), 60,000, 60,000, 60,000, 60,000 and 1,460,000
- Whole dollar truncation off

With every term off, the engine gives the same answers as the original model to the cent. `src/lib/waterfall-terms/__tests__/equivalence.test.ts` proves this on 11 deals, including Part G Cases 1 to 3.

## The terms

| File | Term | What it does | Result |
|---|---|---|---|
| term-1-irr-and-multiple.csv | 1. Multiple lookback | A step clears only when the LP has both the IRR hurdle and a minimum multiple (1.45x here). The stricter test wins. | LP $1,485,000, GP $215,000 |
| term-8-multiple-only.csv | 8. Multiple only hurdle | A step clears on the multiple alone (1.25x here). There is no IRR test. | LP $1,449,000, GP $251,000 |
| term-2-lp-first.csv | 2. LP first, then GP catch-up | The LP takes 100% of the cash until it earns 8%. Then the GP takes 100% until it has its capital plus 8%. Then the tiers continue. | LP $1,473,920.16, GP $226,079.84 |
| term-3-clawback.csv | 3. IRR lookback with clawback | At the final distribution, if the LP is short of a hurdle while the GP holds promote from above it, the GP returns promote to cover the shortfall. The return is capped at that promote, after an assumed tax rate (25% here). | Shortfall $70,544.18, promote held $33,768, clawback $25,326 |
| term-4-term-sheet-splits.csv | 4. Splits as the term sheet states them | An input mode only. A GP split converts exactly to a promote: (split − co-invest) ÷ (1 − co-invest). No math changes. | Round trips exactly |
| term-5-fund-catch-up.csv | 5. Fund style GP catch-up | After the LP's pref, the GP takes a set share of the cash until its promote equals a target share of the profit (20% here). | LP $1,404,000, GP $296,000; promote is 18% of profit (the 20% target × (1 − 10% co-invest)) |
| term-6-fees.csv | 6. Sponsor fees | Acquisition fee at closing (funded with the equity), asset management fee each period on contributed equity, disposition fee from the sale. Fees go to the GP before the waterfall. | Fees $99,000; LP $1,420,024.38, GP $289,975.62 |

The clawback case uses its own cash flows: (1,000,000), 50,000, 1,300,000, (600,000), 30,000 and 400,000. A refinance pays promote in year 2, then a capital call and a weak sale leave the LP short of 8%.

## How each file is laid out

- **Top block:** the inputs, in column B. Formulas refer to these cells.
- **Note:** one line on what the case shows.
- **Period table:** one row per year (period t is on row 14 + t). It shows the hurdle accounts, each step's LP and GP cash, and then the Excel totals, the engine's totals and the differences.
- **Check block:** XIRR for the LP and GP, multiples, and a reconciliation that LP plus GP cash equals the property cash flow.

`engine-figures.json` holds the engine's figures for every case. `src/lib/waterfall-terms/__tests__/worked.test.ts` locks the engine to them.

## Regenerate

From the project folder:

```
node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON docs/waterfall-terms/make-cases.mts
```

Then run the tests:

```
node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --test src/lib/waterfall-terms/__tests__/*.test.ts
```

## Where the code lives

- `src/lib/waterfall-terms/engine.ts`: the terms engine. With every term off it does the same arithmetic as `src/lib/waterfall/engine.ts`, which is unchanged.
- `src/lib/waterfall-terms/model.ts`: input checks, the page model and the CSV export.
