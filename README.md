# CampusFest Growth Center

**Om Prakash Lenka** · Growth APM assignment · Challenge A, Attendee Growth · Bengaluru, 10 and 11 April 2027

* Live product: https://claude.ai/artifact/RGaEKwsa3FEY6WY3BXALwt (private until the owner shares it)
* Offline copy: `webapp/index.html` (open in Chrome)
* Strategy: `Om_Prakash_Lenka_Growth_Strategy.pdf` (3 slides)

## 1. Setup
| Way to run | Steps | AI analyst |
|---|---|---|
| Claude link | Sign in, open, allow Claude access when asked | Uses the viewer's Claude account |
| Local file | Open `webapp/index.html` | Click AI analyst, paste a free Gemini key |
| Local server | `cd webapp && GEMINI_API_KEY=... node server.js`, open localhost:8787 | Server key |
| Vercel | Deploy the `webapp` folder, set `GEMINI_API_KEY` (optional `GEMINI_MODEL`) | Server key |

The server proxy has only basic origin and rate checks, so use a free tier key and remove it after review.

## 2. Demo workflow
The assignment line "Demonstrate one complete workflow" ends blank in the PDF, so this is the one chosen: the week 3 pilot review (2027 workspace, 7 February).
1. Overview: projected 2,113 visitors against 2,753.
2. Diagnose: weak stages, pace and traffic against conversion.
3. Decide: Performance Social ₹309 per confirmed, above the ₹200 stop line. Create task, record decision.
4. Execute: the task sits on the board with owner and deadline.
5. Campaigns, Log results: add a day of results and watch metrics and verdicts update.
6. AI analyst: "Which campaign is underperforming and why?", then "Create a task to fix it", Confirm, then "What is the show up rate of first year students?" (data cannot answer).
Restore the start state from Data, Restore original data.

## 3. Data
* **Provided:** Attendee_Dataset_1.xlsx (synthetic CampusFest 2025). Kept unchanged as the "2025 actuals" workspace for chatbot testing. Sponsor data unused (Challenge B not chosen).
* **Simulated:** the 2027 pilot (6 campaigns, 374 registrations, 10 colleges, 30 captains, 12 tasks) comes from a seeded script. Every screen labels it. People, colleges and teammates other than Om are fictional.

Counting rules: identical source IDs count once; the selected date means end of day IST; latest registration status on or before that date; external people only; a visitor has an admitted AND verified check in; later records are never read.

2025 results: 3,625 identified, 2,800 registrants, 2,500 confirmed, **2,050 visitors** (1,925 confirmed + 125 walk ins), ₹2,74,000 spend, 725 attended both days. Duplicates removed: 2 daily, 4 history, 20 check ins.

| Campaign | Spend ₹ | Registrants | Visitors | ₹ per visitor |
|---|---|---|---|---|
| Ambassadors | 42,000 | 520 | 390 | 108 |
| Paid social | 93,000 | 680 | 340 | 274 |
| Creators | 59,000 | 350 | 175 | 337 |
| College partnerships | 31,000 | 450 | 385 | 81 |
| Referrals | 19,000 | 350 | 275 | 69 |
| Organic search | 14,000 | 250 | 195 | 72 |
| Community | 16,000 | 200 | 165 | 97 |

## 4. Research (sourced facts)
* Bengaluru Urban 1,106 colleges, Hyderabad 491, Pune 475, Jaipur 703 (AISHE 2021 22): https://www.freepressjournal.in/education/aishe-report-uttar-pradesh-leads-nation-in-college-density-maharashtra-and-karnataka-follow
* National enrolment 4.33 crore: https://education.gov.in/sites/upload_files/mhrd/files/statistics-new/AISHE%20Book_2021-22_4.pdf
* Karnataka average 433 students per college (search snippet only, page did not load): https://www.deccanherald.com/education/karnataka-continues-to-record-highest-college-density-in-india-past-5-years-aishe-report-4067791
* Mount Carmel fest footfall 10,000: https://www.inkl.com/news/bengaluru-campuses-abuzz-as-college-festivals-return-in-offline-mode-after-2-years
* IIIT Bangalore Synergy 2025, 2,400+ footfall: https://smestreet.in/education/iiit-bangalores-annual-techno-cultural-fest-synergy-shined-with-innovation-and-collaboration-10648517
* Free event median no show about 28%: https://pheedloop.com/blog/event-data-lab-report-5
* India Meta ads CPC ₹8 to 25: https://owlclaw.com/benchmarks/meta-ads-benchmarks-india
* WhatsApp India utility ₹0.115, marketing ₹0.8631 before GST: https://www.freepressjournal.in/tech/how-much-does-india-have-to-pay-for-whatsapp-messages-from-october-1
* Bengaluru April normal high 34.1°C: https://deccanherald.com/india/karnataka/bengaluru/at-37-2degc-mercury-hits-three-year-high-2962698 ; Pune and Delhi about 38°C: https://www.currentresults.com/Weather/India/temperature-april.php

## 5. Assumptions
| Driver | Base | Stretch |
|---|---|---|
| Budget | ₹3,00,000 | ₹4,50,000 |
| Squads: colleges × regs, attend, cost | 35 × 40, 78%, ₹2,500 each + ₹15,000 | 50 × 45, 78%, ₹2,800 + ₹20,000 |
| Captains: number × regs, attend, cost | 60 × 15, 72%, ₹80 per visitor + ₹300 each | 80 × 17, same unit costs |
| Referrals: ratio, attend, cost per visitor | 0.20, 75%, ₹75 | 0.28, 75%, ₹80 |
| Social: budget, cost per visitor, attend | ₹30,000, ₹300, 50% | ₹35,000, ₹240, 50% |
| Search + community: budget, cost per visitor, attend | ₹30,000, ₹85, 78% | ₹40,000, ₹90, 78% |
| Reminder lift (of confirmed), budget | 4 points, ₹20,000 | 7 points, ₹30,000 |
| Channel overlap, walk ins | 5%, 125 | 8%, 200 |

Also assumed: 12 week campaign from 18 January 2027; about 4.8 lakh city students (1,106 × 433, mixing two AISHE years); 2025 funnel ratios and weekly pacing repeat; team of about 4. Exam dates, holidays, venue and permissions are unverified. Gate capacity uses 300 scans per lane hour and a 1.5 buffer (assumption).

## 6. Calculations
* Gross volume = units × registrations per unit. Squad and captain registrants = gross × (1 − overlap). Visitors = gross × attend rate × (1 − overlap).
* Referrals = ratio × other channels' registrants; referral visitors = registrants × attend rate.
* Social and search visitors = budget ÷ cost per visitor × (1 − overlap). Variable captain cost uses visitors before overlap.
* Reminder visitors = confirmed × lift, capped at confirmed people not already attending.
* Identified = registrants ÷ proxy registration rate; sessions = identified ÷ proxy rate; reach = sessions ÷ proxy rate.

| Base channel | Registrants | Visitors | Cost ₹ | ₹ per visitor |
|---|---|---|---|---|
| Squads | 1,330 | 1,037 | 1,02,500 | 99 |
| Captains | 855 | 616 | 69,840 | 113 |
| Referrals | 561 | 421 | 33,215 | 79 |
| Show up | | 124 | 20,000 | 162 |
| Social | 190 | 95 | 30,000 | 316 |
| Search + community | 430 | 335 | 30,000 | 89 |
| Walk ins | | 125 | | |
| **Total** | **3,366** | **2,753** | budget lines 2,87,000 + 13,000 reserve | **109 on ₹3L** |

* Stretch: 6,100 identified, 5,266 registrants, 4,844 confirmed, **4,462 visitors**. Visitors: squads 1,615, captains 901, referrals 864, social 134, search 409, reminders 339, walk ins 200. Budget lines: 160k, 103k, 76k, 35k, 40k, 30k + 6k reserve.
* Bridge: 2,050 + 652 squads + 226 captains + 146 referrals + 124 show up − 420 social − 25 search = 2,753.
* Gate: 3,726 visits, 1,920 on the peak day, 337 in the peak hour, 3 lanes. Stretch 546 peak hour, 4 lanes.
* Sensitivity (base visitors): squad regs per college or colleges ±25% gives 2,429 to 3,077; referral ratio ±50% 2,532 to 2,973; overlap 0 to 15% 2,891 to 2,476.
* Holdout: control show rate 80.9%, 4 point lift, 30% held out, one sided 5%, 80% power: 2,576 confirmed (773 / 1,803). Base 3,096 detects about 3.7 points.
* Downside 1,363 if ignored; about 1,965 if remaining weeks revert to the 2025 mix at week 3 (needs about ₹2.4L, the amount left after the ₹60k pilot cap).

## 7. Prioritisation framework
Score = visitors × confidence ÷ (cost ÷ 10,000 + person weeks).
| Bet | Confidence | Person weeks | Score |
|---|---|---|---|
| Referrals | 0.70 | 5 | 35.4 |
| Squads | 0.60 | 16 | 23.7 |
| Captains | 0.65 | 12 | 21.1 |
| Show up | 0.50 | 4 | 10.3 |
| Social | 0.40 | 4 | 5.4 |

Confidence and effort are judgement. Across 3,125 combinations (confidence ±0.1, person weeks ±25%) the top three stay top three every time; squads and captains can swap. Search and community is a small always on line, outside the five bets.

Replanner: fills channels from cheapest cost per visitor, funds the show up test first, keeps a reserve, buys volume above base only for channels that passed their gate, and shrinks referrals and reminders with their feeders. ₹2L gives 2,016; ₹3L 2,758; ₹4.5L locked 3,317; without squads 1,922. It is a planning heuristic.

## 8. Product and AI analyst
Tabs: Overview (measure), Campaigns (create, edit, log results), Diagnose, Decide (verdicts, thresholds, gate, simulator, ranking), Execute (tasks, owners, deadlines, decisions), Plan 2027, Data (edit, import, export, undo, restore, change log).

The analyst has 7 tools: read app state, compare periods, segment attendance, query records, calculate, simulate budget, propose action. It gets a fresh snapshot on every question, shows its lookups, and writes only after Confirm. Rule verdicts and diagnosis are plain code; the language model explains and acts on them.

## 9. Tools, reuse and verification
* Tools and plans: Claude (Anthropic AI agent) did the analysis, code, slides and this README under direction. HTML, CSS and plain JavaScript; Node for model and build; Python (openpyxl, pandas) for data export and audit; Playwright with Chrome for tests and PDF. Gemini API for the optional non Claude route. SheetJS 0.18.5 from cdnjs for Excel import.
* Reused: provided dataset, SheetJS, standard formulas. App code was written for this assignment.
* Verified: engine totals match a separate pandas recomputation; 59 browser checks pass (edits persist, verdicts react, import, export, reset, mobile width, analyst tool loop and confirm flow).
* **Not verified:** the analyst browser tests used a mocked model. Answers from live Claude or Gemini have not been tested; try them in the published app before submitting. The Vercel deployment and cross device database sync were also not run.
* Owner review: Om should read and agree with the choices before submitting.

## 10. Known limitations
* 2025 data is synthetic and holds no randomised test, so drivers are associations.
* No demographics, revenue, feedback or ad creative data.
* All 2027 volumes are untested; pilot data is invented.
* No logins or roles. Changes save per viewer (browser, plus private database inside Claude); imports stay in one browser.
* Single event, two day model; the AI can still misread, so check its evidence panel.

## 11. Package contents and rebuild
`webapp/` product to run or deploy · `data/` original attendee file for chatbot testing · `source/` code, tests and data.
Rebuild: `cd source && node build/build.js` (writes `dist/index.html`). Model tests: `node tests/t_engine.js` (same for `t_model.js`, `t_rules.js`). Browser tests need Python Playwright with Chrome and SheetJS (`npm pack xlsx@0.18.5`, extract into `source/vendor/`): `python3 tests/interact.py`.
