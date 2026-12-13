---
name: dashboard-design
description: Best practices for designing analytical dashboards — KPI/BI dashboards, executive reporting pages, monitoring screens, planning workspaces, and data exploration views. Covers choosing the right analytical scenario (monitoring/planning/reporting/exploration), structuring layout with info/control/logic groups, applying IBCS (International Business Communication Standard) rules for charts, tables, variances, and number formatting, and picking a coherent color palette. Use this skill whenever the user asks to design, build, critique, or improve a dashboard, scorecard, BI report, or data-viz page — in an artifact, a slide, a Figma-style mockup, or written guidance — even if they don't use the word "dashboard" (e.g. "KPI overview", "ops monitoring screen", "exec report", "business review deck"). Source: adapted from SAP's SAC Dashboard Design Guidelines.
---

# Dashboard Design

A practical framework for designing analytical dashboards that actually drive decisions, adapted from SAP's "Build Better Dashboards" guidelines (SAP Analytics Cloud design system) and the IBCS (International Business Communication Standard). The content is tool-agnostic — apply it whether you're building an HTML/React artifact, a slide, a Figma mock-up, or a BI tool page (Power BI, Tableau, Looker, SAC, etc.).

Use this skill as a checklist and reference at every stage: before laying anything out, while choosing chart types and colors, and when reviewing a finished dashboard.

## Core idea: the Insight Formula

**Insight = Information + Context**, and an insight is only valuable if it changes understanding or enables a decision/action. A dashboard that just displays numbers is decoration; a dashboard that reveals meaning is insight.

Before designing anything, answer three questions:

1. **Question framing** — Who is the audience, and what specific question(s) must this page answer? ("Are we on track for the quarter?" not "show me sales data.")
2. **Data quality** — Is the underlying data up to date, representative, and in consistent formats? Garbage in, garbage out: a fragmented or poorly modeled dataset won't produce reliable insight no matter how polished the chart is.
3. **Clear visualization** — Once purpose and data are sound, choose the visualization that makes the pattern, trend, or anomaly obvious at a glance — don't default to a table or a generic chart out of habit.

If the user's request is vague ("make me a dashboard for X"), it's worth clarifying the audience and the 1–3 key questions the page should answer before building — that framing drives every layout and chart decision below.

## Step 1 — Pick the analytical scenario

Every dashboard page should map to one dominant scenario. Mixing all four on one page is the most common design failure — pick the one that matches the primary question, and give secondary needs their own page/tab.

| Scenario | Core question | Time horizon | Typical content | Interactivity |
|---|---|---|---|---|
| **Monitoring** | What's happening right now? | Present | KPI tiles, thresholds/alerts, trend sparklines, anomaly indicators | Minimal — deep dives happen on a separate page |
| **Planning** | What could the future look like? | Future | Editable planning grids, assumption inputs (price, volume, inflation), version comparison (Actual/Plan/Forecast/Scenario A-B) | High — direct data entry and simulation |
| **Reporting** | What happened, and what does it mean? | Past | Structured storyline, high information density, standardized comparisons (Actual vs. PY/Plan), explicit variances (abs & %), management commentary | Low and deliberate — period switches or drill-through only, to preserve a stable reading flow |
| **Exploration** | What's the cause? | Past/present, open-ended | Linked analyses (a selection in one chart filters others), drill-down, flexible comparisons | High — this is the one scenario built for free-form digging |

Decision shortcut: real-time ops screens → Monitoring. Budget/forecast tools → Planning. Monthly/quarterly business reviews → Reporting. Root-cause/ad-hoc analysis tools → Exploration.

## Step 2 — Structure the layout with design patterns

Dashboards are built from three reusable layout patterns. Combine them top-down:

- **Info group (KPI row)** — Page-level summary stats: KPIs plus small supporting charts (simple bars, integrated variance bars). Placed at the top (or along the left) so the user gets the headline at first glance before drilling into detail. Keep it light — this is the "so what" row, not a second dashboard.
- **Control group (filter row)** — Page-level input controls (filters, time sliders, version selectors) that affect every widget on the page. Keep it visually distinct from content (e.g., collapsed row at the top) so users immediately recognize it's for input, not output.
- **Logic group** — A cluster of ≥2 widgets that together tell one story from different angles (e.g., revenue by region + revenue trend + revenue variance, all under one "Revenue" heading). Give each logic group its own title naming the shared topic.

**Filter scope, from broadest to narrowest** (match the filter's visual placement to its scope so users aren't surprised by what it affects):
1. *Story/page filter* — affects the entire page or app; put it in a persistent panel or the collapsed control-group row.
2. *Logic-group filter* — affects only the widgets inside one logic group; place it collapsed at the top of that group, or expanded on its left.
3. *Widget filter* — affects a single widget only; keep it visually attached to that widget.

## Step 3 — Apply IBCS rules for charts, tables, and numbers

These rules come from the International Business Communication Standard and make dashboards instantly legible to anyone familiar with the convention — use them by default for financial/performance reporting; they're optional but still a strong baseline for monitoring/exploration pages.

**General rules**
- The same element (metric, category, status) always looks the same and is always named the same way, everywhere in the dashboard.
- Time always runs left → right: yesterday is to the left of today; forecasts/future to the right. Time series belong on the x-axis.
- Green = good, red = bad. Don't repurpose these colors for anything else (e.g., don't use red as a brand accent on a financial dashboard).
- Use **fill pattern**, not just color, to distinguish data vintage — this also keeps charts colorblind- and print-safe:
  - Actual values → solid fill
  - Prior year/period → solid fill, reduced opacity
  - Forecast → hatched
  - Plan → outlined only

**Numbers & currency**
- Three-letter currency codes (EUR, USD, GBP, CHF) instead of symbols (€, $, £) — symbols get ambiguous once a report mixes currencies.
- Lowercase metric prefixes: k (thousand), m (million), b (billion).
- Thousands separator: a narrow space (`1 234`), not a comma, to avoid clashing with decimal conventions.
- Negative numbers use a leading minus (`-123`); positive numbers get no `+` unless they represent a variance.
- Dates in `YYYY-MM-DD` format (e.g., `2024-05-14`).

**Titles**
Structure every widget header as two lines: **"What"** (e.g., "Profit in mUSD, by product"), then **"When"** (e.g., "2024-Q1, Δ 2023-Q1"). Give each logic group its own title naming the shared topic (e.g., "Profit").

**Tables**
- Numbers and column headers are right-aligned.
- Totals/calculated rows are bold and sit at the bottom.
- Use gaps, not vertical rule lines, to separate columns — it reads as less cluttered.

**Variance charts** (comparing actual vs. a reference — prior year, plan, budget)
- Positive variances get an explicit `+`; negative get a `-`.
- Variance numbers in tables are colored by the defined variance color (not automatically green/red per sign — follow whatever variance-color convention the project has set).
- Prefer showing variance as its own labeled element (a delta label, an integrated variance bar, or a variance waterfall) rather than forcing the viewer to mentally subtract two bars.

**Stacked bar/column charts**
- Use for showing the composition of a total over time or at a point in time.
- Keep it legible: ideally ≤5–6 data series and ≤25 total structure elements. Beyond that, split into multiple charts or switch to small multiples.
- If relative share (not absolute size) is the point, use a 100%-stacked chart.
- Put the legend below the chart, centered — and only show a legend if it adds real value (e.g., skip it if there are only 1–2 series already labeled on the chart).

## Step 4 — Choose a color palette

Pick one palette per dashboard/app and apply it consistently — don't mix palettes across pages of the same story.

- **IBCS palette** — grayscale-forward with color reserved for meaning (actual/plan/forecast status, good/bad variance). Best when objective, fact-based communication is the priority (financial/performance reporting, regulated reporting).
- **Monochromatic/brand palette** (e.g., a single-hue blue scale) — balances standardization with visual appeal; a good default when the dashboard needs to feel polished and on-brand but doesn't require strict IBCS semantics.
- **Colorful/categorical palette** — distinct hues per category; best for monitoring or exploration dashboards with many unordered categories where quick visual differentiation matters more than restraint.

Rule of thumb: the more the dashboard is meant to be read as an authoritative financial/management report, the more restrained (IBCS) the palette should be; the more it's an exploratory or operational tool, the more a categorical palette earns its keep.

## Step 5 — Sanity-check performance and complexity

A beautifully designed dashboard that loads slowly fails its users. When reviewing or scoping a design:

- Don't show data that isn't needed — drop it from the page *and* from the underlying model/query, not just visually hide it.
- Aggregate before you calculate, and aggregate as early in the pipeline as possible — fewer rows means faster rendering.
- Reduce the number of "expensive" elements (large tables, many charts, heavy linked-analysis filters) shown together on one page; split dense pages into tabs instead.
- Every added filter or linked-analysis interaction is a tradeoff — powerful for users, but a performance cost. Add it when it earns its place, not by default.

## Suggested workflow for a new dashboard

Mirrors a lightweight "discover → design → develop" process:

1. **Discover** — Nail down the audience and the 1–3 questions the page must answer (see Insight Formula above). Note what data is actually available and its quality.
2. **Design**
   - Pick the dominant analytical scenario (Step 1).
   - Sketch a **low-fidelity** layout first: just boxes and labels for info group / control group / logic groups — no colors, no real styling. The goal is to validate structure and content, not polish.
   - Once structure is validated, build a **high-fidelity** version: real chart types, IBCS formatting, final color palette.
3. **Develop** — Implement, double-checking against Steps 3–5 (IBCS formatting, color palette consistency, performance) before calling it done.

## Quick review checklist

Before finishing any dashboard deliverable, confirm:

- [ ] The page has one clear dominant scenario (monitoring / planning / reporting / exploration) and one clear primary question
- [ ] There's a recognizable info group (KPIs), control group (filters), and logic groups (related widgets grouped and titled)
- [ ] Filters are placed at the scope they actually affect (story/page vs. group vs. widget)
- [ ] Widget titles follow "What" then "When"
- [ ] Time always flows left → right across every chart
- [ ] Good/bad uses green/red consistently, and only for that purpose
- [ ] Actual/Prior/Forecast/Plan are visually distinguished by fill pattern, not color alone
- [ ] Tables: right-aligned numbers, bold totals at the bottom, gaps instead of vertical rules
- [ ] One consistent color palette across the whole dashboard/story
- [ ] No unnecessary data, filters, or widgets bloating the page or its performance
