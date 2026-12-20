# Sandbox return address review

This is a source patch only. Nothing in this folder runs during deployment. It was prepared against the sandbox-athlete-checkout branch, file backend/functions/athlete-test-checkout/index.ts, blob dd171c27c630072340286a13d2ef7e4ad326ddf7. That branch was 47 commits behind main at review.

The prior draft selected the public site as both its browser origin and its destination after either outcome. The patch restricts both to the existing private staging address, rejects other browser origins, and requires the fictional database URL before creating any client. The existing owner check, family ownership check, complimentary exclusion and test-key restriction are unchanged. A return to the profile page is never evidence of activation.

The patch applied to an exact offline copy. Static parsing confirmed that both destinations share the staging URL and the public domain is absent. No function was executed and no provider, checkout, account or database was changed.

Keep this proposal inactive. The old draft assumes an owner email and has no approved fictional buyer flow or verified server-side entitlement integration. Before any sandbox run, independently verify the intended Stripe sandbox, the private frontend revision, the eligible fictional buyer and server-side activation. The existing four complimentary profiles must stay free.
