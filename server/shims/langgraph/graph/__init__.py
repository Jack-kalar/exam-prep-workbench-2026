"""Offline educational langgraph.graph shim."""
from copy import deepcopy
from typing import Any, Callable, Dict, List, Optional, get_args, get_origin, get_type_hints

START = "__start__"
END = "__end__"


def add_messages(left: Optional[List[Any]], right: Optional[List[Any]]) -> List[Any]:
    """Append new messages, or update existing message in-place when same id matches (LangGraph semantics)."""
    result = list(left or [])
    incoming = right if isinstance(right, list) else ([right] if right is not None else [])
    for msg in incoming:
        msg_id = msg.get("id") if isinstance(msg, dict) else getattr(msg, "id", None)
        if msg_id is not None:
            replaced = False
            for idx, existing in enumerate(result):
                ex_id = existing.get("id") if isinstance(existing, dict) else getattr(existing, "id", None)
                if ex_id == msg_id:
                    result[idx] = msg
                    replaced = True
                    break
            if not replaced:
                result.append(msg)
        else:
            result.append(msg)
    return result


class GraphInterrupt(Exception):
    def __init__(self, payload: Any):
        super().__init__("Graph interrupted for HITL")
        self.payload = payload


class Command:
    def __init__(self, resume: Any = None):
        self.resume = resume


_RESUME_QUEUE: List[Any] = []


def interrupt(payload: Any) -> Any:
    """Pause graph execution for Human-in-the-Loop approval, returning resumed input on replay."""
    if _RESUME_QUEUE:
        return _RESUME_QUEUE.pop(0)
    raise GraphInterrupt(payload)


class MemorySaver:
    """In-memory Checkpointer keyed by thread_id."""

    def __init__(self):
        self.storage: Dict[str, Dict[str, Any]] = {}

    def save(self, thread_id: str, state: Dict[str, Any], next_node: Optional[str], interrupt_payload: Any = None):
        self.storage[thread_id] = {
            "state": deepcopy(state),
            "next_node": next_node,
            "interrupt": interrupt_payload,
        }

    def get(self, thread_id: str) -> Optional[Dict[str, Any]]:
        return deepcopy(self.storage.get(thread_id))


class CompiledStateGraph:
    def __init__(
        self,
        state_schema: Any,
        nodes: Dict[str, Callable],
        edges: Dict[str, str],
        cond_edges: Dict[str, tuple],
        checkpointer: Optional[MemorySaver] = None,
    ):
        self.state_schema = state_schema
        self.nodes = nodes
        self.edges = edges
        self.cond_edges = cond_edges
        self.checkpointer = checkpointer
        self.reducers = self._extract_reducers(state_schema)

    def _extract_reducers(self, schema: Any) -> Dict[str, Callable]:
        reducers: Dict[str, Callable] = {}
        try:
            hints = get_type_hints(schema, include_extras=True)
        except Exception:
            hints = {}
        for k, ann in hints.items():
            meta = getattr(ann, "__metadata__", None)
            if meta:
                for item in meta:
                    if callable(item):
                        reducers[k] = item
                        break
        return reducers

    def _merge(self, state: Dict[str, Any], update: Optional[Dict[str, Any]]) -> Dict[str, Any]:
        if not update:
            return state
        merged = dict(state)
        for k, v in update.items():
            if k in self.reducers:
                merged[k] = self.reducers[k](merged.get(k), v)
            else:
                merged[k] = v
        return merged

    def invoke(self, inp: Any, config: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
        thread_id = ((config or {}).get("configurable") or {}).get("thread_id")
        if isinstance(inp, Command):
            if not self.checkpointer or not thread_id:
                raise ValueError("Resuming from interrupt requires checkpointer and configurable.thread_id")
            ckpt = self.checkpointer.get(thread_id)
            if not ckpt or not ckpt.get("next_node"):
                raise ValueError(f"No paused checkpoint found for thread_id={thread_id!r}")
            state = ckpt["state"]
            current = ckpt["next_node"]
            _RESUME_QUEUE.clear()
            _RESUME_QUEUE.append(inp.resume)
        else:
            state = {}
            if self.checkpointer and thread_id:
                prev = self.checkpointer.get(thread_id)
                if prev:
                    state = prev["state"]
            state = self._merge(state, dict(inp or {}))
            current = self.edges.get(START)

        steps = 0
        while current and current != END:
            steps += 1
            if steps > 50:
                raise RuntimeError("StateGraph exceeded maximum step limit (50)")
            node_fn = self.nodes[current]
            try:
                update = node_fn(deepcopy(state))
            except GraphInterrupt as gi:
                if self.checkpointer and thread_id:
                    self.checkpointer.save(thread_id, state, current, gi.payload)
                return {**state, "__interrupt__": gi.payload}
            state = self._merge(state, update)
            if current in self.cond_edges:
                router, mapping = self.cond_edges[current]
                route_key = router(deepcopy(state))
                current = mapping.get(route_key, route_key) if mapping else route_key
            else:
                current = self.edges.get(current, END)

        if self.checkpointer and thread_id:
            self.checkpointer.save(thread_id, state, None, None)
        return state


class StateGraph:
    def __init__(self, state_schema: Any = dict):
        self.state_schema = state_schema
        self.nodes: Dict[str, Callable] = {}
        self.edges: Dict[str, str] = {}
        self.cond_edges: Dict[str, tuple] = {}

    def add_node(self, name: str, fn: Callable):
        self.nodes[name] = fn
        return self

    def add_edge(self, src: str, dst: str):
        self.edges[src] = dst
        return self

    def add_conditional_edges(self, src: str, router: Callable, mapping: Optional[Dict[str, str]] = None):
        self.cond_edges[src] = (router, mapping)
        return self

    def compile(self, checkpointer: Optional[MemorySaver] = None) -> CompiledStateGraph:
        return CompiledStateGraph(self.state_schema, self.nodes, self.edges, self.cond_edges, checkpointer)
