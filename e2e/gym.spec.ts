import { devices, type Page } from "@playwright/test";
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
    await open(page, "/desk/code?course=COA");
    await page.getByRole("link", { name: /\(A \+ B\) × \(C \+ D\), three-address/ }).click();
    await write(page, "ADD R1, A, B\nADD R2, C, D\nMUL X, R1, R2");
    await page.keyboard.press("ControlOrMeta+Enter");
    await expect(result(page)).toContainText("X = 45");
    await page.keyboard.press("ControlOrMeta+Shift+Enter");
    await expect(result(page)).toContainText("All tests pass");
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
  for (const path of ["/desk/code", "/desk/code/ai-astar", "/desk/code/sql-pumpday"]) {
    await open(page, path);
    await expect(page.getByRole("heading").first()).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), path).toBe(0);
  }
});
