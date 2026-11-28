import test from "node:test"
import assert from "node:assert/strict"

import { ZCodeAuthPlugin, _internal } from "../index.mjs"

const b64url = (obj) => Buffer.from(JSON.stringify(obj)).toString("base64url")
const makeJwt = (expSeconds) => `${b64url({ alg: "HS256", typ: "JWT" })}.${b64url({ exp: expSeconds })}.sig`
const futureJwt = () => makeJwt(Math.floor(Date.now() / 1000) + 3600)

function withFetch(fn) {
  const old = globalThis.fetch
  globalThis.fetch = fn
  return () => { globalThis.fetch = old }
}

test("import schema: success carries top-level refresh (BUG #3)", () => {
  const refresh = JSON.stringify({ site: "zai", key: "id.secret", jwt: futureJwt(), base: "https://api.z.ai/api/anthropic" })
  const doc = JSON.stringify({ keys: [{ access: "id.secret", refresh, accountId: "a@b.c", uid: "u1", email: "a@b.c" }] })
  const out = _internal.importSessions(doc)
  assert.equal(out.length, 1)
  assert.equal(out[0].type, "success")
  assert.ok(Object.hasOwn(out[0], "refresh"), "refresh must be top-level")
  assert.equal(out[0].refresh, refresh)
  assert.equal(out[0].access, "id.secret")
  assert.equal(out[0].accountId, "a@b.c")
  assert.equal(out[0].uid, "u1")
  assert.equal(out[0].metadata.email, "a@b.c")
  assert.equal(out[0].provider, "zcode-bulk")
})

test("import schema: invalid JSON and missing refresh fail cleanly", () => {
  const out = _internal.importSessions("not-json")
  assert.equal(out[0].type, "failed")
  const bad = _internal.importSessions(JSON.stringify({ keys: [{ access: "x", accountId: "a@b.c" }] }))
  assert.equal(bad[0].type, "failed")
  assert.match(bad[0].error, /refresh/)
})

test("jwt expiry reads exp claim", () => {
  assert.equal(_internal.jwtExpiry(makeJwt(2000000000)), 2000000000 * 1000)
  assert.equal(_internal.jwtExpiry("not-a-jwt"), 0)
  assert.equal(_internal.jwtExpired(makeJwt(Math.floor(Date.now() / 1000) - 10)), true)
  assert.equal(_internal.jwtExpired(futureJwt()), false)
})

test("dress builds three ZCode system blocks, date reminder and metadata.user_id", () => {
  const body = JSON.stringify({
    model: "GLM-5.3-Flash",
    system: "AGENT SYSTEM",
    messages: [{ role: "user", content: "hello" }],
    tools: [{ name: "Skill" }],
  })
  const text = _internal.dress(body, "zai", "device-1", { dir: "C:\\work", git: "yes" }, "session-1")
  const b = JSON.parse(text)
  assert.equal(b.system.length, 3)
  assert.equal(b.system[0].text, _internal.PROMPT.cliPrefix)
  assert.ok(b.system[1].text.includes("Harness"))
  assert.ok(b.system[2].text.includes("AGENT SYSTEM"))
  assert.equal(b.messages[0].role, "user")
  assert.match(b.messages[0].content[0].text, /^<system-reminder>Today's date is \d{4}-\d{2}-\d{2}\.<\/system-reminder>$/)
  assert.deepEqual(JSON.parse(b.metadata.user_id), { device_id: "device-1", account_uuid: "", session_id: "session-1" })
})

test("startHeaders and query/session headers match ZCode desktop", () => {
  const h = _internal.startHeaders(new Headers({ "content-type": "application/json" }), "jwt-1")
  assert.equal(h.get("Authorization"), "Bearer jwt-1")
  assert.equal(h.get("X-Title"), "Z Code@electron")
  assert.equal(h.get("X-Release-Channel"), "production")
  assert.equal(h.get("X-ZCode-Agent"), "glm")
  assert.equal(h.get("x-zcode-session-type"), "main")
  assert.equal(h.get("x-zcode-query-source"), "main_turn")
  const q = _internal.queryOf(JSON.stringify({ messages: [{ role: "user", content: "hi" }] }), "s1")
  assert.match(q, /^[0-9a-f-]{36}$/)
  assert.match(_internal.sessionOf("s1"), /^[0-9a-f-]{36}$/)
})

test("plansOf routes keyless ZCode session to Start Plan", async () => {
  _internal.routes.clear()
  const restore = withFetch(async () => { throw new Error("should not fetch") })
  try {
    const r = await _internal.plansOf({ key: "", jwt: futureJwt(), device: "d", site: "zai", base: "https://api.z.ai/api/anthropic" })
    assert.equal(r.start, true)
    assert.equal(r.gift, null)
  } finally { restore() }
})

test("plansOf dual route: coding plan + live gift balance", async () => {
  _internal.routes.clear()
  const jwt = futureJwt()
  const restore = withFetch(async (url) => {
    const u = String(url)
    if (u.includes("/api/biz/subscription/list")) {
      return new Response(JSON.stringify({ code: 0, data: [{ status: "VALID", productName: "GLM Coding Pro" }] }), { status: 200 })
    }
    if (u.includes("/api/v1/zcode-plan/billing/balance")) {
      return new Response(JSON.stringify({ code: 0, data: {
        server_time: Math.floor(Date.now() / 1000),
        plans: [{ status: "active", plan_id: "p1", user_plan_id: "up1", name: "Start Plan", ends_at: Math.floor(Date.now() / 1000) + 86400 }],
        balances: [{ plan_id: "p1", user_plan_id: "up1", total_units: 100, remaining_units: 80, capabilities: ["model:GLM-5.3-Flash"] }],
      } }), { status: 200 })
    }
    throw new Error("unexpected " + u)
  })
  try {
    const r = await _internal.plansOf({ key: "id.secret", jwt, device: "d", site: "zai", base: "https://api.z.ai/api/anthropic" })
    assert.equal(r.start, false)
    assert.ok(r.gift)
    assert.ok(_internal.giftServes(r.gift, "GLM-5.3-Flash"))
  } finally { restore(); _internal.routes.clear() }
})

test("usage parsing: limit windows and gift balance", async () => {
  const ws = _internal.limitWindows({ limits: [
    { type: "TIME_LIMIT", unit: 4, number: 1, percentage: 10, nextResetTime: 2000000000 },
    { unit: 3, number: 5, usage: 200, remaining: 100, percentage: 50 },
  ] })
  assert.equal(ws[0].name, "MCP · Month")
  assert.equal(ws[0].aside, true)
  assert.equal(ws[1].name, "5 hours")
  assert.equal(ws[1].used, 50)
  assert.equal(ws[1].amount, 100)
  assert.equal(ws[1].limit, 200)

  const jwt = futureJwt()
  const restore = withFetch(async (url) => {
    assert.match(String(url), /zcode-plan\/billing\/balance/)
    return new Response(JSON.stringify({ code: 0, data: {
      server_time: Math.floor(Date.now() / 1000),
      plans: [{ status: "active", plan_id: "p1", user_plan_id: "up1", name: "Start Plan", ends_at: Math.floor(Date.now() / 1000) + 86400 }],
      balances: [{ plan_id: "p1", user_plan_id: "up1", total_units: 10, remaining_units: 7, used_units: 3, capabilities: ["model:GLM-5.3"] }],
    } }), { status: 200 })
  })
  try {
    const g = await _internal.giftOf({ jwt, device: "d" })
    assert.equal(g.plan, "Start Plan")
    assert.equal(g.windows[0].amount, 3)
    assert.equal(g.windows[0].limit, 10)
  } finally { restore() }
})

test("429 code 3008 is retried after 1s then succeeds", async () => {
  let calls = 0
  const restore = withFetch(async () => {
    calls++
    if (calls === 1) return new Response(JSON.stringify({ code: "3008", msg: "user concurrency limit exceeded" }), { status: 429, headers: { "content-type": "application/json" } })
    return new Response("{}", { status: 200, headers: { "content-type": "application/json" } })
  })
  try {
    const res = await _internal.askBusy("https://example.invalid/v1/messages", { method: "POST", body: "{}" }, new Headers())
    assert.equal(res.status, 200)
    assert.equal(calls, 2)
  } finally { restore() }
  assert.equal(_internal.busy(429, JSON.stringify({ code: "3009" })), true)
})

test("405 and code 3012 map to account restriction; block page maps to edge", () => {
  assert.equal(_internal.startRefused(405, ""), true)
  assert.equal(_internal.startRefused(400, JSON.stringify({ code: 3012, msg: "request has been blocked due to unusual activity" })), true)
  const acct = _internal.startBlocked(new Response(JSON.stringify({ code: 3012, msg: "blocked" }), { status: 405 }), JSON.stringify({ code: 3012, msg: "blocked" }))
  assert.equal(acct.status, 405)
  return acct.text().then((text) => {
    assert.match(text, /risk control blocked this account/)
    const edge = _internal.startBlocked(new Response("<html>errors.aliyun.com</html>", { status: 405 }), "<html>errors.aliyun.com</html>")
    assert.equal(edge.status, 405)
    return edge.text().then((t2) => assert.match(t2, /network firewall blocked requests from this IP/))
  })
})

test("plugin shape: provider id, name, maxConcurrency and import hook", async () => {
  const plugin = await ZCodeAuthPlugin({}, {})
  assert.equal(plugin.auth.provider, "zcode-bulk")
  assert.equal(plugin.auth.maxConcurrency, 3)
  assert.equal(typeof plugin.auth.import, "function")
  assert.equal(typeof plugin.auth.loader, "function")
  assert.equal(typeof plugin.auth.usage, "function")
  assert.equal(typeof plugin.auth.checkin, "function")
  const cfg = { provider: {} }
  await plugin.config(cfg)
  assert.equal(cfg.provider["zcode-bulk"].name, "ZCode Bulk")
  assert.ok(cfg.provider["zcode-bulk"].models["GLM-5.3"])
})