import AxeBuilder from "@axe-core/playwright";
import { devices, type Page } from "@playwright/test";
import { DAA } from "../src/gym/trace/daa";
import { asks, Dice } from "../src/gym/trace/kit";
import { expect, test, waitForLaunch } from "./fixtures";

// The coding gym (docs/gym.md): the engines run for real, in their workers.

const open = async (page: Page, path: string) => {
  await page.goto(path);
  await waitForLaunch(page);
};
const editor = (page: Page) => page.getByRole("textbox", { name: "Your code" });
const result = (page: Page) => page.getByRole("status", { name: "Result" });
const write = async (page: Page, code: string) => {
  await editor(page).click();
  await page.keyboard.press("ControlOrMeta+A");
  await page.keyboard.insertText(code);
};
const GCD = (body: string) => `#include <stdio.h>
int gcd(int a, int b) {
${body}
}
int main() {
  int a, b;
  scanf("%d %d", &a, &b);
  printf("%d\\n", gcd(a, b));
  return 0;
}`;

test("a C program goes from wrong to solved, and stays solved", async ({ signedIn: page }) => {
  await open(page, "/desk/code");
  await page.getByRole("link", { name: /GCD by Euclid/ }).click();
  await write(page, GCD("  return b ? gcd(b, a % b) : a"));
  await page.getByRole("button", { name: "Check" }).click();
  await expect(result(page)).toContainText("It stopped with an error");
  await expect(result(page).getByRole("button", { name: /^Line \d/ })).toBeVisible();

  await write(page, GCD("  return b ? gcd(b, a % b) : a;"));
  await page.getByRole("button", { name: "Run" }).click();
  await expect(result(page)).toContainText("12");
  await page.getByRole("button", { name: "Check" }).click();
  await expect(result(page)).toContainText("All tests pass");

  await page.reload();
  await waitForLaunch(page);
  await expect(editor(page)).toContainText("gcd(b, a % b) : a;");
  await page.getByRole("link", { name: "Back to the problems" }).click();
  await expect(page.getByText("1/45")).toBeVisible();
  await expect(page.getByRole("link", { name: /GCD by Euclid/ }).getByRole("img", { name: "Solved", exact: true })).toBeVisible();
});

test("hints come one at a time, and the answer shows whenever it is asked for", async ({ signedIn: page }) => {
  await open(page, "/desk/code/daa-gcd");
  await page.getByRole("button", { name: "Show the answer" }).click();
  await expect(page.getByLabel("The answer")).toContainText("return gcd(b, a % b);");
  await page.getByRole("button", { name: "Hide the answer" }).click();
  await expect(page.getByLabel("The answer")).toBeHidden();
  await page.getByRole("button", { name: /Give me a hint/ }).click();
  await expect(page.getByText("gcd(a, 0) is a.")).toBeVisible();
  await page.getByRole("button", { name: /Next hint/ }).click();
  await expect(page.getByRole("button", { name: /hint/ })).toBeHidden();
});

test("a program that never ends can be stopped", async ({ signedIn: page }) => {
  await open(page, "/desk/code/daa-gcd");
  await write(page, GCD("  while (1) ;\n  return 0;"));
  await page.getByRole("button", { name: "Run" }).click();
  await page.getByRole("button", { name: "Stop" }).click();
  await expect(result(page)).toContainText("Stopped");
  await write(page, GCD("  return 12;"));
  await page.getByRole("button", { name: "Run" }).click();
  await expect(result(page)).toContainText("12");
});

test("SQL runs on real tables", async ({ signedIn: page }) => {
  test.slow();
  await open(page, "/desk/code/sql-null");
  await page.getByRole("button", { name: "See the rows" }).click();
  await expect(page.getByRole("group", { name: "emp" })).toContainText("Chetan", { timeout: 20_000 });
  await write(page, "SELECT ename FROM emp WHERE dno = NULL;");
  await page.getByRole("button", { name: "Check" }).click();
  await expect(result(page)).toContainText("Your result has no rows, and it should have 1", { timeout: 20_000 });
  await write(page, "SELECT ename FROM emp WHERE dno IS NULL;");
  await page.getByRole("button", { name: "Check" }).click();
  await expect(result(page)).toContainText("All tests pass");
});

test("Python runs", async ({ signedIn: page }) => {
  test.slow();
  await open(page, "/desk/code/ai-bayes");
  await write(page, "d, p, q = map(float, input().split())\nprint(f'{d * p / (d * p + (1 - d) * q):.4f}')");
  await page.getByRole("button", { name: "Check" }).click();
  await expect(result(page)).toContainText("All tests pass", { timeout: 30_000 });
});

test("a sheet worked by hand is marked step by step, and stays solved", async ({ signedIn: page }) => {
  await page.evaluate(() => localStorage.setItem("acadkit:gym-hand:daa-bsearch", JSON.stringify({ seed: 7, typed: {}, shown: [] })));
  await open(page, "/desk/code?by=hand");
  await page.getByRole("link", { name: /^Not solved Binary search/ }).click();
  const answers = asks(DAA.find((x) => x.id === "daa-bsearch")!.make(new Dice(7)));
  const cells = page.locator("[data-sheet]").locator("input, select");
  await expect(cells).toHaveCount(answers.length);

  await cells.first().fill("99");
  await expect(page.getByRole("img", { name: "Wrong" })).toBeHidden();
  await cells.first().press("Enter");
  await expect(page.getByRole("img", { name: "Wrong" })).toBeVisible();
  await expect(cells.nth(1)).toBeFocused();
  for (const [i, { ask }] of answers.entries()) {
    if (ask.options) await cells.nth(i).selectOption(ask.want);
    else await cells.nth(i).fill(ask.want);
  }
  await cells.last().press("Enter");
  await expect(page.getByRole("status")).toContainText("All right");

  await page.reload();
  await waitForLaunch(page);
  await expect(cells.first()).toHaveValue(answers[0].ask.want);
  await page.getByRole("link", { name: "Back to the sheets" }).click();
  await expect(page.getByRole("link", { name: /^Solved Binary search/ })).toBeVisible();
  await expect(page.getByText("1/23")).toBeVisible();
});

test("a step can be shown, and new numbers start again", async ({ signedIn: page }) => {
  await open(page, "/desk/code?course=PS");
  await expect(page.getByRole("button", { name: "Write programs" })).toBeHidden();
  await page.getByRole("link", { name: /Three machines|three machines/ }).click();
  const question = page.getByRole("region", { name: "The question" });
  const first = await question.innerText();
  await page.getByRole("button", { name: "Show this step" }).click();
  await expect(page.getByRole("status")).toContainText("4/13");
  await expect.poll(async () => {
    await page.getByRole("button", { name: "New numbers" }).click();
    return question.innerText();
  }).not.toBe(first);
  await expect(page.getByRole("status")).toContainText("Each box is marked when you leave it");
});

const SWAP = `#include <stdio.h>
void swap(int x[], int i, int j) {
  int t = x[i];
  x[i] = x[j];
  x[j] = t;
}
int main() {
  int a[3] = {5, 8, 2};
  swap(a, 0, 2);
  printf("%d", a[0]);
  return 0;
}`;

test("a C program can be stepped through", async ({ signedIn: page }) => {
  await open(page, "/desk/code/daa-gcd");
  await write(page, SWAP);
  await page.getByRole("button", { name: "Step through" }).click();
  const slider = page.getByRole("slider", { name: "Step" });
  await expect(slider).toHaveAttribute("max", "8");
  await expect(page.getByText("Line 8 is next")).toBeVisible();
  await slider.fill("4");
  await expect(page.getByText("Line 5 is next")).toBeVisible();
  const call = page.getByRole("region", { name: "swap(x, 0, 2)" });
  await expect(call.getByRole("group", { name: "x" })).toContainText("282");
  await expect(page.locator(".cm-next")).toHaveText("  x[j] = t;");
  await page.getByRole("button", { name: "One step on" }).click();
  await expect(call.getByRole("group", { name: "x" })).toContainText("285");
  await page.getByRole("button", { name: "Last step" }).click();
  await expect(page.getByText("The program has ended")).toBeVisible();
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes[0].target.join(" ")}`)).toEqual([]);

  // Changing the code drops the steps, which were of the old one.
  await write(page, SWAP.replace("5, 8", "6, 8"));
  await expect(slider).toBeHidden();
});

test("a mistake is shown at the step where it stops, and Play runs to it", async ({ signedIn: page }) => {
  await open(page, "/desk/code/daa-gcd");
  await write(page, "#include <stdio.h>\nint main() {\n  int a[2] = {1, 2};\n  a[2] = 3;\n  return 0;\n}");
  await page.getByRole("button", { name: "Step through" }).click();
  await page.getByRole("button", { name: "Play" }).click();
  await expect(page.getByText("Line 4 stops it")).toBeVisible();
  await expect(page.getByText(/is outside the array, which has 2 places/)).toBeVisible();
});

test("a Python program can be stepped through", async ({ signedIn: page }) => {
  test.slow();
  await open(page, "/desk/code/ai-bayes");
  await write(page, "def add(n, t):\n    t.append(n)\n    return len(t)\nt = []\nadd(4, t)");
  await page.getByRole("button", { name: "Step through" }).click();
  await expect(page.getByText("Line 1 is next")).toBeVisible({ timeout: 30_000 });
  await page.getByRole("button", { name: "Last step" }).click();
  await expect(page.getByText("add(4, t) gave 1")).toBeVisible();
  await expect(page.getByRole("region", { name: "Step by step" }).or(page.getByRole("region", { name: "Result" })).getByRole("group", { name: "t" })).toContainText("4");
});

test.describe("on a laptop", () => {
  const laptop = devices["Desktop Chrome"];
  test.use({
    viewport: laptop.viewport,
    isMobile: false,
    hasTouch: false,
    // Safari's runs (playwright.mac.config.ts) keep their own.
    userAgent: async ({ browserName, userAgent }, provide) => provide(browserName === "chromium" ? laptop.userAgent : userAgent),
  });

  test("the keyboard runs and checks", async ({ signedIn: page }) => {
    test.slow();
    await open(page, "/desk/code?course=DIP");
    await page.getByRole("link", { name: /Euclidean, D4 and D8 distances/ }).click();
    await write(page, "x, y, s, t = map(int, input().split())\na, b = abs(x - s), abs(y - t)\nprint((a * a + b * b) ** 0.5, a + b, max(a, b))");
    await page.keyboard.press("ControlOrMeta+Enter");
    await expect(result(page)).toContainText("4.2426", { timeout: 30_000 });
    await page.keyboard.press("ControlOrMeta+Shift+Enter");
    await expect(result(page)).toContainText("All tests pass");
  });

  test("the arrow keys step through a program, beside the editor", async ({ signedIn: page }) => {
    await open(page, "/desk/code/daa-gcd");
    await write(page, SWAP);
    await page.getByRole("button", { name: "Step through" }).click();
    const steps = page.getByRole("region", { name: "Step by step" });
    await expect(steps.getByRole("slider", { name: "Step" })).toBeFocused();
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowRight");
    await expect(steps).toContainText("Line 3 is next");
    await expect(steps.getByRole("region", { name: "swap(x, 0, 2)" })).toBeVisible();
    await steps.getByRole("button", { name: "Stop stepping" }).click();
    await expect(steps).toBeHidden();
    await expect(page.locator(".cm-next")).toHaveCount(0);
  });

  test("Start over brings the first code back, and undo brings mine", async ({ signedIn: page }) => {
    await open(page, "/desk/code/daa-gcd");
    await write(page, GCD("  return 12;"));
    await page.getByRole("button", { name: "Start over" }).click();
    await expect(editor(page)).not.toContainText("return 12;");
    await editor(page).click();
    await page.keyboard.press("ControlOrMeta+Z");
    await expect(editor(page)).toContainText("return 12;");
  });
});

test("offline before its first use, it says so and the rest of the app stays", async ({ signedIn: page, context }) => {
  await open(page, "/desk/priorities");
  await expect(page.getByRole("heading", { name: "Desk" })).toBeVisible();
  await context.setOffline(true);
  await page.getByRole("tab", { name: "Code" }).click();
  await expect(page.getByText("It needs the internet the first time you open it.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Desk" })).toBeVisible();
  await context.setOffline(false);
});

test("the page fits a phone", async ({ signedIn: page }) => {
  for (const path of ["/desk/code", "/desk/code/ai-astar", "/desk/code/sql-pumpday", "/desk/code?by=hand", "/desk/code/hand/daa-01knap", "/desk/code/hand/ps-anova2"]) {
    await open(page, path);
    await expect(page.getByRole("heading").first()).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), path).toBe(0);
  }
});
