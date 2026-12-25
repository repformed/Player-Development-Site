import { test, expect } from "@playwright/test";
import { groupedFixture, groupedState } from "./groupedReviewFixture";
for (const remaining of [2, 1, 0])
  test(`Elite shows ${remaining} monthly reviews independently of free storage`, async ({
    context,
    page,
  }) => {
    await groupedFixture(context, groupedState());
    await page.route("**/rest/v1/rpc/athlete_video_state*", (route) =>
      route.fulfill({
        json: {
          grouped_reviews_ready: true,
          can_submit: true,
          adult_only: false,
          remaining_slots: 3,
          storage_limit: 6,
          monthly_remaining: remaining,
          service_tracking: true,
          services: [],
          groups: [],
          reviews: [],
        },
      }),
    );
    await page.goto("./?source=app#workspace");
    await page.getByText("Upload recording", { exact: true }).click();
    await expect(
      page.getByText(`${remaining} of 2 reviews available`).first(),
    ).toBeVisible();
    const start = page.getByRole("button", {
      name: "Prepare a review",
      exact: true,
    });
    if (remaining) await expect(start).toBeEnabled();
    else await expect(start).toHaveCount(0);
  });
