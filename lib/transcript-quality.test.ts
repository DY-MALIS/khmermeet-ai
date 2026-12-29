import assert from "node:assert/strict";
import test from "node:test";
import { hasAbbreviatedSpokenNumber, hasRunawayRepetition, hasUsableTranscript, normalizeTranscriptDigits, stripUnknownOnlyLines } from "./transcript-quality";

test("rejects model commentary about the recording as a transcript", () => {
  const response = "malis: Let's examine the audio content. malis: - The audio is three minutes seven seconds long. malis: - It is instrumental music with no singing or spoken words throughout the entire recording.";
  assert.equal(hasUsableTranscript(response), false);
});

test("unknown-only model output is not treated as spoken content", () => {
  const placeholders = "Unknown Speaker: Unknown\nLisa: Unknown\nUnknown Speaker: [unclear]";
  assert.equal(hasUsableTranscript(placeholders), false);
  assert.equal(hasUsableTranscript("Unknown Speaker: Unknown\nLisa: We will meet tomorrow"), true);
  assert.equal(stripUnknownOnlyLines("Unknown Speaker: Unknown\nLisa: We will meet tomorrow"), "Lisa: We will meet tomorrow");
});

test("rejects a long Khmer hallucination loop without spaces", () => {
  const loop = "យើងត្រូវពិនិត្យការងារនិងរៀបចំការប្រជុំបន្ទាប់".repeat(500);
  assert.equal(hasRunawayRepetition(loop), true);
  assert.equal(hasUsableTranscript(loop), false);
  assert.equal(hasUsableTranscript(`ការប្រជុំចាប់ផ្តើមហើយ។ ${loop}`), false);
});

test("brief spoken repetition stays valid", () => {
  assert.equal(hasRunawayRepetition("ចាស ចាស ខ្ញុំយល់ហើយ"), false);
  assert.equal(hasUsableTranscript("Speaker 1: I love you, I love you, I love you"), true);
  assert.equal(hasUsableTranscript("Speaker 1: la la la la la"), true);
});

test("Khmer numeral glyphs become 0-9 digits without changing words", () => {
  assert.equal(normalizeTranscriptDigits("តម្លៃ ១៥០ ដុល្លារ និង 25 សេន"), "តម្លៃ 150 ដុល្លារ និង 25 សេន");
  assert.equal(normalizeTranscriptDigits("ប្រាំរយប៊ីលានហុកសិបប្រាំមួយ"), "ប្រាំរយប៊ីលានហុកសិបប្រាំមួយ");
  assert.equal(normalizeTranscriptDigits("ដប់ប៊ីលានប្រាំមួយពាន់ប្រាំមួយរយប៉ែតសិបមួយ"), "ដប់ប៊ីលានប្រាំមួយពាន់ប្រាំមួយរយប៉ែតសិបមួយ");
});

test("abbreviated large amounts keep an audio window open for review", () => {
  assert.equal(hasAbbreviatedSpokenNumber("10B 600 ហុក 681M"), true);
  assert.equal(hasAbbreviatedSpokenNumber("ដប់ប៊ីលានប្រាំមួយរយហុកសិបមួយ"), false);
});

test("a number-only spoken turn is kept while timestamps are rejected", () => {
  assert.equal(hasUsableTranscript("Speaker 1: 1000000000"), true);
  assert.equal(hasUsableTranscript("Speaker 1: ១០០០០០០០០០"), true);
  assert.equal(hasUsableTranscript("Speaker 1: 25 30 40"), true);
  assert.equal(hasUsableTranscript("0:01\n0:02\n0:03"), false);
});
