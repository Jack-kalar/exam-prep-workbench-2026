"""Python runner & AST exam-trap checker for Exam Prep Workbench."""
import ast
import io
import json
import sys
import time
import traceback
from contextlib import redirect_stderr, redirect_stdout


def inspect_ast(source: str, lab_id: str):
    warnings = []
    try:
        tree = ast.parse(source)
    except SyntaxError as e:
        return warnings, f"SyntaxError (第 {e.lineno} 行): {e.msg}"

    for node in ast.walk(tree):
        # 1. Forbid eval / exec (Z9 requirement 5)
        if isinstance(node, ast.Call) and isinstance(node.func, ast.Name) and node.func.id in ("eval", "exec"):
            warnings.append({
                "severity": "error",
                "line": getattr(node, "lineno", 0),
                "message": f"检测到禁止使用的 `{node.func.id}()`！考纲明确禁止用 eval/exec 执行不可信输入，请改用注册表查表调用。",
            })
        # 2. Catch classic exam reference bug: type(e).name instead of type(e).__name__
        if (
            isinstance(node, ast.Attribute)
            and node.attr == "name"
            and isinstance(node.value, ast.Call)
            and isinstance(node.value.func, ast.Name)
            and node.value.func.id == "type"
        ):
            warnings.append({
                "severity": "error",
                "line": getattr(node, "lineno", 0),
                "message": "考场高频坑点：检测到 `type(e).name`！Python 类型对象没有 `.name` 属性，应写成 `type(e).__name__`。",
            })
        # 3. Check @tool functions have a docstring (Z4 / AF35)
        if isinstance(node, ast.FunctionDef):
            has_tool_dec = any(
                (isinstance(d, ast.Name) and d.id == "tool")
                or (isinstance(d, ast.Call) and isinstance(d.func, ast.Name) and d.func.id == "tool")
                for d in node.decorator_list
            )
            if has_tool_dec and not ast.get_docstring(node):
                warnings.append({
                    "severity": "warning",
                    "line": getattr(node, "lineno", 0),
                    "message": f"工具函数 `{node.name}` 缺少 docstring！模型依赖 docstring 判断何时调用及参数含义（综 4 / 填 35 考点）。",
                })
    return warnings, None


def main():
    raw = sys.stdin.read()
    payload = json.loads(raw)
    user_code = payload.get("code", "")
    test_code = payload.get("testCode", "")
    lab_id = payload.get("labId", "freeform")
    run_tests = bool(payload.get("runTests", False))

    ast_warnings, syntax_err = inspect_ast(user_code, lab_id)
    start = time.perf_counter()

    if syntax_err:
        print(json.dumps({
            "ok": False,
            "stdout": "",
            "stderr": syntax_err,
            "exitCode": 1,
            "durationMs": round((time.perf_counter() - start) * 1000, 1),
            "astWarnings": ast_warnings,
            "tests": [],
            "trace": [],
        }, ensure_ascii=False))
        return

    stdout_buf = io.StringIO()
    stderr_buf = io.StringIO()
    ns = {"__name__": "__main__"}

    # Pre-inject MockChatModel as `model` for LangChain exam labs so user code matching Z4/V17 runs directly
    if lab_id in ("lab-langchain-score", "lab-langchain-order"):
        try:
            from langchain.agents import MockChatModel
            ns["model"] = MockChatModel(model="exam-mock-gpt")
        except Exception:
            pass
    if lab_id == "lab-langchain-order":
        def _default_lookup(order_id: str) -> str:
            if order_id == "TIMEOUT":
                raise TimeoutError("upstream order service timeout")
            orders = {"A17": "已出餐，待取餐", "B02": "制作中"}
            if order_id not in orders:
                raise KeyError(order_id)
            return orders[order_id]
        ns["lookup"] = _default_lookup

    exit_code = 0
    tests = []
    trace = []

    try:
        with redirect_stdout(stdout_buf), redirect_stderr(stderr_buf):
            exec(compile(user_code, "<student_code.py>", "exec"), ns)
    except Exception:
        exit_code = 1
        stderr_buf.write(traceback.format_exc())

    # Capture any agent trace from user execution
    if "result" in ns and isinstance(ns["result"], dict) and isinstance(ns["result"].get("trace"), list):
        trace = ns["result"]["trace"]
    elif "trace" in ns and isinstance(ns["trace"], list):
        trace = ns["trace"]

    # Run lab automated test suite if requested and user code executed cleanly
    if run_tests and test_code and exit_code == 0:
        test_ns = dict(ns)
        test_ns["__USER_SOURCE__"] = user_code
        test_ns["__AST_WARNINGS__"] = ast_warnings
        test_ns["__TESTS__"] = []
        test_ns["__TRACE__"] = trace

        def _record(name, passed, detail=""):
            test_ns["__TESTS__"].append({
                "name": str(name),
                "passed": bool(passed),
                "detail": str(detail),
            })

        test_ns["record_test"] = _record
        test_stdout = io.StringIO()
        try:
            with redirect_stdout(test_stdout), redirect_stderr(stderr_buf):
                exec(compile(test_code, "<lab_tests.py>", "exec"), test_ns)
            tests = test_ns.get("__TESTS__", [])
            if test_ns.get("__TRACE__"):
                trace = test_ns["__TRACE__"]
            if test_stdout.getvalue().strip():
                stdout_buf.write("\n--- 评测输出 ---\n" + test_stdout.getvalue())
        except Exception:
            exit_code = 1
            stderr_buf.write("\n[测试执行异常]\n" + traceback.format_exc())

    all_passed = (exit_code == 0) and (not run_tests or (len(tests) > 0 and all(t["passed"] for t in tests)))

    print(json.dumps({
        "ok": all_passed,
        "stdout": stdout_buf.getvalue(),
        "stderr": stderr_buf.getvalue(),
        "exitCode": exit_code,
        "durationMs": round((time.perf_counter() - start) * 1000, 1),
        "astWarnings": ast_warnings,
        "tests": tests,
        "trace": trace,
    }, ensure_ascii=False))


if __name__ == "__main__":
    main()
