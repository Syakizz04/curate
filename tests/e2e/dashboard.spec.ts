import { expect, test } from "@playwright/test";

test.describe("Curate Dashboard E2E", () => {
  test("completes onboarding, creates filtering rules, tests Decision Inspector, and reviews feedback suggestions", async ({
    page,
  }) => {
    await page.goto("/");

    // Verify local fallback banner when extension is not connected
    await expect(page.getByText(/Local Fallback Mode/)).toBeVisible();

    // Complete onboarding wizard with starter blocked phrase
    await page.getByRole("button", { name: "+ celebrity gossip" }).click();
    await page.getByRole("button", { name: "Save Starter Configuration" }).click();
    await expect(page.getByRole("heading", { name: "Overview" })).toBeVisible();

    // Navigate to Filtering Rules and inspect explainable decision
    await page.getByRole("button", { name: /Filtering Rules/ }).click();
    await expect(page.getByText("Decision Inspector (Live Rule Tester)")).toBeVisible();
    await expect(page.getByText(/HIDE/i)).toBeVisible();

    // Navigate to Feedback History and record two recurring unwanted posts
    await page.getByRole("button", { name: /Feedback History/ }).click();
    const titleInput = page.getByPlaceholder("Content title (for manual test feedback)");

    await titleInput.fill("Dropshipping hustle secrets part 1");
    await page.getByRole("button", { name: "Record Event" }).click();

    await titleInput.fill("Dropshipping hustle secrets part 2");
    await page.getByRole("button", { name: "Record Event" }).click();

    // Navigate to Suggested Rules, analyze feedback, and approve
    await page.getByRole("button", { name: /Suggested Rules/ }).click();
    await page.getByRole("button", { name: "Analyze Feedback Now" }).click();
    await expect(page.getByText("dropshipping hustle")).toBeVisible();

    await page.getByRole("button", { name: "Approve" }).first().click();
    await expect(page.getByText("Reviewed Suggestions")).toBeVisible();
  });
});
