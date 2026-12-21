# 项目实训 · 备考与编程实战工作台（2026-12-21 十日通关版）

参考 OpenMAIC Pro 工作台风格重构的「项目实训」专属备考网站与代码实战环境，专为 **2026 年 12 月 21 日 – 12 月 30 日 10 天学完并做完全部内容**、**12 月 31 日 – 1 月 6 日巩固复练与三套全真模拟**、**2027 年 1 月 7 日冲刺 100 分** 设计。

## 一键访问（线上手机 / 电脑云端版 & 本地离线版）

- **方式一（线上公网版，手机与电脑通用，推荐）**：
  - 线上地址：`https://exam-prep-workbench-2026.jackcalor-exam.workers.dev`
  - 点击右上角 **「云同步」** 设置或复制带 `?sync=<口令>` 的专属链接发到手机浏览器，做题进度、错题集、代码草稿与实验通关状态会自动保存至 **Cloudflare KV** 并跨设备实时同步。
  - 线上版在浏览器内自动运行 **Pyodide Python 3.12（含离线 LangChain/LangGraph 仿真库）** 与 **浏览器端 Git 沙箱**，手机与电脑打开即练。
  - 重新部署线上版本：
    ```powershell
    pnpm run cf:deploy
    ```
- **方式二（本地双击即用）**：双击本目录下的 `启动备考工作台.bat`，会自动启动本地 Python/Git 编译服务并在浏览器打开 `http://127.0.0.1:3456`。
- **方式三（命令行）**：
  ```powershell
  npm start
  ```
- **开发调试模式**（前后端热更新）：
  ```powershell
  npm run dev
  ```

## 目录结构（按学习顺序组织）

```text
2026-12-21_项目实训备考工作台/
├── 启动备考工作台.bat               # Windows 一键启动并打开网页
├── content/                        # 完整 Markdown 讲义与全部原始题库（学习顺序编排）
│   ├── 00 备考路线（12月21日–30日冲刺版）.md
│   ├── 00 备考路线（原21天参考版）.md
│   ├── 01 软件开发过程讲义.md
│   ├── 02 Agent 入门讲义.md
│   ├── 03 综合题拆解与手写练习.md
│   ├── 04 编程实战与编译器实验指南.md
│   └── 考试样题/
│       ├── 选择题.md               # 35 软件 + 68 Agent = 103 题
│       ├── 填空题.md               # 34 软件(61空) + 70 Agent(90空) = 104 题(151空)
│       ├── 简答题.md               # 18 软件 + 26 Agent = 44 题
│       └── 综合题.md               # 9 道综合/编程大题
├── server/                         # 本地 Python 3 编译器、LangChain/LangGraph 离线仿真与 Git 沙箱
│   ├── index.mjs                   # HTTP API + 静态站点服务（端口 3456）
│   ├── labs.mjs                    # 9 个交互式实验与 33 项自动化评测用例
│   ├── runner.py                   # Python 执行器 + AST 考场高频坑点静态检查
│   └── shims/                      # 离线零配置 langchain / langgraph 教学运行库
├── src/                            # OpenMAIC 风格 React + TypeScript + CodeMirror 6 前端
└── data/progress.json              # 学习进度与代码草稿自动落盘备份
```

## 核心特性

1. **12/21–12/30 十日通关计划 + 12/31–01/06 巩固模拟**：全部 260 道原题与 30 道变式精确无遗漏地按学习顺序编排进前 10 天；后 7 天安排软件/Agent 二刷、错题清零、编程闭卷盲写与 3 套 100 分全真模拟卷。
2. **真实本地 Python 3 编译器 + 自动评测台**：
   - 内置 **CodeMirror 6** 代码编辑器，支持 `① 参考运行 → ② 挖空补全 → ③ 空白手写` 三阶段渐进手写训练。
   - 内置离线 **LangChain (`@tool`, `create_agent`)** 与 **LangGraph (`StateGraph`, `add_messages`, `MemorySaver`, `interrupt`)** 仿真运行库，无需 API Key 即可跑通综 4、V17、V24，并实时可视化 **Thought → Action → Observation** 执行轨迹。
   - 自动进行 **AST 静态考场排雷**（实时拦截 `eval`/`exec`、`type(e).name` 笔误、缺少 `docstring`）。
3. **真实隔离 Git 交互终端沙箱**：支持在浏览器内手敲完成 `软件简 1 (master)` 和 `变式 V4 (main)` 的 6 步首次推送，实时可视化「工作区 → 暂存区 → 本地仓库 → 远程仓库」四区状态。
4. **双栏联动体验**：无论阅读 Markdown 讲义还是刷题/模拟考，都可以一键在右侧分栏展开嵌入式编译器，写完跑通测试后一键填入答题框。
5. **云端 + 本地多重进度保存**：线上版自动同步至 Cloudflare KV（支持自定义口令与 `?sync=<code>` 一键跨端链接），本地版同步至 `localStorage` 与 `data/progress.json`，并支持随时导出/导入 JSON 备份。
