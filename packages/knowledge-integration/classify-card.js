const fs = require('fs');
const path = require('path');

/**
 * 知识卡分类引擎
 * 根据内容将卡片归类到工程组件、概念、MOC 等知识域
 */
const CLASSIFICATION_RULES = [
  {
    name: 'engineering-components/memory',
    patterns: [/\b(redis|memcached|memory|cache|存储|缓存)\b/i],
    weight: 1
  },
  {
    name: 'engineering-components/retrieval',
    patterns: [/\b(search|retrieval|检索|indexing|elasticsearch|meilisearch|qdrant|vector\s*db)\b/i],
    weight: 1
  },
  {
    name: 'engineering-components/scheduler',
    patterns: [/\b(scheduler|cron|timer|调度|定时任务|job\s*queue)\b/i],
    weight: 1
  },
  {
    name: 'engineering-components/sandbox',
    patterns: [/\b(sandbox|executor|runner|isolate|沙盒|容器|隔离执行)\b/i],
    weight: 1
  },
  {
    name: 'engineering-components/feishu',
    patterns: [/\b(feishu|飞书|lark|bot|webhook|消息推送)\b/i],
    weight: 1
  },
  {
    name: 'engineering-components/botops',
    patterns: [/\b(botops|bot\s*ops|群聊|群机器人|指令路由)\b/i],
    weight: 1
  },
  {
    name: 'engineering-components/visualization',
    patterns: [/\b(mermaid|kroki|visualization|可视化|dag|flowchart|图表)\b/i],
    weight: 1
  },
  {
    name: 'concepts/agent-memory',
    patterns: [/\b(agent\s*memory|context\s*db|对话记忆|long.term\s*memory|agent\s*context)\b/i],
    weight: 1
  },
  {
    name: 'concepts/context-db',
    patterns: [/\b(context\s*database|文件系统.fs\s*paradigm|context\s*hub)\b/i],
    weight: 1
  },
  {
    name: 'concepts/control-loop',
    patterns: [/\b(control\s*loop|feedback\s*loop|控制论|闭环|反馈循环|状态.建议.执行)\b/i],
    weight: 1
  },
  {
    name: 'concepts/plugin-architecture',
    patterns: [/\b(plugin|extension|adapter|connector|插件化|扩展|适配器)\b/i],
    weight: 1
  },
  {
    name: 'maps/MOC-PersonalOS',
    patterns: [/\b(personal\s*os|个人操作系统|aegisflow|个人知识管理)\b/i],
    weight: 1
  },
  {
    name: 'maps/MOC-AI工程',
    patterns: [/\b(llm|ai\s*agent|大模型|rag|prompt|智能体)\b/i],
    weight: 1
  },
  {
    name: 'maps/MOC-工程组件',
    patterns: [/\b(component|组件|middleware|中间件|infrastructure|基础设施)\b/i],
    weight: 1
  },
  {
    name: 'maps/MOC-控制论闭环',
    patterns: [/\b(cybernetics|控制论|反馈系统|自适应|self.adapt)\b/i],
    weight: 1
  },
  {
    name: 'projects',
    patterns: [/\b(deploy|部署|production|上线|go.live|launch)\b/i],
    weight: 0.5
  },
  {
    name: 'learning',
    patterns: [/\b(学习|tutorial|课程|course|教材|handbook)\b/i],
    weight: 0.5
  }
];

function classifyCard(sourceCard) {
  const text = (sourceCard.content || '') + ' ' + (sourceCard.title || '') + ' ' + ((sourceCard.frontmatter && sourceCard.frontmatter.tags) || []).join(' ');
  const scores = {};

  for (const rule of CLASSIFICATION_RULES) {
    let matches = 0;
    for (const pattern of rule.patterns) {
      const m = text.match(pattern);
      if (m) matches += m.length;
    }
    if (matches > 0) {
      scores[rule.name] = (scores[rule.name] || 0) + matches * rule.weight;
    }
  }

  // 排序
  const sorted = Object.entries(scores)
    .sort((a, b) => b[1] - a[1]);

  const primary = sorted.length > 0 ? sorted[0][0] : 'knowledge/daily-reading/repo-cards';
  const secondary = sorted.slice(1, 3).map(s => s[0]);

  return {
    primary,
    secondary,
    allScores: Object.fromEntries(sorted)
  };
}

module.exports = { classifyCard, CLASSIFICATION_RULES };
