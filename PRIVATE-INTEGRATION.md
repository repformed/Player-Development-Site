# Repformed private integration checks

This branch combines the private changes from #70 (e33e724) and #73 (8bccf47) in a disposable local checkout. Keep it separate from main. The application and fictional browser fixtures come from #70 with the quiz result update. The database files come from #73 with the paid calendar and paired release updates. These fixtures must stay outside the public release.

Install the project’s locked dependencies and Chromium, and run `bash verify-private.sh`. If Chromium is installed outside the standard Playwright path, set `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` to its executable.

The bridge uses separate browser contexts with fictional Auth data. The same in-memory PGlite database receives calls from all three contexts. Auth, role policies, the route from the package selector to the proposed weekly rule, and media signing are simulated. The lesson quiz start and submit, video completion, owner grade aggregation and draft calendar and eligibility functions use the project SQL. Only loopback requests can leave the browser fixture.

The integrated test checks blocked household reads, a video completion and a quiz submission whose first responses are lost after the write commits, a lower retake, a second quiz below 80%, sibling switching and reload, a passing retake, both Week 2 lessons, the result message, guardian progress and owner first-load grades. It expects ten attempts, one video completion and eight best grades across four fictional athletes.

No test connects to a hosted database or a payment service. The results cannot establish Cloudflare Access, hosted login, real policies, production functionality or physical Apple device behavior.

The optional second pass uses a headless Playwright WebKit browser with simulated phone and tablet settings. Install the project-matched WebKit browser, then use `REVIEW_WEBKIT=1 bash verify-private.sh`. The tests use actual keyboard input to start playback. The result is not physical Safari evidence.
