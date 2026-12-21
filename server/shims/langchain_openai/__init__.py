"""Offline educational langchain_openai shim."""
from langchain.agents import MockChatModel


class ChatOpenAI(MockChatModel):
    pass
