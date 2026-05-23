#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"

node <<'NODE'
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { PersonalOsRuntime } = require('./packages/personal-os-runtime');

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'aegisflow-learning-'));
const runtime = new PersonalOsRuntime({ root });
const target = runtime.importLearningTarget({
  title: 'Cybernetics',
  goal: 'Learn feedback loops through Personal OS practice artifacts',
  days: 7,
  modules: ['Feedback', 'Control', 'Observation']
});
assert.ok(target.id, 'target id missing');
assert.match(target.curriculum.mermaid, /flowchart TD/, 'curriculum DAG must be Mermaid');

const lesson = runtime.generateLesson({ targetId: target.id, day: 1 });
assert.ok(fs.existsSync(path.join(root, lesson.content_markdown)), 'lesson markdown missing');
assert.ok(Array.isArray(lesson.review_items) && lesson.review_items.length > 0, 'lesson review items missing');

const review = runtime.submitReview({
  lessonId: lesson.id,
  score: 0.9,
  answer: 'A feedback loop observes state, compares against intent, and changes future action.'
});
assert.ok(review.nextReviewAt, 'review should schedule next review');
const updatedTarget = runtime.getLearningTarget(target.id);
assert.ok(updatedTarget.mastery.completedLessons >= 1, 'mastery state not updated');

const skill = runtime.extractSkill({ targetId: target.id });
assert.ok(fs.existsSync(path.join(root, skill.skillPath)), 'skill draft missing');
console.log(JSON.stringify({ ok: true, root, target: target.id, lesson: lesson.id, skill: skill.skillPath }, null, 2));
NODE

