import assert from "node:assert/strict";
import test from "node:test";
import { mergeParticipantRoster, preferCompleteParticipantRoster } from "./participant-roster";

for (const count of [4, 20, 50, 100]) {
  test(`keeps all ${count} room names without doubling a repeated snapshot`, () => {
    const names = Array.from({ length: count }, (_, index) => `Guest ${index + 1}`);
    assert.deepEqual(mergeParticipantRoster(names, names), names);
    assert.deepEqual(preferCompleteParticipantRoster(names.slice(0, -1), names), names);
  });
}

test("counts two people with the same display name", () => {
  assert.deepEqual(mergeParticipantRoster(["Sokha"], ["Sokha", "Sokha", "Dara"]),
    ["Sokha", "Sokha", "Dara"]);
  assert.deepEqual(mergeParticipantRoster(["Sokha", "Sokha"], ["Sokha", "Sokha"]),
    ["Sokha", "Sokha"]);
});
