"""Offline educational langchain.tools shim supporting @tool decorator."""
import inspect
from typing import Any, Callable, Dict, Optional


class StructuredTool:
    def __init__(self, func: Callable, name: Optional[str] = None, description: Optional[str] = None):
        self.func = func
        self.name = name or func.__name__
        self.description = (description if description is not None else (func.__doc__ or "")).strip()
        self.__name__ = self.name
        self.__doc__ = func.__doc__
        self.signature = inspect.signature(func)
        self.args_schema = self._build_schema()

    def _build_schema(self) -> Dict[str, Any]:
        props: Dict[str, Any] = {}
        required = []
        for param_name, param in self.signature.parameters.items():
            ann = param.annotation
            t = "string"
            if ann is int:
                t = "integer"
            elif ann is float:
                t = "number"
            elif ann is bool:
                t = "boolean"
            elif ann is list:
                t = "array"
            elif ann is dict:
                t = "object"
            props[param_name] = {"type": t}
            if param.default is inspect.Parameter.empty:
                required.append(param_name)
        return {
            "type": "object",
            "properties": props,
            "required": required,
        }

    def invoke(self, tool_input: Any) -> Any:
        if isinstance(tool_input, dict):
            return self.func(**tool_input)
        return self.func(tool_input)

    def __call__(self, *args, **kwargs):
        return self.func(*args, **kwargs)

    def __repr__(self) -> str:
        return f"StructuredTool(name={self.name!r}, args={list(self.signature.parameters.keys())})"


def tool(func: Optional[Callable] = None, *, name: Optional[str] = None, description: Optional[str] = None):
    """Wrap a Python function as an Agent-callable tool (LangChain @tool compatible)."""
    if callable(func):
        return StructuredTool(func, name=name, description=description)

    def decorator(fn: Callable) -> StructuredTool:
        return StructuredTool(fn, name=name, description=description)

    return decorator
