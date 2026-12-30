/** Calories eaten: behind a tap once there are targets, in the ring when there are none. */
export async function kcalEaten(page) {
  const pane = page.locator(".pane");
  if ((await pane.getAttribute("aria-expanded")) === "false") await pane.click();
  return (await page.locator(".totals .eaten").innerText()).trim();
}
