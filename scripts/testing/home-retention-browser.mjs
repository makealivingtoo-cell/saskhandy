// Mock-data browser smoke. Run after "pnpm exec vite build"; no production API or DB.
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { spawn } from "node:child_process";
import superjson from "superjson";

const origin = "http://127.0.0.1:4188";
const server = spawn(
  process.execPath,
  [
    "node_modules/vite/bin/vite.js",
    "preview",
    "--host",
    "127.0.0.1",
    "--port",
    "4188",
    "--strictPort",
  ],
  { stdio: "ignore" }
);
let browser;
const owner = {
  id: 11,
  name: "Test Homeowner",
  email: "owner@example.invalid",
  userType: "homeowner",
  role: "user",
  emailVerified: true,
};
const job = {
  id: 123,
  homeownerId: 11,
  title: "Repair the cabinet",
  description: "Repair cabinet door",
  status: "completed",
  category: "Carpentry",
  location: "Saskatoon",
  createdAt: new Date("2026-12-01"),
  updatedAt: new Date("2026-12-02"),
  selectedHandymanId: 9,
  selectedBidId: null,
  budgetMin: null,
  budgetMax: null,
};
const property = {
  id: 15,
  label: "My house",
  city: "Saskatoon",
  homeownerId: 11,
};
const task = {
  id: 21,
  title: "Replace furnace filter",
  dueDate: "2026-12-29",
  completed: false,
  propertyId: 15,
  homeownerId: 11,
};
const history = [
  {
    id: job.id,
    title: job.title,
    handymanId: 9,
    location: job.location,
    updatedAt: job.updatedAt,
  },
];
const pro = {
  id: 9,
  name: "Test Professional",
  serviceArea: "Saskatoon",
  identityStatus: "approved",
  saved: false,
  lastProject: history[0],
  canRequest: true,
  canBook: true,
};
let enabled = true;
let submitted;
function reply(name, input) {
  switch (name) {
    case "auth.me":
      return owner;
    case "myHome.status":
      return { enabled };
    case "myHome.overview":
      return enabled
        ? {
            enabled,
            properties: [property],
            maintenance: [task],
            saved: [],
            history,
            professionals: [pro],
          }
        : {
            enabled,
            properties: [],
            maintenance: [],
            saved: [],
            history: [],
            professionals: [],
          };
    case "myHome.isSaved":
      return { enabled, saved: false };
    case "jobs.getByHomeowner":
      return [job];
    case "jobs.priceGuidance":
      return null;
    case "jobs.create":
      submitted = input;
      return { jobId: 456 };
    case "messages.getInbox":
    case "notifications.getMine":
      return [];
    case "notifications.getUnreadCount":
      return 0;
    case "accountManagement.mine":
    case "appointments.mine":
    case "serviceWorkflows.recurring":
      return { enabled: false };
    default:
      throw new Error("Unmocked API: " + name);
  }
}
try {
  let ready = false;
  for (let i = 0; i < 40; i++) {
    try {
      if ((await fetch(origin)).ok) {
        ready = true;
        break;
      }
    } catch {}
    await new Promise(r => setTimeout(r, 250));
  }
  assert(ready, "Preview server must start");
  browser = await chromium.launch({
    headless: true,
    ...(process.env.CHROMIUM_PATH
      ? { executablePath: process.env.CHROMIUM_PATH }
      : {}),
  });
  for (const width of [390, 768, 1440]) {
    enabled = true;
    const context = await browser.newContext({
      viewport: { width, height: 900 },
    });
    const errors = [];
    await context.route("**/*", async route => {
      const url = new URL(route.request().url());
      if (url.origin !== origin) return route.abort();
      if (!url.pathname.startsWith("/api/trpc/")) return route.continue();
      const names = url.pathname.slice("/api/trpc/".length).split(",");
      const encoded =
        route.request().method() === "POST"
          ? route.request().postData()
          : url.searchParams.get("input");
      const payload = encoded ? JSON.parse(encoded) : {};
      const results = names.map((name, i) => ({
        result: {
          data: superjson.serialize(
            reply(
              name,
              payload[i] ? superjson.deserialize(payload[i]) : undefined
            )
          ),
        },
      }));
      return route.fulfill({ json: results });
    });
    const page = await context.newPage();
    page.on("pageerror", e => errors.push(e.message));
    await page.goto(origin + "/dashboard");
    await page.getByText("Test Professional", { exact: true }).waitFor();
    assert(
      await page
        .getByRole("link", { name: "Request again", exact: true })
        .isVisible()
    );
    await page.evaluate(() =>
      localStorage.setItem(
        "saskhandy-post-job-draft-v2:11",
        JSON.stringify({
          savedAt: Date.now(),
          title: "Unrelated public job",
          description: "Never share with a private professional.",
        })
      )
    );
    await page
      .getByRole("link", { name: "Request again", exact: true })
      .click();
    await page.getByText("Private request to Test Professional").waitFor();
    assert.equal(await page.locator("#title").inputValue(), "");
    await page.locator("#title").fill("New private work");
    await page.locator("#description").fill("New scope for this professional.");
    await page
      .getByText("Start a separate public request", { exact: true })
      .click();
    await page
      .getByText("What do you need help with?", { exact: true })
      .first()
      .waitFor();
    await page.getByText("I’ll fill in the details myself").click();
    assert.equal(
      await page.locator("#title").inputValue(),
      "Unrelated public job"
    );
    await page.goto(origin + "/my-home");
    await page.getByText("Replace furnace filter", { exact: true }).waitFor();
    assert(
      await page
        .getByRole("link", { name: "Request again", exact: true })
        .isVisible()
    );
    await page
      .locator("#maintenance")
      .getByRole("link", { name: "Request help", exact: true })
      .click();
    await page.locator("#title").waitFor();
    await page.waitForFunction(
      () => document.querySelector("#title")?.value === "Replace furnace filter"
    );
    assert.equal(await page.locator("#location").inputValue(), "Saskatoon");
    await page.goto(origin + "/post-job?professional=9");
    await page.getByText("Private request to Test Professional").waitFor();
    assert.equal(await page.locator("#title").inputValue(), "New private work");
    await page.getByRole("combobox").first().click();
    await page.getByRole("option", { name: "Carpentry", exact: true }).click();
    await page.locator("#location").fill("Saskatoon");
    await page.getByRole("button", { name: "Review job", exact: true }).click();
    await page
      .getByRole("button", { name: "Send private request", exact: true })
      .click();
    await page.waitForURL("**/dashboard");
    assert.equal(submitted.requestedHandymanId, 9);
    assert.equal(submitted.title, "New private work");
    assert.equal(submitted.description, "New scope for this professional.");
    assert.equal(errors.length, 0, errors.join("\n"));
    await page.goto(origin + "/dashboard");
    await page.getByText("Test Professional", { exact: true }).waitFor();
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1
      ),
      "Dashboard horizontal overflow at " + width
    );
    enabled = false;
    await page.reload();
    await page
      .getByRole("heading", { name: "Your jobs", exact: true })
      .waitFor();
    assert.equal(
      await page
        .getByRole("link", { name: "Request again", exact: true })
        .count(),
      0
    );
    assert.equal(
      await page.getByRole("link", { name: "My Home", exact: true }).count(),
      0
    );
    await context.close();
    console.log("Retention smoke passed at " + width + "px");
  }
  assert.equal(
    submitted.requestedHandymanId,
    9,
    "Mocked request must be private"
  );
} finally {
  await browser?.close();
  server.kill();
}
