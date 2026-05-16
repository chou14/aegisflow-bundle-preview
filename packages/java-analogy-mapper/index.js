/**
 * Java 工程类比映射引擎。
 *
 * 核心理念："以 Java 工程体系为锚点的结构类比学习法" —
 *   1. 把新技术还原成它要解决的工程问题
 *   2. 映射到 Java/Spring 体系中的低阶版本
 *   3. 找出相同结构、不同边界和演化原因
 *   4. 用代码或故障案例验证理解
 *
 * 类比链：MVC → SpringBoot → 微服务 → Nacos → Sentinel → K8s
 *
 * 例如：
 *   - Nacos = Spring Cloud Config + Eureka 的合并进化版
 *   - Sentinel = Hystrix 的流量整形升级版
 *   - Docker = WAR 包部署的容器化版
 *   - K8s = Spring Cloud 的容器编排版
 *
 * 使用方式：
 *   const { mapAnalogy, getAnalogyChain } = require('./java-analogy-mapper');
 *   const card = mapAnalogy({ concept: 'Nacos', description: '服务发现+配置中心', category: 'infra' });
 *   const cards = getAnalogyChain(); // 返回类比链知识点
 */

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const { createLogger } = require('../structured-logger');

function nowIso() {
  return new Date().toISOString();
}

/**
 * 类比链：Java 工程体系的演化路径。
 * 每个阶段记录：解决了什么问题、当时怎么解决、新约束在哪里。
 */
const JAVA_ANALOGY_CHAIN = [
  {
    stage: 'servlet_jsp',
    name: 'Servlet / JSP',
    problem: 'HTTP 请求处理 — 动态生成 HTML 响应',
    preSolution: 'CGI 脚本（每次请求 fork 进程）',
    keyInnovation: '线程池 + 生命周期管理 + Filter 链',
    constraint: '配置复杂，每个 Servlet 都要 web.xml 注册'
  },
  {
    stage: 'spring_mvc',
    name: 'Spring MVC',
    problem: 'Web 应用分层解耦 — Controller/Service/DAO 分离',
    preSolution: 'Struts 1.x / JSP Model 1',
    keyInnovation: 'DI/IoC + @Controller 注解 + 前端控制器 DispatcherServlet',
    constraint: 'XML 地狱，依赖版本冲突，手动打包'
  },
  {
    stage: 'springboot',
    name: 'Spring Boot',
    problem: '约定优于配置 — 自动装配，内嵌 Tomcat，开箱即用',
    preSolution: 'Spring XML 配置 + 外置 Servlet 容器',
    keyInnovation: '@SpringBootApplication + AutoConfiguration + Starter POM',
    constraint: '单体应用流量不均，局部故障全局影响'
  },
  {
    stage: 'springcloud_intro',
    name: 'Spring Cloud 微服务入门',
    problem: '单体拆分 — 服务拆分、独立部署、独立扩容',
    preSolution: '所有功能塞一个 WAR 包',
    keyInnovation: '服务拆分 + 独立数据库 + API 网关',
    constraint: '服务发现怎么搞？配置到处改？调用链怎么追踪？'
  },
  {
    stage: 'nacos',
    name: 'Nacos (服务发现 + 配置中心)',
    problem: '服务注册发现 + 动态配置管理一体化',
    preSolution: 'Eureka（服务发现）+ Spring Cloud Config / Apollo（配置中心）两套系统',
    keyInnovation: '单一平台同时做注册中心和配置中心，支持 CAP 模式切换',
    constraint: '服务发现只是连通，不保证调用质量（熔断/限流缺失）',
    javaAncestor: 'Eureka + Spring Cloud Config — 分开部署，API 不一致'
  },
  {
    stage: 'sentinel',
    name: 'Sentinel (流量控制)',
    problem: '保护微服务不被突发流量打垮 — 限流/熔断/降级/系统保护',
    preSolution: 'Hystrix（线程池隔离 + 断路器），已停更',
    keyInnovation: 'QPS 秒级统计 + 滑动窗口 + 自适应系统保护 + 控制台可视化',
    constraint: '流控规则如何跨服务同步？错误注入如何系统化？（引出混沌工程）',
    javaAncestor: 'Hystrix — 线程池隔离 + 断路器三板斧，但不够细粒度'
  },
  {
    stage: 'k8s',
    name: 'Kubernetes (容器编排)',
    problem: '服务太多 — 手动部署、扩缩容、负载均衡、健康检查全要自动化',
    preSolution: 'Spring Cloud 微服务 + Docker Compose / Swarm',
    keyInnovation: '声明式部署 + 自动滚动更新 + Service Mesh + HPA 自动扩缩容',
    constraint: '引入 Pod 网络、存储卷、RBAC 等新复杂度',
    javaAncestor: 'Spring Cloud（Deployment ≈ 微服务集群，HPA ≈ 自动扩容 Nacos 实例）'
  }
];

/**
 * 已知类比映射表：新概念 → Java 体系映射。
 * 结构：{ concept, category, problem, preSolution, javaEquivalent, boundaryDiff, evolutionReason }
 */
const KNOWN_ANALOGIES = new Map();

// 预置常用类比映射
const PRESET_ANALOGIES = [
  {
    concept: 'Nacos',
    category: 'infra',
    problem: '微服务集群的服务发现和动态配置管理',
    preSolution: 'Eureka 做服务发现 + Apollo 做配置中心，两套系统运维成本高',
    javaEquivalent: 'Eureka + Spring Cloud Config 合并为单一系统',
    boundaryDiff: 'Eureka 只做注册发现，Config 只做配置推送；Nacos 统一 API，支持 CAP 模式选择',
    evolutionReason: '运维两套系统的成本高；配置变更需要重启的痛点；云原生需要更轻量的方案',
    codeExample: `// Nacos 配置热更新 — Spring Cloud Config 需要重启
@RefreshScope
@RestController
public class ConfigController {
    @Value("\${app.timeout:3000}")
    private int timeout;
    // Nacos 推送后无需重启，直接生效
}`,
    failureCase: '配置项未加 @RefreshScope 导致修改不生效 → 线上事故'
  },
  {
    concept: 'Sentinel',
    category: 'infra',
    problem: '保护微服务不被突发流量/级联故障打垮',
    preSolution: 'Hystrix 线程池隔离 + 断路器，但已停更且粗粒度',
    javaEquivalent: 'Hystrix 的流量整形升级版',
    boundaryDiff: 'Hystrix 线程池级别隔离；Sentinel 资源级别 QPS 统计 + 滑动窗口 + 自适应',
    evolutionReason: 'Hystrix 停更；线程池隔离内存开销大；需要更精细的流控和系统级保护',
    codeExample: `// Sentinel 资源级流控
@SentinelResource(value = "getOrder", blockHandler = "blockHandler")
public Order getOrder(Long id) {
    return orderService.findById(id);
}
// Hystrix 只能到方法级别，Sentinel 可以到参数级别`,
    failureCase: '流控阈值设置过高导致下游服务崩溃 → 级联雪崩'
  },
  {
    concept: 'Docker',
    category: 'devops',
    problem: '应用环境一致性 — "在我机器上能跑"',
    preSolution: 'WAR/JAR 丢进 Tomcat，依赖 OS 环境; 用 Puppet/Chef 配置服务器',
    javaEquivalent: 'Fat JAR + 容器化部署',
    boundaryDiff: 'Fat JAR 只打包应用；Docker 连 OS 层都统一（libc, 系统工具）',
    evolutionReason: 'Dev/Staging/Prod 环境差异导致奇怪 bug; 微服务数量多了手动配环境没法搞',
    codeExample: `# Spring Boot Dockerfile
FROM openjdk:17-slim
COPY target/app.jar /app.jar
ENTRYPOINT ["java", "-jar", "/app.jar"]
# 不再依赖服务器上的 Tomcat 版本`,
    failureCase: 'Docker 容器内时区未设置 → 日志时间比实际早8小时'
  },
  {
    concept: 'Kubernetes',
    category: 'devops',
    problem: '几十上百个微服务实例的部署、扩缩容、负载均衡、健康检查自动化',
    preSolution: 'Docker Compose / Swarm 手动部署，每个实例逐个检查',
    javaEquivalent: 'Spring Cloud 微服务集群的容器编排版',
    boundaryDiff: 'Spring Cloud 管理应用层；K8s 管理容器/Pod/Node 层; Deployment≈微服务集群',
    evolutionReason: '手动扩缩容跟不上流量变化; 滚动更新回滚太麻烦; 需要声明式基础设施',
    codeExample: `# K8s Deployment = Spring Cloud 微服务集群
apiVersion: apps/v1
kind: Deployment
spec:
  replicas: 3  # 相当于启动3个 app 实例
  template:
    spec:
      containers:
      - name: app
        image: myapp:v1
# HPA ≈ Nacos 健康检查 + 自动扩容`,
    failureCase: 'Probe 未配置导致 Pod 永远 Ready → 流量打到未完全启动的实例'
  },
  {
    concept: 'React',
    category: 'frontend',
    problem: '复杂交互界面 — 状态管理 + 组件化 + 声明式 UI',
    preSolution: 'jQuery DOM 操作 + 模板拼接，状态散落各处',
    javaEquivalent: 'Spring MVC + Thymeleaf 的 SPA 化',
    boundaryDiff: 'Spring MVC 服务端渲染每次全页刷新；React 客户端增量更新 Virtual DOM',
    evolutionReason: 'SPA 需要前端管理复杂状态; 服务端渲染的交互延迟太大',
    codeExample: `// React 组件 = Spring Controller + Thymeleaf 模板的客户端版本
function UserProfile({ userId }) {
    const [user, setUser] = useState(null);
    useEffect(() => { fetchUser(userId).then(setUser); }, [userId]);
    return <div>{user?.name}</div>;
}
// 相当于 @GetMapping("/user") + ModelAndView, 但不用刷新页面`,
    failureCase: 'useEffect 缺少依赖数组 → 无限循环请求后端 API → 打挂服务'
  },
  {
    concept: 'Vue',
    category: 'frontend',
    problem: '渐进式前端框架 — 从 jQuery 迁移到组件化',
    preSolution: 'jQuery + 模板引擎',
    javaEquivalent: 'Spring MVC + JSP 标签库 → Vue 组件',
    boundaryDiff: 'Vue 的响应式系统自动跟踪依赖，无需手动 setState; SFC 单文件组件',
    evolutionReason: 'React 学习曲线陡峭; Vue 更接近传统 HTML/CSS/JS 分离的开发习惯',
    codeExample: `<!-- Vue SFC = JSP 模板 + Controller 在一个文件里 -->
<template>
  <div>{{ user.name }}</div>
</template>
<script setup>
import { ref, onMounted } from 'vue'
const user = ref({})
onMounted(async () => { user.value = await fetchUser() })
</script>`,
    failureCase: 'ref 解包后丢失响应式 → 数据更新但 UI 不刷新'
  },
  {
    concept: 'Vite',
    category: 'build',
    problem: '前端开发构建速度 — 告别 Webpack 的缓慢冷启动',
    preSolution: 'Webpack 打包所有模块 → 全量编译',
    javaEquivalent: 'Maven incremental compilation + HotSwap',
    boundaryDiff: 'Vite 原生 ESM + esbuild 预构建; Webpack 需要 loader 链',
    evolutionReason: '大项目 Webpack 冷启动 2-5 分钟; HMR 也慢; esbuild 用 Go 写的比 JS 快 100 倍',
    codeExample: `// Vite 配置 = Maven 的 pom.xml 但极简
export default defineConfig({
  plugins: [vue()],
  server: { port: 3000 }  // npm run dev 秒启动
})
// Webpack 则需要 entry/output/loader/plugin 几十行`,
    failureCase: '依赖 CJS 模块未预构建 → 浏览器报错 "require is not defined"'
  },
  {
    concept: 'GraphQL',
    category: 'api',
    problem: 'REST API 过度获取/不足获取 — 前端只想要 3 个字段但接口返回 30 个',
    preSolution: 'REST API 为每个页面定制 endpoint 或用 ?fields= 参数',
    javaEquivalent: 'Spring MVC @RestController 的按需查询版 → 一个 endpoint 替代 N 个',
    boundaryDiff: 'GraphQL 把查询控制权给前端; REST 的 BFF 层仍需后端配合',
    evolutionReason: '移动端带宽敏感; 多端（iOS/Android/Web）字段需求不同; BFF 维护成本高',
    codeExample: `// GraphQL query = REST 的定制化 @RequestParam
query { user(id: 1) { name avatar } }
// 相当于 GET /api/users/1?fields=name,avatar
// 但不需要后端为每个组合写 Controller`,
    failureCase: 'N+1 查询 → 100 条评论触发 101 次数据库查询 → 内存打满'
  }
];

// 初始化已知类比映射
for (const preset of PRESET_ANALOGIES) {
  KNOWN_ANALOGIES.set(preset.concept.toLowerCase(), preset);
}

/**
 * 核心映射接口：对给定概念生成 Java 类比卡。
 *
 * @param {Object} input
 * @param {string} input.concept - 概念名称（如 "Nacos"）
 * @param {string} [input.description] - 概念描述
 * @param {string} [input.category] - 分类（infra/devops/frontend/api/build/database/other）
 * @param {string} [input.problem] - 它要解决的工程问题
 * @returns {Object} 类比卡对象
 *
 * Java 类比：
 *   mapAnalogy() ≈ Spring 的 BeanFactory.getBean() —
 *   通过概念名称查找已知映射，未知则创建占位卡等待后续填充。
 */
function mapAnalogy(input = {}) {
  const concept = String(input.concept || '').trim();
  if (!concept) {
    throw Object.assign(new Error('concept is required'), { code: 'MISSING_CONCEPT' });
  }

  const key = concept.toLowerCase();
  const log = input.logger || createLogger({ root: input.root || process.cwd(), module: 'analogy' });

  // 命中已知类比映射表
  if (KNOWN_ANALOGIES.has(key)) {
    const known = KNOWN_ANALOGIES.get(key);
    log.ok('map.hit', { decision: 'preset_match', reason: `${concept} found in preset analogies`, extra: { source: 'preset' } });
    return {
      id: `ja_${crypto.randomUUID()}`,
      concept,
      category: known.category,
      problem: known.problem,
      preSolution: known.preSolution,
      javaEquivalent: known.javaEquivalent,
      boundaryDiff: known.boundaryDiff,
      evolutionReason: known.evolutionReason,
      codeExample: known.codeExample || null,
      failureCase: known.failureCase || null,
      source: 'preset',
      mappedAt: nowIso()
    };
  }

  // 尝试从类比链推理：查看概念是否与某个阶段有关联
  const chainMatch = JAVA_ANALOGY_CHAIN.find(
    (stage) => stage.name.toLowerCase().includes(key) || key.includes(stage.name.toLowerCase())
  );

  if (chainMatch) {
    log.ok('map.chain_infer', { decision: 'chain_inference', reason: `${concept} matches chain stage ${chainMatch.name}`, extra: { source: 'chain_inference' } });
    return {
      id: `ja_${crypto.randomUUID()}`,
      concept,
      category: input.category || 'other',
      problem: chainMatch.problem,
      preSolution: chainMatch.preSolution,
      javaEquivalent: chainMatch.name,
      boundaryDiff: chainMatch.constraint,
      evolutionReason: `${chainMatch.keyInnovation} → 引出 ${concept}`,
      codeExample: null,
      failureCase: null,
      source: 'chain_inference',
      mappedAt: nowIso()
    };
  }

  // 占位卡：未知概念，等待手动填充
  log.warn('map.miss', { reason: `${concept} not found in presets or chain`, extra: { source: 'placeholder' } });
  return {
    id: `ja_${crypto.randomUUID()}`,
    concept,
    category: input.category || 'other',
    problem: input.problem || `[待填充] ${concept} 解决了什么工程问题？`,
    preSolution: input.preSolution || '[待填充] 没有它时怎么解决的？',
    javaEquivalent: '[待填充] Java/Spring 体系中最近似的方案是什么？',
    boundaryDiff: '[待填充] 新旧方案的边界差异在哪？',
    evolutionReason: '[待填充] 为什么会出现这个演化？',
    codeExample: null,
    failureCase: null,
    source: 'placeholder',
    mappedAt: nowIso()
  };
}

/**
 * 获取类比链：Java 工程体系的完整演化路径。
 * 返回每个阶段的描述和关键知识。
 */
function getAnalogyChain() {
  return JAVA_ANALOGY_CHAIN.map((stage, index) => ({
    ...stage,
    order: index + 1,
    // 当排序键
    key: `chain_${index + 1}_${stage.stage}`
  }));
}

/**
 * 使用自定义类比映射扩展已知映射表。
 * 不覆盖已有的 preset 映射。
 */
function registerAnalogy(concept, mapping) {
  const key = String(concept || '').toLowerCase().trim();
  if (!key) return false;
  if (KNOWN_ANALOGIES.has(key)) return false; // 已有预设，不覆盖
  KNOWN_ANALOGIES.set(key, mapping);
  return true;
}

/**
 * 批量类比：对一组概念调用 mapAnalogy。
 * @param {Array<{concept, description, category}>} items
 * @returns {Array} 类比卡数组
 */
function mapBatch(items) {
  if (!Array.isArray(items)) return [];
  return items.map((item) => mapAnalogy(item));
}

module.exports = {
  mapAnalogy,
  getAnalogyChain,
  registerAnalogy,
  mapBatch,
  JAVA_ANALOGY_CHAIN,
  KNOWN_ANALOGIES
};
