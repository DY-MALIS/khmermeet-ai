import assert from "node:assert/strict";
import test from "node:test";
import { createHmac } from "node:crypto";
import { applyKnownSpeakerLabels, createStorageSignedUrl, forceSingleSpeakerLabel, normalizeTranscriptionLanguageMode, refineSavedTranscript, verifyChunkCleanupToken } from "./storage";

test("one saved participant does not claim the other recorded voices", () => {
  const raw = "Speaker 1: Hello\nSpeaker 2: Hi\nUnknown Speaker: Yes";
  assert.equal(applyKnownSpeakerLabels(raw, ["malis"]), raw);
  assert.equal(applyKnownSpeakerLabels("malis: Hello\nSpeaker 2: Hi", ["malis"]), "malis: Hello\nSpeaker 2: Hi");
  assert.equal(applyKnownSpeakerLabels("Hello", ["malis"]), "Unknown Speaker: Hello");
  assert.equal(forceSingleSpeakerLabel("Speaker 1: Hello", "malis"), "malis: Hello");
});

test("old recording URLs are signed through legacy Supabase, without exposing its key", async () => {
  const oldFetch = globalThis.fetch;
  const oldUrl = process.env.LEGACY_SUPABASE_URL;
  const oldKey = process.env.LEGACY_SUPABASE_SERVICE_ROLE_KEY;
  process.env.LEGACY_SUPABASE_URL = "https://legacy.example.test";
  process.env.LEGACY_SUPABASE_SERVICE_ROLE_KEY = "private-test-key";
  let called = false;
  globalThis.fetch = async (input, init) => {
    called = true;
    assert.equal(input, "https://legacy.example.test/storage/v1/object/sign/meeting-recordings/audio/2026-08-01/old.webm");
    assert.equal(init?.method, "POST");
    assert.equal((init?.headers as Record<string, string>).Authorization, "Bearer private-test-key");
    return new Response(JSON.stringify({ signedURL: "/object/sign/meeting-recordings/audio/2026-08-01/old.webm?token=short-lived" }), { status: 200 });
  };
  try {
    const url = await createStorageSignedUrl("audio/2026-08-01/old.webm", 60);
    assert.equal(url, "https://legacy.example.test/storage/v1/object/sign/meeting-recordings/audio/2026-08-01/old.webm?token=short-lived");
    assert.equal(url.includes("private-test-key"), false);
    assert.equal(called, true);
  } finally {
    globalThis.fetch = oldFetch;
    if (oldUrl === undefined) delete process.env.LEGACY_SUPABASE_URL;
    else process.env.LEGACY_SUPABASE_URL = oldUrl;
    if (oldKey === undefined) delete process.env.LEGACY_SUPABASE_SERVICE_ROLE_KEY;
    else process.env.LEGACY_SUPABASE_SERVICE_ROLE_KEY = oldKey;
  }
});

test("failed-upload cleanup accepts Vault manifests but never legacy Supabase manifests", () => {
  const oldSecret = process.env.BETTER_AUTH_SECRET;
  process.env.BETTER_AUTH_SECRET = "test-cleanup-secret";
  try {
    for (const [objectPath, expected] of [
      ["vault/audio/2026-12-21/123e4567-e89b-42d3-a456-426614174000/manifest.chunks.json", true],
      ["audio/2026-08-01/123e4567-e89b-42d3-a456-426614174000/manifest.chunks.json", false]
    ] as const) {
      const url = `/api/storage/${objectPath}`;
      const token = createHmac("sha256", "test-cleanup-secret").update(`chunk-cleanup:${objectPath}`).digest("hex");
      assert.equal(verifyChunkCleanupToken(url, token), expected);
    }
  } finally {
    if (oldSecret === undefined) delete process.env.BETTER_AUTH_SECRET;
    else process.env.BETTER_AUTH_SECRET = oldSecret;
  }
});

test("an omitted transcript mode keeps words in their spoken languages", () => {
  assert.equal(normalizeTranscriptionLanguageMode(undefined), "km-en");
  assert.equal(normalizeTranscriptionLanguageMode("unexpected"), "km-en");
  assert.equal(normalizeTranscriptionLanguageMode("km"), "km");
  assert.equal(normalizeTranscriptionLanguageMode("en"), "en");
});

test("original-language transcript spells digits without asking a text model to rewrite speech", async () => {
  const previousFetch = globalThis.fetch;
  const previousKey = process.env.OPEN_ROUTER_API_KEY;
  let fetchCalls = 0;
  globalThis.fetch = async () => {
    fetchCalls += 1;
    throw new Error("Text-only AI should not be called for original-language speech");
  };
  process.env.OPEN_ROUTER_API_KEY = "test-key";

  try {
    const raw = "Speaker 1: We will meet at 10 tomorrow.\nSpeaker 2: Yes, at 10.";
    const result = await refineSavedTranscript(raw, "km-en", []);
    assert.equal(result, "Speaker 1: We will meet at ten tomorrow.\nSpeaker 2: Yes, at ten.");
    assert.equal(fetchCalls, 0);
  } finally {
    globalThis.fetch = previousFetch;
    if (previousKey === undefined) delete process.env.OPEN_ROUTER_API_KEY;
    else process.env.OPEN_ROUTER_API_KEY = previousKey;
  }
});

test("a failed translation does not silently return the original-language transcript", async () => {
  const previousFetch = globalThis.fetch;
  const previousKey = process.env.OPEN_ROUTER_API_KEY;
  globalThis.fetch = async () => { throw new Error("translation service unavailable"); };
  process.env.OPEN_ROUTER_API_KEY = "test-key";

  try {
    await assert.rejects(
      refineSavedTranscript("Speaker 1: សួស្តីអ្នកទាំងអស់គ្នា", "en", []),
      /translation service unavailable/
    );
  } finally {
    globalThis.fetch = previousFetch;
    if (previousKey === undefined) delete process.env.OPEN_ROUTER_API_KEY;
    else process.env.OPEN_ROUTER_API_KEY = previousKey;
  }
});

test("a translation cut off by the model is rejected", async () => {
  const previousFetch = globalThis.fetch;
  const previousKey = process.env.OPEN_ROUTER_API_KEY;
  globalThis.fetch = async () => new Response(JSON.stringify({
    choices: [{ finish_reason: "length", message: { content: "Speaker 1: Hello" } }]
  }), { status: 200, headers: { "Content-Type": "application/json" } });
  process.env.OPEN_ROUTER_API_KEY = "test-key";

  try {
    await assert.rejects(
      refineSavedTranscript("Speaker 1: សួស្តីអ្នកទាំងអស់គ្នា", "en", []),
      /Translation was incomplete/
    );
  } finally {
    globalThis.fetch = previousFetch;
    if (previousKey === undefined) delete process.env.OPEN_ROUTER_API_KEY;
    else process.env.OPEN_ROUTER_API_KEY = previousKey;
  }
});
