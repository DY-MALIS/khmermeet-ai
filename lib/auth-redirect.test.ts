import assert from "node:assert/strict";
import test from "node:test";
import { safeLoginDestination } from "./auth-redirect";

test("preserves internal destinations after Google sign-in", () => {
  assert.equal(safeLoginDestination("/meetings/123?tab=notes"), "/meetings/123?tab=notes");
});

test("rejects external and malformed destinations", () => {
  for (const value of [undefined, "https://evil.example", "//evil.example", "/\\evil.example", "/dashboard\r\nLocation: https://evil.example"]) {
    assert.equal(safeLoginDestination(value), "/dashboard");
  }
});
