# Private Football IQ access experiment

This follow-up to the proposed 030 gate runs only in disposable PGlite. It is outside the migration directory. It does not create grants or make a checkout, publish a quiz, grant a role, replace an app function or change an invited account.

The fictional project’s package selector checks publication and age but does not enforce a specific active athlete tier or the weekly prerequisite. Its separate showcase check is insufficient for the package route. The experimental policy requires an active family and athlete, an explicit matching tier, verified active enrollment, an eligible adult profile, viewer permission, an approved release, and the common Central time and best-grade gate. A missing tier fails closed.

The tier map uses package UUIDs. Renaming a package keeps the same access. A different package with an identical display name grants nothing. No real package IDs are seeded.

The test creates an empty database, supplies fictional rows and stubs the viewer and recording permission. It binds the package lesson list to the entry point used by the repository's existing quiz start, submit and video completion functions. It exercises the media decision separately. The progression test covers all 48 fictional slots across four tiers, the spring clock change, 79% and 80% attempts, and the end of week 24. The additional test covers the autumn change, lower retakes, interrupted submissions, sibling changes, tier mismatch, pause and missing athlete settings.

Run both tests with the installed project dependencies.

```sh
node_modules/.bin/vitest run src/paidIqProgression.test.ts src/paidIqAccess.test.ts --maxWorkers=1
```

Before hosted review, verify the deployment's package ID mappings, the full 48-slot curriculum, trusted activation and lapse handling, real role policies, every media and assignment path, and consistency with parent and owner progress. Do not route invited or complimentary profiles through the paid-only selector. Keep the payment provider and all production data separate.

The companion calendar proposal uses the same available lessons and activation window as the learner. Family visibility also requires the signed-in parent to own that athlete. Lesson numbering comes from stable curriculum slots, even if the title changes. Progress ignores attempts and video completions before activation or in the future. The checklist follows the latest available pair so it cannot advance to a nonexistent week 25. The test uses an in-memory substitute for the current caller. A hosted authorization test and the actual parent calendar integration remain outstanding.

Each week requires a complete, approved, age-eligible pair. Withdrawing either lesson or its quiz closes both slots and any later pair. The tests withdraw or change each of four slots in isolation and check the lesson list, media eligibility and parent calendar in every case. This proposal never changes hosted content.
