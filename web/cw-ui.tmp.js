const { chromium } = require("playwright");
const { createPublicClient, http, parseAbi, formatEther } = require("viem");
const fs = require("fs");
const S = "/tmp/claude-0/-home-user/d211983f-65b6-5a2c-9a60-3bd1a3853dd8/scratchpad";
const RPC = "http://127.0.0.1:8633";
const SITE = "http://127.0.0.1:4796";
const ROOM = "0x431387f7f22370553b15cc561cd325cfd0b70ac1";
const CREATOR = "0xb08abe37b9dd68cc6916061f05b8e75c4c5b5f31";
const ORG = "0x15d34AAf54267DB7D7c367839AAf71A00a2C6A65";
const F2 = "0x9965507D1a55bcC2695C58ba16FB37d819B0A4dc";
const F3 = "0x976EA74026E726554dB657fA54763abd0C3a0aa9";
const [, CREW] = fs.readFileSync(S + "/cw/addrs.txt", "utf8").trim().split(/\s+/);
const chain = { id: 99901, name: "fork", nativeCurrency: { name: "HYPE", symbol: "HYPE", decimals: 18 }, rpcUrls: { default: { http: [RPC] } } };
const pc = createPublicClient({ chain, transport: http(RPC) });
const erc20 = parseAbi(["function balanceOf(address) view returns (uint256)"]);
const cw = parseAbi(["function owed(address) view returns (uint256)"]);
const errs = [];
const chainNow = async () => Number((await pc.getBlock()).timestamp);
async function open(b, account) {
  const p = await b.newPage({ viewport: { width: 1280, height: 900 } });
  await p.addInitScript(({ account, rpc }) => {
    window.ethereum = {
      isMetaMask: true,
      request: async ({ method, params }) => {
        if (method === "eth_requestAccounts" || method === "eth_accounts") return [account];
        if (method.startsWith("wallet_")) return null;
        const r = await fetch(rpc, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
        const j = await r.json();
        if (j.error) throw Object.assign(new Error(j.error.message), j.error);
        return j.result;
      },
      on: () => {},
      removeListener: () => {},
    };
  }, { account, rpc: RPC });
  p.on("pageerror", (e) => errs.push(e.message));
  return p;
}
async function go(p, path) {
  await p.clock.setFixedTime((await chainNow()) * 1000 + 2000);
  await p.goto(SITE + path, { waitUntil: "networkidle" });
  const c = p.getByRole("button", { name: "Connect wallet" }).first();
  if (await c.isVisible().catch(() => false)) await c.click();
  await p.waitForTimeout(4000);
}
const done = /^Crew started|^Joined|^Left|^Bought|^Called off|^Claimed|^Refunded|^Sent|went wrong|cancelled it|failed|more than|can't buy|isn't|price cap|nothing/;
async function result(loc) {
  const m = loc.locator("p.num", { hasText: done }).last();
  await m.waitFor({ timeout: 90000 });
  return (await m.innerText()).trim().replace(/\s+/g, " ");
}
const later = async (s) => {
  await pc.request({ method: "evm_increaseTime", params: [s] });
  await pc.request({ method: "evm_mine", params: [] });
};
const row = (p, id) => p.locator(`[data-crew='${id}']`).first();
const room = (a) => pc.readContract({ address: ROOM, abi: erc20, functionName: "balanceOf", args: [a] });
(async () => {
  const b = await chromium.launch();
  const org = await open(b, ORG);
  await go(org, `/coin/${ROOM}`);
  const form = org.locator("main .panel").filter({ has: org.getByRole("button", { name: "Start crew" }) });
  await form.locator("input[aria-label='goal']").fill("5");
  await form.getByRole("button", { name: "50% raised" }).click();
  await form.getByRole("button", { name: "1 day" }).click();
  await form.getByRole("button", { name: "+50%" }).click();
  await form.locator("input[aria-label='crew name']").fill("Room raid");
  await form.locator("input[aria-label='my part']").fill("1");
  await org.waitForTimeout(3000);
  console.log("preview:", (await form.locator("div.num.border").innerText()).replace(/\s+/g, " "));
  await form.getByRole("button", { name: "Start crew" }).click();
  console.log("start:", await result(form));

  // Two members join through the site; the goal is reached.
  for (const f of [F2, F3]) {
    const p = await open(b, f);
    await go(p, `/coin/${ROOM}`);
    await row(p, 0).locator("input[aria-label='join amount']").fill("2");
    await row(p, 0).getByRole("button", { name: "Join", exact: true }).click();
    console.log("join:", await result(row(p, 0)));
    if (f === F3) {
      await p.waitForTimeout(2500);
      console.log("row when full:", (await row(p, 0).innerText()).replace(/\s+/g, " ").slice(0, 220));
      await row(p, 0).getByRole("button", { name: /^Buy now/ }).click();
      console.log("buy:", await result(row(p, 0)));
      await p.waitForTimeout(2500);
      await row(p, 0).getByRole("button", { name: /^Claim/ }).click();
      console.log("F3 claim:", await result(row(p, 0)), "| F3 ROOM:", formatEther(await room(F3)));
    }
    await p.close();
  }
  await go(org, `/coin/${ROOM}`);
  await row(org, 0).getByRole("button", { name: /^Claim/ }).click();
  console.log("org claim:", await result(row(org, 0)), "| org ROOM:", formatEther(await room(ORG)));
  console.log("creator owed:", formatEther(await pc.readContract({ address: CREW, abi: cw, functionName: "owed", args: [CREATOR] })));

  // Crew #1 falls short: F2 joins then leaves; after the deadline the organizer gets a refund.
  await form.locator("input[aria-label='goal']").fill("10");
  await form.getByRole("button", { name: "100% raised" }).click();
  await form.getByRole("button", { name: "1 hour" }).click();
  await form.locator("input[aria-label='crew name']").fill("Too big");
  await form.locator("input[aria-label='my part']").fill("1");
  await org.waitForTimeout(2500);
  await form.getByRole("button", { name: "Start crew" }).click();
  console.log("start 2:", await result(form));
  const f2 = await open(b, F2);
  await go(f2, `/coin/${ROOM}`);
  await row(f2, 1).locator("input[aria-label='join amount']").fill("1");
  await row(f2, 1).getByRole("button", { name: "Join", exact: true }).click();
  console.log("F2 join 2:", await result(row(f2, 1)));
  await f2.waitForTimeout(2500);
  await row(f2, 1).getByRole("button", { name: "Leave" }).click();
  console.log("F2 leave:", await result(row(f2, 1)));
  await later(3700);
  await go(org, `/coin/${ROOM}`);
  console.log("row 1 after deadline:", (await row(org, 1).innerText()).replace(/\s+/g, " ").slice(0, 200));
  await row(org, 1).getByRole("button", { name: /^Refund/ }).click();
  console.log("refund:", await result(row(org, 1)));
  await go(org, "/");
  console.log("latest:", (await org.locator("#crews").innerText()).replace(/\s+/g, " ").slice(0, 300));
  await org.screenshot({ path: S + "/cw-home.png", fullPage: true });
  await go(org, `/coin/${ROOM}`);
  await org.screenshot({ path: S + "/cw-coin.png", fullPage: true });
  const m = await b.newPage({ viewport: { width: 390, height: 844 } });
  for (const path of [`/coin/${ROOM}`, "/", "/docs", "/terms", "/privacy"]) {
    await m.goto(SITE + path, { waitUntil: "networkidle" });
    await m.waitForTimeout(1500);
    console.log(path, "mobile overflow:", await m.evaluate(() => document.documentElement.scrollWidth > window.innerWidth));
  }
  console.log("errors:", errs.filter((e) => !/418|hydrat/i.test(e)));
  await b.close();
})().catch((e) => {
  console.error("FAIL", e);
  process.exit(1);
});
