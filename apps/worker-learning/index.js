/**
 * worker-learning: 课程生成、掌握度追踪、复习管理
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.join(__dirname, '..', '..');

class LearningWorker {
  constructor(options = {}) {
    this.learningRoot = options.learningRoot || path.join(ROOT, 'data', 'personal-os', 'learning');
    this.contentRoot = options.contentRoot || path.join(ROOT, 'knowledge-base', 'content');
    this.skillRoot = options.skillRoot || path.join(ROOT, 'knowledge-base', 'skills');
  }

  /** 导入学习目标 */
  importTarget({ title, description, tags = [], priority = 'medium' }) {
    const targetId = `lt_${Date.now()}_${crypto.randomUUID().slice(0, 6)}`;
    const target = {
      id: targetId,
      title,
      description,
      tags,
      priority,
      status: 'active',
      lessonsGenerated: 0,
      lessonsReviewed: 0,
      masteryScore: 0,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    fs.mkdirSync(this.learningRoot, { recursive: true });
    fs.writeFileSync(
      path.join(this.learningRoot, `${targetId}.json`),
      JSON.stringify(target, null, 2)
    );
    return target;
  }

  /** 为学习目标生成课程 */
  generateLesson({ targetId, sources = [] }) {
    const targetPath = path.join(this.learningRoot, `${targetId}.json`);
    if (!fs.existsSync(targetPath)) throw new Error(`learning target not found: ${targetId}`);

    const target = JSON.parse(fs.readFileSync(targetPath, 'utf8'));
    const lessonId = `ls_${targetId}_${Date.now()}`;
    const lessonNumber = target.lessonsGenerated + 1;

    const sourceSnippets = sources
      .map((s) => (typeof s === 'string' ? s : s.excerpt || s.text || ''))
      .filter(Boolean)
      .join('\n\n')
      .slice(0, 5000);

    const lesson = {
      id: lessonId,
      targetId,
      number: lessonNumber,
      title: `${target.title} — 第 ${lessonNumber} 课`,
      status: 'draft',
      content: sourceSnippets
        ? `## 学习材料\n\n${sourceSnippets}\n\n## 关键概念\n\n- 待填充\n\n## 练习\n\n- 待生成`
        : `## ${target.title} 第 ${lessonNumber} 课\n\n课程内容待生成。请提供 sourceRefs。`,
      sourceRefs: sources.map((s) => s.id || (typeof s === 'string' ? s : '')).filter(Boolean),
      createdAt: new Date().toISOString(),
      reviewCount: 0,
      lastReviewAt: null,
      masteryLevel: 'new'
    };

    fs.writeFileSync(
      path.join(this.learningRoot, `${lessonId}.json`),
      JSON.stringify(lesson, null, 2)
    );

    target.lessonsGenerated = lessonNumber;
    target.updatedAt = new Date().toISOString();
    fs.writeFileSync(targetPath, JSON.stringify(target, null, 2));

    return lesson;
  }

  /** 提交复习结果 */
  submitReview({ lessonId, score, feedback = '' }) {
    const lessonPath = path.join(this.learningRoot, `${lessonId}.json`);
    if (!fs.existsSync(lessonPath)) throw new Error(`lesson not found: ${lessonId}`);

    const lesson = JSON.parse(fs.readFileSync(lessonPath, 'utf8'));
    lesson.reviewCount += 1;
    lesson.lastReviewAt = new Date().toISOString();
    lesson.lastScore = score;

    const numericScore = Number(score);
    if (numericScore >= 0.8) {
      lesson.masteryLevel = 'mastered';
    } else if (numericScore >= 0.5) {
      lesson.masteryLevel = 'progressing';
    } else {
      lesson.masteryLevel = 'needs_review';
    }

    if (feedback) {
      lesson.reviews = [...(lesson.reviews || []), { score: numericScore, feedback, date: new Date().toISOString() }];
    }

    fs.writeFileSync(lessonPath, JSON.stringify(lesson, null, 2));

    const targetPath = path.join(this.learningRoot, `${lesson.targetId}.json`);
    if (fs.existsSync(targetPath)) {
      const target = JSON.parse(fs.readFileSync(targetPath, 'utf8'));
      target.lessonsReviewed += 1;

      const allLessons = fs.readdirSync(this.learningRoot)
        .filter((f) => f.startsWith(`ls_${lesson.targetId}_`) && f.endsWith('.json'))
        .map((f) => JSON.parse(fs.readFileSync(path.join(this.learningRoot, f), 'utf8')));

      const mastered = allLessons.filter((l) => l.masteryLevel === 'mastered').length;
      target.masteryScore = allLessons.length > 0 ? Math.round((mastered / allLessons.length) * 100) : 0;
      target.updatedAt = new Date().toISOString();
      fs.writeFileSync(targetPath, JSON.stringify(target, null, 2));
    }

    return lesson;
  }

  /** 从完成的目标中提取技能定义 */
  extractSkill({ targetId, skillName }) {
    const targetPath = path.join(this.learningRoot, `${targetId}.json`);
    if (!fs.existsSync(targetPath)) throw new Error(`learning target not found: ${targetId}`);

    const target = JSON.parse(fs.readFileSync(targetPath, 'utf8'));

    const lessons = fs.readdirSync(this.learningRoot)
      .filter((f) => f.startsWith(`ls_${targetId}_`) && f.endsWith('.json'))
      .map((f) => JSON.parse(fs.readFileSync(path.join(this.learningRoot, f), 'utf8')));

    const skill = {
      name: skillName || target.title,
      derivedFrom: targetId,
      lessons: lessons.map((l) => ({
        id: l.id,
        title: l.title,
        masteryLevel: l.masteryLevel
      })),
      extractedAt: new Date().toISOString()
    };

    fs.mkdirSync(this.skillRoot, { recursive: true });
    const skillPath = path.join(this.skillRoot, `${skillName || target.title}.json`);
    fs.writeFileSync(skillPath, JSON.stringify(skill, null, 2));

    return { skill, path: path.relative(ROOT, skillPath) };
  }

  /** 获取学习目标列表 */
  listTargets() {
    if (!fs.existsSync(this.learningRoot)) return [];
    return fs.readdirSync(this.learningRoot)
      .filter((f) => f.startsWith('lt_') && f.endsWith('.json'))
      .map((f) => JSON.parse(fs.readFileSync(path.join(this.learningRoot, f), 'utf8')));
  }

  /** 获取目标下的课程列表 */
  listLessons(targetId) {
    if (!fs.existsSync(this.learningRoot)) return [];
    return fs.readdirSync(this.learningRoot)
      .filter((f) => f.startsWith(`ls_${targetId}_`) && f.endsWith('.json'))
      .map((f) => JSON.parse(fs.readFileSync(path.join(this.learningRoot, f), 'utf8')));
  }
}

module.exports = { LearningWorker };

/* 独立进程模式 */
if (require.main === module) {
  const worker = new LearningWorker();
  const readline = require('readline');
  const rl = readline.createInterface({ input: process.stdin });

  rl.on('line', (line) => {
    try {
      const msg = JSON.parse(line);
      let result;
      switch (msg.type) {
        case 'import_target':
          result = worker.importTarget(msg.payload);
          break;
        case 'list_targets':
          result = worker.listTargets();
          break;
        case 'list_lessons':
          result = worker.listLessons(msg.payload.targetId);
          break;
        case 'generate_lesson':
          result = worker.generateLesson(msg.payload);
          break;
        case 'submit_review':
          result = worker.submitReview(msg.payload);
          break;
        case 'extract_skill':
          result = worker.extractSkill(msg.payload);
          break;
        default:
          result = { error: `unknown message type: ${msg.type}` };
      }
      process.stdout.write(JSON.stringify({ id: msg.id, result }) + '\n');
    } catch (err) {
      process.stdout.write(JSON.stringify({ error: err.message }) + '\n');
    }
  });
}
