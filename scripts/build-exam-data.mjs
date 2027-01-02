import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { LABS } from '../server/labs.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(__dirname, '..');
const sourceRoot = path.resolve(projectRoot, '..');
const legacyHtmlPath = path.join(sourceRoot, '开始复习.html');
const contentDir = path.join(projectRoot, 'content');
const outPath = path.join(projectRoot, 'src', 'data', 'exam-data.json');
const runtimeOutPath = path.join(projectRoot, 'src', 'data', 'runtime-bundle.json');

// 1. Extract verified 260 original + 30 variant + 30 hints + modules + mock exams from legacy curated DATA
const htmlLines = fs.readFileSync(legacyHtmlPath, 'utf8').split(/\r?\n/);
const dataLine = htmlLines.find((l) => l.includes('const DATA={'));
if (!dataLine) {
  throw new Error('Could not find const DATA={...} in 开始复习.html');
}
const jsonStr = dataLine.slice(dataLine.indexOf('{'), dataLine.lastIndexOf('}') + 1);
const legacy = JSON.parse(jsonStr);

// 1b. Apply official 2026-12-28 teacher revisions (keeps identical question IDs & blank counts so all user progress stays intact!)
legacy.quiz.SF15.ans = '<p>流程</p>\n';
legacy.hints.SF15 =
  '【老师 12/28 新调整重点】答案已由“过程”正式修正为“流程”（与软件简 2 敏捷宣言“个体和互动高于流程和工具”统一），填空请写“流程”。';

legacy.quiz.SF26.ans = '<p>整合</p>\n';
legacy.hints.SF26 =
  '【老师 12/28 新调整重点】答案已由“整合管理”正式调整为“整合”，填空请按最新标准写“整合”。';

legacy.quiz.SF30.ans = '<p>奖惩</p>\n';
legacy.hints.SF30 =
  '【老师 12/28 新调整重点】答案已由原错漏“遣散”正式修正为“奖惩”，现与软件简 15（进入、培养、奖惩、离开）完全统一！';
legacy.hints.SJ15 =
  '【已同步老师 12/28 修正】软件填空第 30 题现已正式由“遣散”改为“奖惩”，与本题（进入、培养、奖惩、离开）完全统一！';

legacy.quiz.AF43.q = 'Agent 常见的安全威胁包括提示注入、______、______和敏感信息泄露。';
legacy.quiz.AF43.nb = 2;
legacy.quiz.AF43.ans = '<p>越狱、数据污染</p>\n';
legacy.hints.AF43 =
  '【老师 12/28 新调整重点】题干已补全末尾“和敏感信息泄露”，中间两空仍填“越狱、数据污染”（对应 Agent 简 5 四类安全威胁）。';

// 1c. Sync official 6-row table under Z3 (4) 验收指标 recovered from live Feishu Wiki (2027-01-02)
const z3TableHtml =
  '<table><thead><tr><th>指标</th><th>目标值</th><th>说明</th></tr></thead><tbody>' +
  '<tr><td>Context Recall</td><td>≥0.85</td><td>标准答案信息被召回</td></tr>' +
  '<tr><td>Context Precision</td><td>≥0.75</td><td>检索结果相关性</td></tr>' +
  '<tr><td>Faithfulness</td><td>≥0.90</td><td>幻觉控制</td></tr>' +
  '<tr><td>Answer Relevance</td><td>≥0.85</td><td>答非所问控制</td></tr>' +
  '<tr><td>人工抽检通过率</td><td>≥90%</td><td>100 题测试集人工评审</td></tr>' +
  '<tr><td>首字延迟 / P95 时延</td><td>≤2s / ≤8s</td><td>体验指标</td></tr>' +
  '</tbody></table>\n';
if (!legacy.quiz.Z3.ans.includes('人工抽检通过率')) {
  legacy.quiz.Z3.ans = `${legacy.quiz.Z3.ans}${z3TableHtml}`;
}
legacy.hints.Z3 =
  '已同步补全飞书原卷第（4）问完整 6 项官方验收指标表：Context Recall ≥0.85、Context Precision ≥0.75、Faithfulness ≥0.90、Answer Relevance ≥0.85、人工抽检通过率 ≥90%、首字延迟/P95 时延 ≤2s/≤8s。';

const origIds = Object.keys(legacy.quiz).filter((id) => !id.startsWith('V'));
const varIds = Object.keys(legacy.quiz).filter((id) => id.startsWith('V'));

if (origIds.length !== 260) {
  throw new Error(`Expected 260 original questions, got ${origIds.length}`);
}
if (varIds.length !== 30) {
  throw new Error(`Expected 30 variant questions, got ${varIds.length}`);
}

// 2. Partition Day 1 (S1 + S2) cleanly by module
const d0 = legacy.days[0]; // A1 (12)
const d1 = legacy.days[1]; // S1 (20) + S2 (11)
const d2 = legacy.days[2]; // A2 + Z9 (11)
const d3 = legacy.days[3]; // S3 + S4 (28)
const d4 = legacy.days[4]; // A3 上 (25)
const d5 = legacy.days[5]; // A3 下 + Z3 (16)
const d6 = legacy.days[6]; // A4 上 (23)
const d7 = legacy.days[7]; // A4 下 + Z6 (9)
const d8 = legacy.days[8]; // A6 入门 + Z4 (15)
const d9 = legacy.days[9]; // S5 (11)
const d10 = legacy.days[10]; // S6 (17)
const d11 = legacy.days[11]; // A5 + A6 进阶 + Z8 (28)
const d12 = legacy.days[12]; // A7 + A8 + Z5 (18)
const d13 = legacy.days[13]; // A9 + Z7 (8)
const d14 = legacy.days[14]; // A10 + Z1 + Z2 (8)

const s1List = d1.list.filter((id) => legacy.quiz[id].m === 'S1');
const s2List = d1.list.filter((id) => legacy.quiz[id].m === 'S2');

// 3. Build 2026-12-21 -> 2026-12-30 (10-Day Sprint) + 2026-12-31 -> 2027-01-06 (7-Day Consolidation & Mock Exams)
const schedule = [
  // === Phase 1: 12/21 - 12/30 (10 Days: Finish ALL 260 original + 30 variants + 8 labs) ===
  {
    index: 0,
    date: '2026-12-21',
    dateLabel: '12 / 21',
    weekday: '周一',
    phase: 0,
    name: '入门双基：大模型与 Agent 四组件 + 软件与需求',
    goal: '完成 15 分钟摸底；讲清 LLM 与 Agent 的本质区别及四组件职责，掌握软件三要素、生存周期与经典三层架构。',
    modules: ['A1', 'S1'],
    list: [...d0.list, ...s1List],
    v: ['V1', 'V2', 'V3'],
    labs: [],
    exam: false,
  },
  {
    index: 1,
    date: '2026-12-22',
    dateLabel: '12 / 22',
    weekday: '周二',
    phase: 0,
    name: '工具实操：Git 版本控制 + 推理规划与最小 ReAct',
    goal: '在 Git 终端沙箱完成 School 首次推送 6 行命令；在 Python 编译器中手写并跑通最小 ReAct 主循环（综 9 / V6）。',
    modules: ['S2', 'A2', 'Z9'],
    list: [...s2List, ...d2.list],
    v: ['V4', 'V5', 'V6'],
    labs: ['lab-git-school', 'lab-react-loop'],
    exam: false,
  },
  {
    index: 2,
    date: '2026-12-23',
    dateLabel: '12 / 23',
    weekday: '周三',
    phase: 0,
    name: '团队协作与项目管理全景：敏捷 Scrum + 十大领域',
    goal: '默写敏捷宣言四项，分清 Scrum 三角色、三工作件与五环节；掌握项目三约束、五大动态过程与 5+4+1 十大领域。',
    modules: ['S3', 'S4'],
    list: [...d3.list],
    v: ['V7', 'V8'],
    labs: [],
    exam: false,
  },
  {
    index: 3,
    date: '2026-12-24',
    dateLabel: '12 / 24',
    weekday: '周四',
    phase: 0,
    name: 'RAG 检索增强全链路：建库、混合重排与 RAGAS 评估',
    goal: '区分离线索引与在线问答四阶段、三组件；理解 BGE-M3 + Qdrant + Reranker，并用 Python 实测余弦相似度与 RAGAS 四指标。',
    modules: ['A3', 'Z3'],
    list: [...d4.list, ...d5.list],
    v: ['V9', 'V10', 'V11', 'V12'],
    labs: ['lab-rag-ragas'],
    exam: false,
  },
  {
    index: 4,
    date: '2026-12-25',
    dateLabel: '12 / 25',
    weekday: '周五',
    phase: 0,
    name: '工具生态与 API 改造：MCP / Skills / 五步 SOP',
    goal: '理清 Function Calling、MCP 与 Skill 的分工；掌握传统 API 封装五步 SOP、三段式错误转译与 5000 条分页防上下文炸弹。',
    modules: ['A4', 'Z6'],
    list: [...d6.list, ...d7.list],
    v: ['V13', 'V14', 'V15', 'V16'],
    labs: ['lab-api-sop'],
    exam: false,
  },
  {
    index: 5,
    date: '2026-12-26',
    dateLabel: '12 / 26',
    weekday: '周六',
    phase: 0,
    name: '框架与编程攻坚：LangChain 成绩查询助手',
    goal: '重点代码日！在内置 LangChain 仿真运行库中独立写完 @tool、docstring、create_agent、invoke 与 4 条回归用例（综 4 / V17）。',
    modules: ['A6', 'Z4'],
    list: [...d8.list],
    v: ['V17', 'V18'],
    labs: ['lab-langchain-score', 'lab-langchain-order'],
    exam: false,
  },
  {
    index: 6,
    date: '2026-12-27',
    dateLabel: '12 / 27',
    weekday: '周日',
    phase: 0,
    name: '项目管理深水区：启动规划、沟通、风险与收尾',
    goal: '横向对比范围/时间/成本/质量规划步骤与产物，闭卷默写两份人员计划、沟通七项、风险四步、收尾六项及渠道计算。',
    modules: ['S5', 'S6'],
    list: [...d9.list, ...d10.list],
    v: ['V19', 'V20', 'V21', 'V22'],
    labs: ['lab-pm-calc'],
    exam: false,
  },
  {
    index: 7,
    date: '2026-12-28',
    dateLabel: '12 / 28',
    weekday: '周一',
    phase: 0,
    name: '状态图与长对话：上下文 200K 预算、记忆与 LangGraph',
    goal: '区分短期/长期记忆与聊天历史；跑通 LangGraph StateGraph、Checkpointer 与 interrupt 审批恢复，核算 200K 上下文预算。',
    modules: ['A5', 'A6', 'Z8'],
    list: [...d11.list],
    v: ['V23', 'V24'],
    labs: ['lab-langgraph-budget'],
    exam: false,
  },
  {
    index: 8,
    date: '2026-12-29',
    dateLabel: '12 / 29',
    weekday: '周二',
    phase: 0,
    name: '架构选型与多智能体：四大范式、阿什比定律与双链路',
    goal: '用阿什比定律解释欠设计与过设计；为新生咨询与办事画出六层图与双路径，掌握多智能体分工/通信/协调与多模态能力。',
    modules: ['A7', 'A8', 'Z5'],
    list: [...d12.list],
    v: ['V25', 'V26'],
    labs: [],
    exam: false,
  },
  {
    index: 9,
    date: '2026-12-30',
    dateLabel: '12 / 30',
    weekday: '周三',
    phase: 0,
    name: '安全上线与生产系统总装：九格防护、六模块与六层图',
    goal: '首轮收官！掌握 3×3 安全防护矩阵、上线评估门槛与灰度回滚，区分生产六模块（综 1）与小伴六层图（综 2），跑通安全护栏实验。',
    modules: ['A9', 'A10', 'Z7', 'Z1', 'Z2'],
    list: [...d13.list, ...d14.list],
    v: ['V27', 'V28', 'V29', 'V30'],
    labs: ['lab-security-eval'],
    exam: false,
  },

  // === Phase 2: 12/31 - 01/06 (7 Days: Review, Spaced Retry, Mock Exams, Closed-book Coding) ===
  {
    index: 10,
    date: '2026-12-31',
    dateLabel: '12 / 31',
    weekday: '周四',
    phase: 1,
    name: '第二轮 · 软件工程全刷与全部 103 选择速通',
    goal: '40 分钟过完 103 选择、25 分钟软件填空、55 分钟软件简答提纲、35 分钟默画综 1 与综 2，彻底夯实软件工程 87 题。',
    modules: ['S1', 'S2', 'S3', 'S4', 'S5', 'S6', 'Z1', 'Z2'],
    list: [...legacy.days[15].list],
    v: [],
    labs: ['lab-git-school'],
    exam: false,
  },
  {
    index: 11,
    date: '2027-01-01',
    dateLabel: '01 / 01',
    weekday: '周五',
    phase: 1,
    name: '全真模拟卷一 · 双架构设计（综 3 + 综 5）',
    goal: '120 分钟限时闭卷自测 43 题 / 100 分，重点检验 RAG 完整方案与咨询/办事混合架构分层答题完整性。',
    modules: ['Z3', 'Z5'],
    list: [...legacy.days[16].list],
    v: [],
    labs: ['lab-rag-ragas'],
    exam: true,
    mockId: 'mock1',
  },
  {
    index: 12,
    date: '2027-01-02',
    dateLabel: '01 / 02',
    weekday: '周六',
    phase: 1,
    name: '第二轮 · Agent 专项填空与简答攻坚',
    goal: '40 分钟默写 Agent 全部 90 个空位，75 分钟过完 26 道 Agent 简答提纲，重点复盘综 6 错误转译与综 8 200K 预算。',
    modules: ['A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7', 'A8', 'A9', 'A10', 'Z6', 'Z8'],
    list: [...legacy.days[17].list],
    v: [],
    labs: ['lab-api-sop', 'lab-langgraph-budget'],
    exam: false,
  },
  {
    index: 13,
    date: '2027-01-03',
    dateLabel: '01 / 03',
    weekday: '周日',
    phase: 1,
    name: '错题清零 + 30 道换条件变式二刷',
    goal: '先清空「待复练」列表，再二刷全部 30 道跨业务变式题，训练遇陌生场景迅速定位原题考点的迁移能力。',
    modules: ['V'],
    list: [...legacy.days[18].list],
    v: [],
    labs: ['lab-langchain-order'],
    exam: false,
  },
  {
    index: 14,
    date: '2027-01-04',
    dateLabel: '01 / 04',
    weekday: '周一',
    phase: 1,
    name: '全真模拟卷二 · 编程与上线方案（综 4 + 综 7）',
    goal: '120 分钟限时自测：综 4 直接在内置 Python 编译器手写跑通 4 条测试，综 7 闭卷默写九格防护与上线门槛。',
    modules: ['Z4', 'Z7'],
    list: [...legacy.days[19].list],
    v: [],
    labs: ['lab-langchain-score', 'lab-security-eval'],
    exam: true,
    mockId: 'mock2',
  },
  {
    index: 15,
    date: '2027-01-05',
    dateLabel: '01 / 05',
    weekday: '周二',
    phase: 1,
    name: '编程大题闭卷突击 & 高频易混歧义题总盘点',
    goal: '在空白模板下独立手写通过 Z4、Z9、V6、V17 全部代码测试；逐道复盘 12 道高频易混与原题歧义点，杜绝冤枉丢分。',
    modules: ['Z4', 'Z9'],
    list: ['Z4', 'Z9', 'V6', 'V17', 'SF15', 'SF26', 'SF30', 'AF43', 'SC3', 'SC7', 'SC16', 'SC22', 'AC17', 'AC27', 'AC58', 'AC59', 'AF27', 'AF41', 'AF44'],
    v: [],
    labs: ['lab-react-loop', 'lab-langchain-score', 'lab-langchain-order'],
    exam: false,
  },
  {
    index: 16,
    date: '2027-01-06',
    dateLabel: '01 / 06',
    weekday: '周三',
    phase: 1,
    name: '全真模拟卷三 · 双编程压轴（综 4 + 综 9）',
    goal: '考前终极验收：43 题 / 100 分，双编程题 40 分钟内独立手写跑全绿；订正后仅保留考前 45 分钟速查卡。',
    modules: ['Z4', 'Z9'],
    list: [...legacy.days[20].list],
    v: [],
    labs: ['lab-langchain-score', 'lab-react-loop'],
    exam: true,
    mockId: 'mock3',
  },
];

// Verify Phase 1 (Days 0-9) covers ALL 260 original questions & ALL 30 variants EXACTLY ONCE
const phase1Orig = schedule.slice(0, 10).flatMap((d) => d.list);
const phase1Vars = schedule.slice(0, 10).flatMap((d) => d.v);
const origSet = new Set(phase1Orig);
const varSet = new Set(phase1Vars);

if (phase1Orig.length !== 260 || origSet.size !== 260) {
  const missing = origIds.filter((id) => !origSet.has(id));
  const counts = {};
  phase1Orig.forEach((id) => (counts[id] = (counts[id] || 0) + 1));
  const dups = Object.entries(counts).filter(([, c]) => c > 1);
  throw new Error(`Phase 1 orig mismatch! total=${phase1Orig.length} unique=${origSet.size} missing=${missing} dups=${JSON.stringify(dups)}`);
}
if (phase1Vars.length !== 30 || varSet.size !== 30) {
  const missing = varIds.filter((id) => !varSet.has(id));
  throw new Error(`Phase 1 variant mismatch! total=${phase1Vars.length} unique=${varSet.size} missing=${missing}`);
}

// Verify all 3 mock exams are 43 questions / 100 points
const scoreByType = [1, 2, 5, 10, 0];
for (const d of schedule.filter((x) => x.exam)) {
  const pts = d.list.reduce((sum, id) => sum + scoreByType[legacy.quiz[id].t], 0);
  if (d.list.length !== 43 || pts !== 100) {
    throw new Error(`Mock exam ${d.name} invalid: count=${d.list.length} pts=${pts}`);
  }
}

// 4. Load all Markdown docs from project content/ directory (learning order)
const markdownDocs = [
  {
    id: 'notes0',
    code: '00',
    name: '备考路线（12/21–30 冲刺版）',
    subtitle: '10 天学完刷完 + 7 天巩固模拟，含分值拆解与易混速查',
    file: '00 备考路线（12月21日–30日冲刺版）.md',
    markdown: fs.readFileSync(path.join(contentDir, '00 备考路线（12月21日–30日冲刺版）.md'), 'utf8'),
  },
  {
    id: 'notes1',
    code: '01',
    name: '软件开发过程讲义',
    subtitle: 'S1–S6 全部 87 题：软件工程、Git、敏捷 Scrum 与项目管理',
    file: '01 软件开发过程讲义.md',
    markdown: fs.readFileSync(path.join(contentDir, '01 软件开发过程讲义.md'), 'utf8'),
  },
  {
    id: 'notes2',
    code: '02',
    name: 'Agent 入门讲义',
    subtitle: 'A1–A10 全部 164 题：推理规划、RAG、MCP/Skills、LangGraph 与安全监控',
    file: '02 Agent 入门讲义.md',
    markdown: fs.readFileSync(path.join(contentDir, '02 Agent 入门讲义.md'), 'utf8'),
  },
  {
    id: 'notes3',
    code: '03',
    name: '综合题拆解与手写练习',
    subtitle: '综 1–综 9 逐问拆解、架构图、原解勘误与闭卷代码自查',
    file: '03 综合题拆解与手写练习.md',
    markdown: fs.readFileSync(path.join(contentDir, '03 综合题拆解与手写练习.md'), 'utf8'),
  },
  {
    id: 'notes4',
    code: '04',
    name: '编程实战与编译器实验指南',
    subtitle: '8 个可运行交互实验：Python 编译器、LangChain/LangGraph 仿真与 Git 终端沙箱',
    file: '04 编程实战与编译器实验指南.md',
    markdown: fs.readFileSync(path.join(contentDir, '04 编程实战与编译器实验指南.md'), 'utf8'),
  },
  {
    id: 'notes5',
    code: '05',
    name: '考前必背速记（按题型分）',
    subtitle: '只背题目考的：103 选择 + 104 填空原词 + 44 简答采分点 + 9 综合大题模板（含 12/28 修正）',
    file: '05 考前必背速记（按题型分：选择-填空-简答-其他）.md',
    markdown: fs.readFileSync(path.join(contentDir, '05 考前必背速记（按题型分：选择-填空-简答-其他）.md'), 'utf8'),
  },
  {
    id: 'notes6',
    code: '06',
    name: '考前必背速记（按内容分）',
    subtitle: '按知识模块精简背诵：上篇软件开发 S1–S6 + 下篇 Agent 入门 A1–A10（选填简综一次打通）',
    file: '06 考前必背速记（按内容分：软件开发+Agent）.md',
    markdown: fs.readFileSync(path.join(contentDir, '06 考前必背速记（按内容分：软件开发+Agent）.md'), 'utf8'),
  },
];

// Question -> related interactive lab mapping (so Quiz view can open the right compiler side-by-side!)
const questionLabs = {
  SC1: 'lab-git-school', SC2: 'lab-git-school', SC3: 'lab-git-school', SC4: 'lab-git-school',
  SC5: 'lab-git-school', SC6: 'lab-git-school', SC7: 'lab-git-school', SC8: 'lab-git-school',
  SC9: 'lab-git-school', SC10: 'lab-git-school', SJ1: 'lab-git-school', V4: 'lab-git-school',
  Z9: 'lab-react-loop', V6: 'lab-react-loop', AJ12: 'lab-react-loop', AJ21: 'lab-react-loop',
  Z3: 'lab-rag-ragas', V11: 'lab-rag-ragas', V12: 'lab-rag-ragas', AJ3: 'lab-rag-ragas', AJ23: 'lab-rag-ragas',
  Z6: 'lab-api-sop', V15: 'lab-api-sop', V16: 'lab-api-sop', AJ14: 'lab-api-sop', AJ18: 'lab-api-sop',
  Z4: 'lab-langchain-score', V18: 'lab-langchain-score', AJ7: 'lab-langchain-score', AJ24: 'lab-langchain-score',
  V17: 'lab-langchain-order',
  SC22: 'lab-pm-calc', V20: 'lab-pm-calc', V22: 'lab-pm-calc', SJ12: 'lab-pm-calc', SJ13: 'lab-pm-calc',
  Z8: 'lab-langgraph-budget', V23: 'lab-langgraph-budget', V24: 'lab-langgraph-budget', AJ25: 'lab-langgraph-budget', AC49: 'lab-langgraph-budget', AC58: 'lab-langgraph-budget',
  Z7: 'lab-security-eval', V27: 'lab-security-eval', V28: 'lab-security-eval', AJ5: 'lab-security-eval', AJ16: 'lab-security-eval',
};

const output = {
  meta: {
    startDate: '2026-12-21',
    sprintEndDate: '2026-12-30',
    examDate: '2027-01-07',
    totalOriginal: origIds.length,
    totalVariants: varIds.length,
    totalBlanks: origIds.reduce((sum, id) => sum + (legacy.quiz[id].nb || 0), 0),
    generatedAt: new Date().toISOString(),
  },
  quiz: legacy.quiz,
  modules: legacy.modules,
  hints: legacy.hints,
  start: legacy.start,
  days: schedule,
  docs: markdownDocs,
  questionLabs,
};

fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, JSON.stringify(output, null, 2), 'utf8');

// 5. Bundle labs + Python shims + runner.py for zero-backend browser execution (Pyodide on Cloudflare Workers)
function readTree(dir, base = '') {
  const files = {};
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    const rel = base ? `${base}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      Object.assign(files, readTree(full, rel));
    } else if (entry.name.endsWith('.py')) {
      files[rel] = fs.readFileSync(full, 'utf8');
    }
  }
  return files;
}

const runtimeBundle = {
  labs: LABS,
  runnerPy: fs.readFileSync(path.join(projectRoot, 'server', 'runner.py'), 'utf8'),
  shims: readTree(path.join(projectRoot, 'server', 'shims')),
};
fs.writeFileSync(runtimeOutPath, JSON.stringify(runtimeBundle), 'utf8');

console.log(`Built ${outPath}`);
console.log(`Built ${runtimeOutPath} (${LABS.length} labs, ${Object.keys(runtimeBundle.shims).length} Python shim modules)`);
console.log(`  Original questions: ${origIds.length} (${output.meta.totalBlanks} blanks)`);
console.log(`  Variant questions:  ${varIds.length}`);
console.log(`  Sprint days (12/21–12/30): ${schedule.filter((d) => d.phase === 0).length} days covering 100% of 260 orig + 30 variants`);
console.log(`  Review & Mock days (12/31–01/06): ${schedule.filter((d) => d.phase === 1).length} days (incl. 3x 100-pt mocks)`);
console.log(`  Markdown docs: ${markdownDocs.length}`);
