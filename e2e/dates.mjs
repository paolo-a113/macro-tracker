// Picks a day in the app's own calendar, however far away: open the title, step through the years, tap month and day.
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export async function pickDay(calendar, date) {
  const [year, month] = date.split("-").map(Number);
  await calendar.locator(".cal-title").click();
  for (let i = 0; i < 30; i++) {
    const shown = Number((await calendar.locator(".cal-title").innerText()).trim());
    if (shown === year) break;
    await calendar.getByRole("button", { name: shown < year ? "Next year" : "Previous year" }).click();
  }
  await calendar.locator(".cal-months").getByRole("button", { name: MONTHS[month - 1], exact: true }).click();
  await calendar.locator(`.cal-days [data-date="${date}"]`).last().click();
}
export async function openDay(page, date) {
  await page.locator(".date-label").click();
  await pickDay(page.getByRole("dialog").locator(".calendar"), date);
  await page.getByRole("dialog").waitFor({ state: "detached" });
  await page.waitForTimeout(400);
}
