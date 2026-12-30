import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SILENCE_DURATION_MS,
  createSilenceDetectorState,
  updateSilenceDetector,
} from './silenceDetection.js';

test('initial silence does not stop before speech', () => {
  let state = createSilenceDetectorState(0);
  const result = updateSilenceDetector(state, 0.004, 1000);
  state = result.state;
  assert.equal(state.speechDetected, false);
  assert.equal(state.silenceStartedAt, null);
  assert.equal(result.shouldStop, false);
});

test('sustained speech is detected and continued recording stays active', () => {
  let state = createSilenceDetectorState(0);
  let result;
  for (let frame = 1; frame <= 3; frame += 1) {
    result = updateSilenceDetector(state, 0.08, frame * 100);
    state = result.state;
  }
  assert.equal(state.speechDetected, true);
  assert.equal(result.shouldStop, false);
});

test('quiet short speech is detected before the silence timer starts', () => {
  let state = createSilenceDetectorState(0);
  for (let frame = 1; frame <= 3; frame += 1) {
    state = updateSilenceDetector(state, 0.012, frame * 20).state;
  }

  assert.equal(state.speechDetected, true);
  assert.equal(state.silenceStartedAt, null);
});

test('one-second pause does not stop and resumed speech resets silence', () => {
  let state = createSilenceDetectorState(0);
  for (let frame = 1; frame <= 3; frame += 1) {
    state = updateSilenceDetector(state, 0.08, frame * 100).state;
  }

  const silence = updateSilenceDetector(state, 0.004, 1000);
  state = silence.state;
  assert.equal(silence.shouldStop, false);

  state = updateSilenceDetector(state, 0.08, 1500).state;
  state = updateSilenceDetector(state, 0.08, 1550).state;
  state = updateSilenceDetector(state, 0.08, 1600).state;
  assert.equal(state.silenceStartedAt, null);

  const resumedSilence = updateSilenceDetector(state, 0.004, 2000);
  assert.equal(resumedSilence.shouldStop, false);
});

test('two seconds continuous silence after speech stops once', () => {
  let state = createSilenceDetectorState(0);
  for (let frame = 1; frame <= 3; frame += 1) {
    state = updateSilenceDetector(state, 0.08, frame * 100).state;
  }

  state = updateSilenceDetector(state, 0.004, 1000).state;
  const beforeLimit = updateSilenceDetector(state, 0.004, 2999);
  assert.equal(beforeLimit.shouldStop, false);

  const atLimit = updateSilenceDetector(beforeLimit.state, 0.004, 3000);
  assert.equal(atLimit.shouldStop, true);
  assert.equal(SILENCE_DURATION_MS, 2000);
});

test('brief background noise before speech is not enough to start silence stop', () => {
  let state = createSilenceDetectorState(0);
  state = updateSilenceDetector(state, 0.015, 100).state;
  state = updateSilenceDetector(state, 0.004, 200).state;
  const result = updateSilenceDetector(state, 0.004, 2200);
  assert.equal(result.state.speechDetected, false);
  assert.equal(result.shouldStop, false);
});
