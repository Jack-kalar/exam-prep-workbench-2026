"""Offline educational langchain_core.messages shim."""
from typing import Any, Dict, List, Optional


class BaseMessage:
    type: str = "base"

    def __init__(self, content: str, id: Optional[str] = None, **kwargs):
        self.content = content
        self.id = id
        for k, v in kwargs.items():
            setattr(self, k, v)

    def __repr__(self) -> str:
        return f"{self.__class__.__name__}(content={self.content!r})"


class SystemMessage(BaseMessage):
    type = "system"


class HumanMessage(BaseMessage):
    type = "human"


class AIMessage(BaseMessage):
    type = "ai"

    def __init__(self, content: str, tool_calls: Optional[List[Dict[str, Any]]] = None, id: Optional[str] = None, **kwargs):
        super().__init__(content=content, id=id, **kwargs)
        self.tool_calls = tool_calls or []


class ToolMessage(BaseMessage):
    type = "tool"

    def __init__(self, content: str, name: str = "", id: Optional[str] = None, **kwargs):
        super().__init__(content=content, id=id, **kwargs)
        self.name = name
