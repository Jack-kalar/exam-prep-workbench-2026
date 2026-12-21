export type QuestionType = 0 | 1 | 2 | 3 | 4; // 0:选择 1:填空 2:简答 3:综合 4:变式

export interface QuizItem {
  id: string;
  t: QuestionType;
  q: string;
  opts?: string[];
  nb: number;
  ans: string;
  more?: string;
  m: string;
  question?: string;
  ref?: string;
  src?: string[];
}

export interface ModuleInfo {
  name: string;
  list: string[];
}

export interface DayPlan {
  index: number;
  date: string;
  dateLabel: string;
  weekday: string;
  phase: 0 | 1;
  name: string;
  goal: string;
  modules: string[];
  list: string[];
  v: string[];
  labs: string[];
  exam: boolean;
  mockId?: string;
}

export interface MarkdownDoc {
  id: string;
  code: string;
  name: string;
  subtitle: string;
  file: string;
  markdown: string;
}

export interface ExamData {
  meta: {
    startDate: string;
    sprintEndDate: string;
    examDate: string;
    totalOriginal: number;
    totalVariants: number;
    totalBlanks: number;
    generatedAt: string;
  };
  quiz: Record<string, QuizItem>;
  modules: Record<string, ModuleInfo>;
  hints: Record<string, string>;
  start: string[];
  days: DayPlan[];
  docs: MarkdownDoc[];
  questionLabs: Record<string, string>;
}

export interface LabDefinition {
  id: string;
  order: number;
  dayIndex: number;
  dateLabel: string;
  kind: 'git' | 'python';
  title: string;
  shortTitle: string;
  badge: string;
  difficulty: string;
  estimatedMinutes: number;
  questionIds: string[];
  summary: string;
  checklist: string[];
  quickCommands?: string[];
  templates?: {
    reference: string;
    guided: string;
    blank: string;
  };
}

export interface AstWarning {
  severity: 'error' | 'warning';
  line: number;
  message: string;
}

export interface TestCaseResult {
  name: string;
  passed: boolean;
  detail: string;
}

export interface TraceStep {
  thought?: string;
  action?: string;
  action_input?: Record<string, unknown>;
  observation?: string;
}

export interface PythonRunResult {
  ok: boolean;
  stdout: string;
  stderr: string;
  exitCode: number;
  durationMs: number;
  astWarnings: AstWarning[];
  tests: TestCaseResult[];
  trace: TraceStep[];
}

export interface GitSandboxState {
  cwd: string;
  inSchool: boolean;
  defaultBranch: 'master' | 'main';
  initialized: boolean;
  branch: string | null;
  remotes: string[];
  untracked: string[];
  modified: string[];
  staged: string[];
  commits: string[];
  pushedCommits: string[];
  stepsDone: {
    cdSchool: boolean;
    gitInit: boolean;
    gitAdd: boolean;
    gitCommit: boolean;
    gitRemoteAdd: boolean;
    gitPushU: boolean;
  };
}

export interface PracticeRun {
  key: string;
  name: string;
  list: string[];
  order: Record<string, number[]>;
  pos: number;
  exam: boolean;
  sub: boolean;
  g: Record<string, 0 | 1>;
  vals: Record<string, (string | number)[]>;
  open: Record<string, boolean>;
  guessed: Record<string, boolean>;
  startedAt?: number;
}

export interface ProgressState {
  hist: Record<string, 0 | 1>;
  runs: Record<string, PracticeRun>;
  last: string;
  labsPassed: Record<string, boolean>;
  codeDrafts: Record<string, string>;
}

export type ViewId = 'plan' | 'labs' | 'notes' | 'bank' | 'exam' | 'retry' | 'practice';
