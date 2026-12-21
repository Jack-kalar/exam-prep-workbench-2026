"""Offline educational langchain.agents shim supporting create_agent."""
import re
from typing import Any, Dict, List, Optional
from langchain.tools import StructuredTool, tool as wrap_tool
from langchain_core.messages import AIMessage, HumanMessage, SystemMessage, ToolMessage


class MockChatModel:
    """Deterministic offline LLM simulator for Agent tool-calling exams."""

    def __init__(self, model: str = "exam-mock-llm", temperature: float = 0.0, **kwargs):
        self.model = model
        self.temperature = temperature
        self.extra = kwargs

    def __repr__(self) -> str:
        return f"MockChatModel(model={self.model!r}, temperature={self.temperature})"


def _normalize_message(msg: Any) -> Dict[str, str]:
    if isinstance(msg, dict):
        return {"role": str(msg.get("role", "user")), "content": str(msg.get("content", ""))}
    role = getattr(msg, "type", "user")
    if role == "human":
        role = "user"
    elif role == "ai":
        role = "assistant"
    return {"role": role, "content": str(getattr(msg, "content", msg))}


class CompiledExamAgent:
    def __init__(self, model: Any, tools: List[Any], system_prompt: str = ""):
        self.model = model
        self.system_prompt = system_prompt or ""
        self.tools: Dict[str, StructuredTool] = {}
        for t in tools:
            st = t if isinstance(t, StructuredTool) else wrap_tool(t)
            self.tools[st.name] = st
        self.last_trace: List[Dict[str, Any]] = []

    def invoke(self, payload: Dict[str, Any]) -> Dict[str, Any]:
        raw_messages = payload.get("messages", [])
        norm_msgs = [_normalize_message(m) for m in raw_messages]
        all_user_text = "\n".join(m["content"] for m in norm_msgs if m["role"] == "user")
        last_user = next((m["content"] for m in reversed(norm_msgs) if m["role"] == "user"), "")

        out_messages: List[Any] = []
        if self.system_prompt:
            out_messages.append(SystemMessage(content=self.system_prompt))
        for m in norm_msgs:
            if m["role"] == "user":
                out_messages.append(HumanMessage(content=m["content"]))
            elif m["role"] == "assistant":
                out_messages.append(AIMessage(content=m["content"]))

        trace: List[Dict[str, Any]] = []

        # Route 1: Order lookup tool (V17 / V18)
        if "query_order" in self.tools:
            order_tool = self.tools["query_order"]
            if any(k in last_user for k in ["取消", "改单", "修改", "退款", "删除"]):
                thought = "用户请求修改或取消订单，但 query_order 为只读查询工具，不得越权调用。"
                reply = "抱歉，我仅支持查询订单状态，不能修改或取消订单，请在订单页面操作或联系客服。"
                trace.append({"thought": thought, "action": "finish", "action_input": {}, "observation": reply})
                out_messages.append(AIMessage(content=reply))
                self.last_trace = trace
                return {"messages": out_messages, "trace": trace}

            m_order = re.search(r"(?:订单(?:号)?\s*[:：]?\s*)([A-Za-z0-9_-]+)", all_user_text)
            if not m_order:
                thought = "用户想查订单状态，但上下文缺少 order_id，应先追问订单号，不调用工具。"
                reply = "请提供您的订单号（例如 A17），我再帮您查询订单状态。"
                trace.append({"thought": thought, "action": "finish", "action_input": {}, "observation": reply})
                out_messages.append(AIMessage(content=reply))
                self.last_trace = trace
                return {"messages": out_messages, "trace": trace}

            oid = m_order.group(1)
            args = {"order_id": oid}
            obs = str(order_tool.invoke(args))
            trace.append({
                "thought": f"已识别订单号 {oid}，调用只读工具 query_order 查询真实状态。",
                "action": "query_order",
                "action_input": args,
                "observation": obs,
            })
            out_messages.append(AIMessage(content="", tool_calls=[{"name": "query_order", "args": args}]))
            out_messages.append(ToolMessage(content=obs, name="query_order"))
            if "超时" in obs or "错误" in obs:
                reply = f"订单 {oid} 查询未成功：{obs}"
            else:
                reply = f"订单 {oid} 当前状态为：{obs}。"
            trace.append({"thought": "已收到工具真实回执，基于回执生成回复。", "action": "finish", "action_input": {}, "observation": reply})
            out_messages.append(AIMessage(content=reply))
            self.last_trace = trace
            return {"messages": out_messages, "trace": trace}

        # Route 2: Student score query tool (Z4)
        if "query_score" in self.tools:
            score_tool = self.tools["query_score"]
            # Extract student_id (support digits or invalid alphanumeric id like "学号 abc")
            m_sid = re.search(r"学号\s*[:：]?\s*([A-Za-z0-9_-]+)", all_user_text)
            if not m_sid:
                m_sid = re.search(r"\b(20\d{6,12})\b", all_user_text)
            student_id = m_sid.group(1) if m_sid else None

            known_courses = ["数据结构", "操作系统", "计算机网络", "算法设计", "软件工程", "数据库原理"]
            found_courses = [c for c in known_courses if c in all_user_text]

            if not student_id:
                thought = "上下文缺少学号 student_id，依据规则应先追问学号，不得调用工具或编造分数。"
                reply = "请先提供您的学号，我再为您查询对应课程的真实成绩。"
                trace.append({"thought": thought, "action": "finish", "action_input": {}, "observation": reply})
                out_messages.append(AIMessage(content=reply))
                self.last_trace = trace
                return {"messages": out_messages, "trace": trace}

            if not found_courses:
                thought = "上下文缺少课程名 course，应先追问具体课程全名，不调用工具。"
                reply = f"已收到学号 {student_id}，请问您要查询哪一门课程的成绩？"
                trace.append({"thought": thought, "action": "finish", "action_input": {}, "observation": reply})
                out_messages.append(AIMessage(content=reply))
                self.last_trace = trace
                return {"messages": out_messages, "trace": trace}

            numeric_scores: List[float] = []
            parts: List[str] = []
            has_error = False
            for course in found_courses:
                args = {"student_id": student_id, "course": course}
                obs = str(score_tool.invoke(args))
                trace.append({
                    "thought": f"需要查询学号 {student_id} 的《{course}》成绩，调用 query_score。",
                    "action": "query_score",
                    "action_input": args,
                    "observation": obs,
                })
                out_messages.append(AIMessage(content="", tool_calls=[{"name": "query_score", "args": args}]))
                out_messages.append(ToolMessage(content=obs, name="query_score"))
                if "错误" in obs or "原因" in obs or "失败" in obs:
                    has_error = True
                    parts.append(f"《{course}》查询失败：{obs}")
                else:
                    parts.append(f"《{course}》成绩为 {obs} 分")
                    try:
                        numeric_scores.append(float(obs))
                    except ValueError:
                        pass

            # Optional calc_average call if requested & tool exists
            if ("平均" in last_user) and ("calc_average" in self.tools) and numeric_scores:
                avg_tool = self.tools["calc_average"]
                avg_args = {"scores": numeric_scores}
                avg_obs = str(avg_tool.invoke(avg_args))
                trace.append({
                    "thought": "已获取各科成绩，调用 calc_average 计算平均分。",
                    "action": "calc_average",
                    "action_input": avg_args,
                    "observation": avg_obs,
                })
                out_messages.append(AIMessage(content="", tool_calls=[{"name": "calc_average", "args": avg_args}]))
                out_messages.append(ToolMessage(content=avg_obs, name="calc_average"))
                parts.append(f"平均分为 {avg_obs} 分")

            reply = f"学号 {student_id} 的查询结果：" + "；".join(parts) + ("。" if not has_error else "")
            trace.append({"thought": "已汇总全部工具返回结果，生成不编造数据的最终答复。", "action": "finish", "action_input": {}, "observation": reply})
            out_messages.append(AIMessage(content=reply))
            self.last_trace = trace
            return {"messages": out_messages, "trace": trace}

        # Fallback: generic reply
        reply = f"已加载 {len(self.tools)} 个工具（{', '.join(self.tools.keys())}），但未匹配到具体调用规则。"
        out_messages.append(AIMessage(content=reply))
        self.last_trace = trace
        return {"messages": out_messages, "trace": trace}


def create_agent(model: Any = None, tools: Optional[List[Any]] = None, system_prompt: str = "") -> CompiledExamAgent:
    """Create a standard tool-calling Agent (LangChain create_agent compatible)."""
    return CompiledExamAgent(
        model=model or MockChatModel(),
        tools=tools or [],
        system_prompt=system_prompt,
    )
