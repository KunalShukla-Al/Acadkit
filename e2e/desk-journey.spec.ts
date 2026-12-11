import { NOW, expect, signIn, test, waitForLaunch } from "./fixtures";

// The Study Desk gate's automated half: one account on a phone and a Mac-sized window at once,
// sharing this worker's mock data. What one device saves, the other shows. The real iPhone and Mac
// half is in docs/device-checks.md.

const tickFor = (name: string) => ({ name: new RegExp(`^(Tick|Untick): ${name}$`) });

test("progress made on the phone shows on the Mac, and back", async ({ signedIn: phone, browser, extraHTTPHeaders }) => {
  const macContext = await browser.newContext({
    baseURL: "http://localhost:5173",
    viewport: { width: 1280, height: 860 },
    timezoneId: "Asia/Kolkata",
    locale: "en-IN",
    serviceWorkers: "block",
    extraHTTPHeaders,
  });
  const mac = await macContext.newPage();
  await mac.clock.setFixedTime(NOW);
  await signIn(mac);

  // Phone: tick a task, get an MCQ wrong, mark a written question attempted.
  await phone.goto("/desk");
  await phone.getByRole("button", tickFor("Two Gantt charts: FCFS and Round Robin")).click();
  await expect(phone.getByText("1/2 done")).toBeVisible();
  await phone.goto("/desk/practice");
  await phone.getByRole("button", { name: /^C\s*Round robin/ }).click();
  await expect(phone.getByRole("button", { name: "To revise" })).toHaveAttribute("aria-pressed", "true");
  await phone.goto("/desk/practice?part=B");
  await phone.getByRole("button", { name: "Mark attempted" }).click();
  await expect(phone.getByRole("button", { name: "Attempted" })).toHaveAttribute("aria-pressed", "true");

  // Mac: all three are there.
  await mac.goto("/desk");
  await waitForLaunch(mac);
  await expect(mac.getByRole("button", tickFor("Two Gantt charts: FCFS and Round Robin"))).toHaveAttribute("aria-pressed", "true");
  await mac.goto("/desk/practice");
  await expect(mac.getByRole("button", { name: /^C\s*Round robin/ })).toHaveAttribute("aria-pressed", "true");
  await expect(mac.getByRole("button", { name: "To revise" })).toHaveAttribute("aria-pressed", "true");
  await mac.goto("/desk/practice?part=B");
  await expect(mac.getByRole("button", { name: "Attempted" })).toHaveAttribute("aria-pressed", "true");

  // Mac: untick the task. Phone: it's open again.
  await mac.goto("/desk");
  await mac.getByRole("button", tickFor("Two Gantt charts: FCFS and Round Robin")).click();
  await expect(mac.getByText("0/2 done")).toBeVisible();
  await phone.goto("/desk");
  await waitForLaunch(phone);
  await expect(phone.getByRole("button", tickFor("Two Gantt charts: FCFS and Round Robin"))).toHaveAttribute("aria-pressed", "false");

  await macContext.close();
});
