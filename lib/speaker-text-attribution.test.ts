import assert from "node:assert/strict";
import test from "node:test";
import { attributeMixedSpeakerTurns } from "./speaker-text-attribution";

test("names mixed turns only when the words belong to one recorded microphone", () => {
  const tracks = [
    { name: "malis", text: "សួស្តីអ្នកទាំងអស់គ្នា ថ្ងៃនេះយើងពិនិត្យគម្រោងថ្មី និងការងារសប្តាហ៍ក្រោយ" },
    { name: "QA Guest", text: "ខ្ញុំបានពិនិត្យរបាយការណ៍លក់រួចហើយ ហើយនឹងផ្ញើលទ្ធផលនៅថ្ងៃស្អែក" }
  ];
  const mixed = "Speaker 1: ថ្ងៃនេះយើងពិនិត្យគម្រោងថ្មី និងការងារសប្តាហ៍ក្រោយ\nSpeaker 2: ខ្ញុំបានពិនិត្យរបាយការណ៍លក់រួចហើយ ហើយនឹងផ្ញើលទ្ធផលនៅថ្ងៃស្អែក\nSpeaker 1: បាទ";
  assert.equal(attributeMixedSpeakerTurns(mixed, tracks),
    "malis: ថ្ងៃនេះយើងពិនិត្យគម្រោងថ្មី និងការងារសប្តាហ៍ក្រោយ\nQA Guest: ខ្ញុំបានពិនិត្យរបាយការណ៍លក់រួចហើយ ហើយនឹងផ្ញើលទ្ធផលនៅថ្ងៃស្អែក\nSpeaker 1: បាទ");
});

test("does not guess when both microphones contain the same echoed speech", () => {
  const words = "ថ្ងៃនេះយើងពិនិត្យគម្រោងថ្មី និងការងារសប្តាហ៍ក្រោយ";
  assert.equal(attributeMixedSpeakerTurns(`Speaker 1: ${words}`, [
    { name: "malis", text: words }, { name: "QA Guest", text: words }
  ]), `Speaker 1: ${words}`);
});

test("does not infer a name from the roster without a matching track", () => {
  assert.equal(attributeMixedSpeakerTurns("Speaker 1: ថ្ងៃនេះយើងពិនិត្យគម្រោងថ្មី", []),
    "Speaker 1: ថ្ងៃនេះយើងពិនិត្យគម្រោងថ្មី");
});

for (const count of [20, 50, 100]) {
  test(`attributes ${count} distinct participants even when they discuss the same topic`, () => {
    const tracks = Array.from({ length: count }, (_, index) => ({
      name: `អ្នកចូលរួម ${index + 1}`,
      text: `ថ្ងៃនេះខ្ញុំនិយាយអំពីគម្រោងរបស់ក្រុមលេខ ${index + 1} ហើយផែនការសម្រាប់ខែបន្ទាប់`
    }));
    const mixed = tracks.map((track, index) =>
      `Speaker ${index + 1}: ${track.text}`
    ).join("\n");
    assert.equal(attributeMixedSpeakerTurns(mixed, tracks),
      tracks.map((track) => `${track.name}: ${track.text}`).join("\n"));
  });
}
