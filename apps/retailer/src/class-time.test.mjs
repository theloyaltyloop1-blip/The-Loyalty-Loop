import assert from "node:assert/strict";
import test from "node:test";
import { addDaysToKey, classErrorMessage, formatClassDay, formatClassTime, formatClassWhen, ukDateKey, ukTimeOfDay } from "./class-time.ts";

test("UK time follows the clock change (stored UTC, shown London)", () => {
  assert.equal(formatClassTime("2027-03-21T18:00:00Z"), "6:00pm"); // GMT
  assert.equal(formatClassTime("2027-03-28T17:00:00Z"), "6:00pm"); // BST starts 28 Mar: same wall time
  assert.equal(formatClassTime("2027-10-31T09:30:00Z"), "9:30am"); // back to GMT 31 Oct
  assert.equal(formatClassTime("2027-10-24T08:30:00Z"), "9:30am"); // still BST
  assert.equal(ukTimeOfDay("2027-03-28T17:00:00Z"), "18:00");
  assert.equal(ukTimeOfDay("2027-06-01T23:30:00Z"), "00:30");
});

test("the UK date can differ from the UTC date near midnight in summer", () => {
  assert.equal(ukDateKey("2027-06-01T23:30:00Z"), "2027-06-02");
  assert.equal(ukDateKey("2027-01-01T23:30:00Z"), "2027-01-01");
});

test("today, tomorrow, then the date", () => {
  const now = new Date("2027-03-27T22:00:00Z");
  assert.equal(formatClassDay("2027-03-27T18:00:00Z", now), "Today");
  assert.equal(formatClassDay("2027-03-28T17:00:00Z", now), "Tomorrow");
  assert.match(formatClassDay("2027-03-30T17:00:00Z", now), /^Tue 30 Mar$/);
  assert.equal(formatClassWhen("2027-03-30T17:00:00Z"), "Tue 30 Mar, 6:00pm");
});

test("date keys add whole days across a clock change", () => {
  assert.equal(addDaysToKey("2027-03-27", 1), "2027-03-28");
  assert.equal(addDaysToKey("2027-03-28", 7), "2027-04-04");
  assert.equal(addDaysToKey("2027-12-31", 1), "2028-01-01");
});

test("refusal codes become plain words, unknown ones use the fallback", () => {
  assert.match(classErrorMessage("class_full", "x"), /filled up/);
  assert.match(classErrorMessage("Something class_started went", "x"), /already started/);
  assert.equal(classErrorMessage("boom", "Try again."), "Try again.");
  assert.equal(classErrorMessage(undefined, "Try again."), "Try again.");
});
