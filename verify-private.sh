#!/bin/bash
# Run at the project root in an isolated review checkout with both private drafts.
set -eu
test -e ./backend/review/paid-iq-calendar.sql
test -e ./tests/quiz-week-result.spec.ts
test -e ./tests/isolated-week.spec.ts
node_modules/.bin/vitest run src/athleteLogin.test.ts src/fictionalGradeIdentity.test.ts src/fictionalCalendarIdentity.test.ts src/fictionalFamilyLink.test.ts src/lessonIdentity.test.ts src/paidIqAccess.test.ts src/paidIqProgression.test.ts --maxWorkers=1
node_modules/.bin/vite build --base=./
export DEMO_BASE_URL=http://127.0.0.1:5107
node_modules/.bin/vite preview --host 127.0.0.1 --port 5107 --strictPort &
pid=$!
trap 'kill "$pid" 2>/dev/null || true' EXIT
sleep 1
kill -0 "$pid"
node_modules/.bin/playwright test --workers=1 --reporter=list --trace off --config=isolated.config.ts 'roster-summary|resume-isolation|athlete-login|edge-private|calendar-consistency|isolated-week|grade-identity|quiz-save-recovery|quiz-week-result|private-journey|fictional-grades|lesson-video-recovery|parent-progress-retry'
if [ "${REVIEW_WEBKIT:-0}" = 1 ]; then
  node_modules/.bin/playwright test --workers=1 --reporter=list --trace off --config=isolated-webkit.config.ts 'roster-summary|resume-isolation|athlete-login|edge-private|calendar-consistency|isolated-week|grade-identity|quiz-save-recovery|quiz-week-result|private-journey|fictional-grades|lesson-video-recovery|parent-progress-retry'
fi
