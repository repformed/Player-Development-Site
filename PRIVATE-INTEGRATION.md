# Repformed private integration checks

This branch combines the private changes from #70 (ccf62c9) and #73 (8bccf47) in a disposable local checkout. Keep it separate from main. The application and fictional browser fixtures come from #70 with the quiz result update. The database files come from #73 with the paid calendar and paired release updates. These fixtures must stay outside the public release.

Install the project’s locked dependencies and Chromium, and run `bash verify-private.sh`. If Chromium is installed outside the standard Playwright path, set `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` to its executable.

The bridge uses seven separate browser contexts for two parents, four athletes and an owner. One athlete takes quizzes in the app. The other three have seeded attempts, and each checks their own scores before and after reload. The same in-memory PGlite database receives their calls. It loads the project SQL for account roles, closing accounts, child readiness and family visibility. Authentication, the self-recording control, staff eligibility, the route from the package selector to the proposed weekly rule, and media signing are simulated. The lesson quiz start and submit, video completion, owner grade aggregation and draft calendar and eligibility functions use the project SQL. Only loopback requests can leave the browser fixture.

The integrated test checks both households, revoked athlete links, closing accounts, blocked household reads, a video completion and a quiz submission whose first responses are lost after the write commits, a lower retake, a second quiz below 80%, sibling switching and reload, a passing retake, both Week 2 lessons, the result message, guardian progress and owner first-load grades. It expects ten current attempts, one excluded perfect score from before the enrollment, one video completion and eight best grades across four fictional athletes.

The proposed grade query is internal and has no app grants. The bridge supplies stable resource IDs and lesson numbers to distinguish repeated titles. Existing hosted grade calls lack these fields. Use the existing account and visibility checks when reviewing the proposed integration. No query here should replace the invited or complimentary program by default.

If the checklist request fails, a parent can retry without seeing a false completion. If only one lesson of a new numbered pair arrives, the athlete can retry the read without submitting the quiz again.

Additional cases cover a 24-week parent history, keyboard operation, failing percentages that round to 80, renamed lessons, duplicate titles, save interruptions before and after commit and a failed progress refresh after a confirmed grade. The database fixture checks every pairing of the four tiers plus pending, paused and ended enrollments. These simulated states never contact a checkout service.

No test connects to a hosted database or a payment service. The results cannot establish Cloudflare Access, hosted login, real policies, production functionality or physical Apple device behavior.

The optional second pass uses a headless Playwright WebKit browser with simulated phone and tablet settings. Install the project-matched WebKit browser, then use `REVIEW_WEBKIT=1 bash verify-private.sh`. The tests use actual keyboard input to start playback. The result is not physical Safari evidence.

A separate local test runs the repository’s invitation, acceptance, removal and visibility functions with two fictional parents, four adult athletes and one owner. It commits all four links, closes and reopens the temporary database, and checks each role against every profile. It covers a superseded code, a consumed code, an attempted sibling claim, owner and unrelated parent restrictions, removal and relinking. The test supplies an identity fixture and removes the temporary database when it finishes. It cannot verify hosted login or change hosted links.
