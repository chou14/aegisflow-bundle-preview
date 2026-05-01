const { PersonalOsRuntime } = require('../packages/personal-os-runtime');
const fs = require('fs');
const os = require('os');
const path = require('path');

async function main() {
  const smokeRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'aegisflow-personal-os-'));
  const runtime = new PersonalOsRuntime({ root: smokeRoot });

  const source = await runtime.ingestSource({
    title: 'Cybernetics Feedback Loop',
    content: [
      '<html><head><title>Cybernetics Feedback Loop</title></head><body>',
      '<h1>Cybernetics Feedback Loop</h1>',
      '<p>A feedback loop observes state, compares it against a goal, and changes behavior through action.</p>',
      '<p>Personal operating systems can use feedback loops to connect knowledge, learning, practice, and review.</p>',
      '</body></html>'
    ].join(''),
    tags: ['cybernetics', 'feedback']
  });

  const search = runtime.search({
    query: 'feedback loop',
    scope: ['wiki'],
    explain: true
  });
  if (!search.results.length) throw new Error('search returned no wiki results');

  const target = runtime.importLearningTarget({
    title: 'Cybernetics',
    goal: 'Learn feedback loops by building small Personal OS artifacts',
    days: 7,
    modules: ['Feedback', 'Control', 'Observation']
  });
  const lesson = runtime.generateLesson({ targetId: target.id, day: 1 });
  const review = runtime.submitReview({
    lessonId: lesson.id,
    score: 0.86,
    answer: 'A feedback loop watches state, compares it to a target, and adjusts action.'
  });
  if (!review.nextReviewAt) throw new Error('review did not produce next review date');

  const skill = runtime.extractSkill({ targetId: target.id });
  if (!skill.skillPath) throw new Error('skill extraction failed');

  const task = runtime.lessonToTask(lesson.id);
  const paused = runtime.taskAction(task.id, 'pause', { reason: 'smoke human gate' });
  if (paused.status !== 'awaiting-human') throw new Error('human gate pause failed');
  runtime.taskAction(task.id, 'resume', { note: 'smoke resume' });
  const finished = runtime.runTask(task.id);
  if (finished.status !== 'completed') throw new Error('sandbox task did not complete');

  const report = runtime.writeProjectReportBack(task.id);
  if (!report.path) throw new Error('project report writeback failed');

  const ideas = runtime.detectProjectIdeas({ query: 'feedback' });
  if (!ideas.ideas.length) throw new Error('idea detection returned no ideas');

  const bundle = runtime.contextBundle({ query: 'feedback', limit: 3 });
  if (!bundle.searchResults.length) throw new Error('context bundle missing search results');

  const site = runtime.buildStaticSite();
  if (!site.sitePath) throw new Error('site build failed');

  const backup = runtime.createBackup();
  const inspection = runtime.restoreBackup(backup.backupPath, { apply: false });
  if (!inspection.dryRun) throw new Error('restore dry run failed');

  console.log(JSON.stringify({
    ok: true,
    source: source.source.id,
    wiki: source.wiki.path,
    lesson: lesson.id,
    task: finished.id,
    report: report.path,
    site: site.sitePath,
    backup: backup.backupPath,
    checkpoints: runtime.getCheckpoints(task.id).checkpoints.length,
    smokeRoot
  }, null, 2));
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
