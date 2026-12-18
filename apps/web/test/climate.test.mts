import { assert, test } from "./t.mts";
import { climateFor, LIMIT_WAIT } from "../src/lib/climate.ts";

/** A year of mild days, as Open-Meteo's archive answers. */
function year() {
  const time: string[] = [];
  for (let d = new Date(Date.UTC(2020, 0, 1)); d.getUTCFullYear() === 2020; d.setUTCDate(d.getUTCDate() + 1)) time.push(d.toISOString().slice(0, 10));
  const fill = (v: number) => time.map(() => v);
  return { daily: { time, temperature_2m_mean: fill(11), temperature_2m_min: fill(6), temperature_2m_max: fill(16), precipitation_sum: fill(2) } };
}

test("climate: a town past Open-Meteo's minute limit is read again after the wait, and a town read once isn't asked for twice", async () => {
  const realFetch = globalThis.fetch;
  const realWait = LIMIT_WAIT.ms;
  let calls = 0;
  let waits = 0;
  globalThis.fetch = (async () => (++calls === 1 ? new Response('{"reason":"Minutely API request limit exceeded."}', { status: 429 }) : new Response(JSON.stringify(year())))) as typeof fetch;
  LIMIT_WAIT.ms = 1;
  try {
    const first = await climateFor(47.1, 8.2, undefined, () => waits++);
    assert.equal(waits, 1, "the screen is told why it's waiting");
    assert.equal(calls, 2);
    const again = await climateFor(47.1, 8.2);
    assert.equal(calls, 2, "the same area again: from memory");
    assert.deepEqual(again, first);
  } finally {
    globalThis.fetch = realFetch;
    LIMIT_WAIT.ms = realWait;
  }
});

test("climate: still at the limit after two waits, it says so rather than waiting forever", async () => {
  const realFetch = globalThis.fetch;
  const realWait = LIMIT_WAIT.ms;
  let calls = 0;
  globalThis.fetch = (async () => (calls++, new Response('{"reason":"Minutely API request limit exceeded."}', { status: 429 }))) as typeof fetch;
  LIMIT_WAIT.ms = 1;
  try {
    await assert.rejects(() => climateFor(12.3, 45.6, undefined, () => undefined));
    assert.equal(calls, 3);
  } finally {
    globalThis.fetch = realFetch;
    LIMIT_WAIT.ms = realWait;
  }
});

test("climate: the hourly limit, or a screen that can't say why it waits, fails at once", async () => {
  const realFetch = globalThis.fetch;
  let calls = 0;
  let reason = "Hourly API request limit exceeded.";
  globalThis.fetch = (async () => (calls++, new Response(JSON.stringify({ reason }), { status: 429 }))) as typeof fetch;
  try {
    await assert.rejects(() => climateFor(1.1, 2.2, undefined, () => undefined));
    assert.equal(calls, 1, "no minute would help");
    reason = "Minutely API request limit exceeded.";
    await assert.rejects(() => climateFor(3.3, 4.4));
    assert.equal(calls, 2, "onboarding fails fast, as before");
  } finally {
    globalThis.fetch = realFetch;
  }
});
