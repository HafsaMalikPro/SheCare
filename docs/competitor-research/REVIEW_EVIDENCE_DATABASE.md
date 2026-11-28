# Review evidence database

Collected 25–26 Nov 2026. This file is the single source of truth for every complaint the other research docs cite.

## Evidence grades

| Grade | Meaning |
|---|---|
| **VERIFIED** | The page was fetched (HTTP 200) and the quote was copied verbatim from the fetched text. Quotes are kept short. |
| **LEAD** | The item appeared only in a web-search result summary. The underlying page was **not** read. It is **not** a confirmed user complaint, and SheCare work justified only by a LEAD is labelled as such. |
| **BLOCKED** | The source could not be read. No content from it is used. |

To protect the privacy of the people who wrote reviews, their names are deliberately left out. Reviews are identified by site, date and rating only.

## Access limitations (recorded, not worked around)

| Source | Result |
|---|---|
| Reddit (r/Periods, r/Perimenopause, and search) | **BLOCKED.** The fetch tool reports "unable to fetch from www.reddit.com", and web search returned no Reddit threads. No Reddit discussion is quoted or summarised anywhere in these docs. |
| Quora | **Not attempted successfully.** No Quora pages appeared in the results. No Quora content is used. |
| Google Play Store | No review pages fetched. Play Store items appear only as LEADs. |
| Mozilla Foundation, *Stardust privacy review* | **BLOCKED** (HTTP 403) |
| PMC article PMC9047811 | **BLOCKED** (reCAPTCHA interstitial) |
| Mumsnet thread "flo app being inaccurate" | **BLOCKED** (HTTP 403) |
| Fitbit community thread "Lost all menstrual health data" | **BLOCKED** (301 redirect to a different host; not followed) |

## VERIFIED evidence

| ID | Competitor | Theme | Source (URL) | Date / rating | Verbatim excerpt |
|---|---|---|---|---|---|
| E-01 | Flo | Privacy: health data shared with third parties | https://www.ftc.gov/news-events/news/press-releases/2021/01/developer-popular-womens-fertility-tracking-app-settles-ftc-allegations-it-misled-consumers-about | FTC press release, 13 Jan 2021 | "Flo disclosed sensitive health information, such as the fact of a user's pregnancy, to third parties" |
| E-02 | Flo | Privacy: broken promise | same as E-01 | same | "Flo promised to keep users' health data private and only use it to provide the app's services to users." |
| E-03 | Flo | Privacy: user reaction | same as E-01 | same | "which prompted hundreds of complaints from the app's users." |
| E-04 | Stardust | Privacy: identifiers shared with analytics | https://techcrunch.com/2022/06/27/stardust-period-tracker-phone-number/ | TechCrunch, 27 Jun 2022 (updated 30 Jun) | "Stardust will periodically share the user's phone number with a third-party analytics service called Mixpanel." |
| E-05 | Stardust | Trust: encryption claims changed | same as E-04 | same | "the company quietly changed its privacy policy again to remove mentions of end-to-end encryption" |
| E-06 | Stardust | (Context) no health data was seen in that traffic | same as E-04 | same | "During the network traffic analysis, TechCrunch saw no health data shared with Mixpanel." |
| E-07 | Clue | Monetization: premium pop-ups | https://apps.apple.com/us/app/clue-period-cycle-tracker/id657189652 | App Store review, 07/01/2024 (the page shows no per-review stars) | "It can be annoying how often you get pop-ups about going premium if you're using the free version" |
| E-08 | Clue | Feature removed | same as E-07 | same review | "Birth control seems to be gone entirely!" |
| E-09 | Clue | Prediction accuracy (pregnancy/breastfeeding cycles) | same as E-07 | App Store review, 08/31/2025 | "the app is not very good at predicting when my next period will be" |
| E-10 | Clue | Prediction accuracy | same as E-07 | App Store review, 07/13/2021 | "clue would be wildly off and I would have an extremely heavy flow the first day" |
| E-11 | Flo | Subscription price | https://www.trustpilot.com/review/flo.health?page=6 | Trustpilot, 1★, 22 Aug 2026 | "Originally Flo had said the subscription would be around 3$ a month" |
| E-12 | Flo | Billing: charged after cancelling | same as E-11 | Trustpilot, 1★, 30 Jul 2026 | "two weeks after I had cancelled and deleted the app I got charged more than $50" |
| E-13 | Flo | Billing: unclear subscription | same as E-11 | Trustpilot, 1★, 10 Aug 2026 | "I don't recall signing up for a subscription and can't find any subscription on my iphone, emails or app." |
| E-14 | Flo | Pregnancy tracking: cannot record | same as E-11 | Trustpilot, 1★, 8 Aug 2026 | "I want to upload my pregnancy test results it's not allowing me" |
| E-15 | Flo | Monetization: paying for basic info | same as E-11 | Trustpilot, 2★, 19 Aug 2026 | "I do not like trying to charge a subscription for information you can just get on Google." |

Context recorded with E-07 to E-10: the Clue listing showed an overall rating of 4.8 from 409K ratings when it was fetched. With E-11 to E-15: Flo's Trustpilot TrustScore was 3.8 from 4,269 reviews. These are page-level figures, not SheCare research findings. A handful of negative reviews does not show how common a problem is.

## LEADs (search summaries only; not confirmed)

| ID | Competitor | Theme | Where the summary pointed | What the summary claimed |
|---|---|---|---|---|
| L-01 | Clue | Free features moved behind a paywall; full-screen paywall when opening the app | apps.apple.com/…/id657189652 (other storefronts) | Reviewers said analytics and cycle-phase descriptions became paid |
| L-02 | Clue | Reminders removed, then promised back | apps.apple.com/…/id657189652 | Developer replies said reminders were being reintroduced |
| L-03 | Fitbit (Google) | Menstrual data disappeared after an app update | community.fitbit.com/t5/Menstrual-Health-Tracking/Lost-all-menstrual-health-data/… | Users lost period history. Fitbit said most data would be restored |
| L-04 | "Period Tracker" (GP Apps) | Years of dates lost after an update or phone change | third-party review aggregator | Some iOS users reported no recovery |
| L-05 | Flo | Predictions wrong with irregular cycles or PCOS | Mumsnet (BLOCKED); arno.uvt.nl thesis | The summary paraphrased a Mumsnet user who said predictions were "12 days out" |
| L-06 | Ovia | Confusing estimated period days with logged ones | oviahealth.com help page | Ovia's help page shows logged days as red droplets and projected days as gray. This is a design note, not a complaint |
| L-07 | Natural Cycles | Unintended pregnancies; regulatory complaints (2018) | techcrunch.com/2018/01/17/… ; jmir.org/2023/1/e47131 | A Swedish hospital report; the regulator reported about 50 complaints |
| L-08 | Flo | Pregnancy and premium prompts after a miscarriage; data lost after starting a trial | uk.trustpilot.com/review/flo.health?page=8 | A single anecdote. Not fetched |
| L-09 | General | Exporting data to switch apps is hard or paywalled | low-quality SEO pages | Unreliable. Not used to justify any work |
| L-10 | Menopause trackers | Few reviews; some apps work local-only | App Store listings | Market note, not complaints |
