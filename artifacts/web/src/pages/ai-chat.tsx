import { useState, useRef, useEffect, useCallback } from "react";
import {
  useListOpenaiConversations,
  useCreateOpenaiConversation,
  useDeleteOpenaiConversation,
  useGetOpenaiConversation,
  getListOpenaiConversationsQueryKey,
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import type { OpenaiConversation, OpenaiMessage } from "@workspace/api-client-react";
import { getBaseUrl } from "@workspace/api-client-react";

// SSE streaming: fetch the chat endpoint manually
async function* streamChat(
  conversationId: number,
  content: string,
  token: string,
): AsyncGenerator<string> {
  const base = getBaseUrl();
  const res = await fetch(`${base}/openai/conversations/${conversationId}/messages`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ content }),
  });

  if (!res.ok || !res.body) {
    throw new Error(`Request failed: ${res.status}`);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buf = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    const lines = buf.split("\n");
    buf = lines.pop() ?? "";
    for (const line of lines) {
      if (line.startsWith("data: ")) {
        try {
          const json = JSON.parse(line.slice(6));
          if (json.content) yield json.content as string;
          if (json.done) return;
        } catch {
          // skip
        }
      }
    }
  }
}

function getToken(): string {
  return localStorage.getItem("accessToken") ?? "";
}

interface ChatMessageBubble {
  role: "user" | "assistant";
  content: string;
  streaming?: boolean;
}

function MessageBubble({ msg }: { msg: ChatMessageBubble }) {
  const isUser = msg.role === "user";
  return (
    <div className={`flex ${isUser ? "justify-end" : "justify-start"}`}>
      <div
        className={`max-w-[75%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${
          isUser
            ? "bg-indigo-600 text-white"
            : "bg-white border border-zinc-200 text-zinc-800"
        } ${msg.streaming ? "animate-pulse" : ""}`}
      >
        <pre className="whitespace-pre-wrap font-sans">{msg.content}</pre>
        {msg.streaming && <span className="ml-1 inline-block h-3 w-1.5 bg-current opacity-70 animate-ping" />}
      </div>
    </div>
  );
}

function ConversationView({
  conversation,
  onDeleted,
}: {
  conversation: OpenaiConversation;
  onDeleted: () => void;
}) {
  const { data } = useGetOpenaiConversation(conversation.id);
  const deleteMutation = useDeleteOpenaiConversation();
  const qc = useQueryClient();

  const [messages, setMessages] = useState<ChatMessageBubble[]>([]);
  const [input, setInput] = useState("");
  const [streaming, setStreaming] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  // Hydrate from server on load
  useEffect(() => {
    if (data?.messages) {
      setMessages(
        data.messages.map((m: OpenaiMessage) => ({ role: m.role as "user" | "assistant", content: m.content })),
      );
    }
  }, [data]);

  // Scroll to bottom on new messages
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const send = useCallback(async () => {
    const text = input.trim();
    if (!text || streaming) return;
    setInput("");
    setMessages((prev) => [...prev, { role: "user", content: text }]);
    setStreaming(true);

    const placeholder: ChatMessageBubble = { role: "assistant", content: "", streaming: true };
    setMessages((prev) => [...prev, placeholder]);

    try {
      for await (const chunk of streamChat(conversation.id, text, getToken())) {
        setMessages((prev) => {
          const last = prev[prev.length - 1];
          if (last?.role === "assistant") {
            return [...prev.slice(0, -1), { ...last, content: last.content + chunk, streaming: true }];
          }
          return prev;
        });
      }
    } catch {
      setMessages((prev) => {
        const last = prev[prev.length - 1];
        if (last?.role === "assistant") {
          return [...prev.slice(0, -1), { ...last, content: "⚠️ Something went wrong. Please try again.", streaming: false }];
        }
        return prev;
      });
    }

    setMessages((prev) => {
      const last = prev[prev.length - 1];
      if (last?.role === "assistant") {
        return [...prev.slice(0, -1), { ...last, streaming: false }];
      }
      return prev;
    });
    setStreaming(false);
  }, [input, streaming, conversation.id]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      send();
    }
  };

  const handleDelete = async () => {
    await deleteMutation.mutateAsync({ id: conversation.id });
    await qc.invalidateQueries({ queryKey: getListOpenaiConversationsQueryKey() });
    onDeleted();
  };

  return (
    <div className="flex h-full flex-col">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-zinc-200 bg-white px-6 py-3">
        <h2 className="text-sm font-semibold text-zinc-900 truncate">{conversation.title}</h2>
        <button
          onClick={handleDelete}
          className="text-xs text-zinc-400 hover:text-red-500 transition-colors"
        >
          Delete
        </button>
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto bg-zinc-50 px-6 py-4 space-y-3">
        {messages.length === 0 && (
          <div className="flex h-full flex-col items-center justify-center gap-2 text-center">
            <p className="text-2xl">🤖</p>
            <p className="text-sm font-medium text-zinc-700">I'm your LifeFlow AI assistant</p>
            <p className="text-xs text-zinc-400 max-w-xs">
              Ask me about your calendar, emails, tasks, or anything else. I have context about your upcoming events and recent inbox.
            </p>
          </div>
        )}
        {messages.map((msg, i) => (
          <MessageBubble key={i} msg={msg} />
        ))}
        <div ref={bottomRef} />
      </div>

      {/* Input */}
      <div className="border-t border-zinc-200 bg-white px-4 py-3">
        <div className="flex items-end gap-2">
          <textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Ask me anything… (Enter to send)"
            rows={1}
            disabled={streaming}
            className="flex-1 resize-none rounded-xl border border-zinc-200 bg-zinc-50 px-4 py-2.5 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-indigo-400 focus:outline-none focus:ring-1 focus:ring-indigo-400 disabled:opacity-50"
            style={{ minHeight: "42px", maxHeight: "120px" }}
          />
          <button
            onClick={send}
            disabled={streaming || !input.trim()}
            className="rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-40 transition-colors"
          >
            {streaming ? "…" : "Send"}
          </button>
        </div>
      </div>
    </div>
  );
}

const STARTERS = [
  "What's on my calendar this week?",
  "Summarize my recent emails",
  "What do I have today?",
  "Any important emails I should know about?",
];

export default function AiChatPage() {
  const { data: convList, isLoading } = useListOpenaiConversations();
  const createMutation = useCreateOpenaiConversation();
  const qc = useQueryClient();
  const [selectedId, setSelectedId] = useState<number | null>(null);

  const conversations = convList ?? [];
  const selected = conversations.find((c) => c.id === selectedId) ?? null;

  const createNew = useCallback(
    async (title: string) => {
      const conv = await createMutation.mutateAsync({ data: { title } });
      await qc.invalidateQueries({ queryKey: getListOpenaiConversationsQueryKey() });
      setSelectedId(conv.id);
    },
    [createMutation, qc],
  );

  const handleNew = () => createNew(`Chat ${new Date().toLocaleTimeString()}`);

  return (
    <div className="flex h-full flex-col">
      {/* Top bar */}
      <div className="flex items-center justify-between border-b border-zinc-200 bg-white px-6 py-3">
        <h1 className="text-lg font-semibold text-zinc-900">AI Assistant</h1>
        <button
          onClick={handleNew}
          disabled={createMutation.isPending}
          className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
        >
          + New Chat
        </button>
      </div>

      <div className="flex flex-1 overflow-hidden">
        {/* Sidebar */}
        <div className="w-64 shrink-0 overflow-y-auto border-r border-zinc-200 bg-white">
          {isLoading ? (
            <div className="p-4 text-sm text-zinc-400">Loading…</div>
          ) : conversations.length === 0 ? (
            <div className="p-6 text-center">
              <p className="text-xs text-zinc-500 mb-4">No conversations yet</p>
              <div className="space-y-2">
                {STARTERS.map((s) => (
                  <button
                    key={s}
                    onClick={() => createNew(s)}
                    className="w-full text-left text-xs rounded-lg border border-zinc-200 px-3 py-2 text-zinc-600 hover:bg-zinc-50"
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div>
              {conversations.map((c) => (
                <button
                  key={c.id}
                  onClick={() => setSelectedId(c.id)}
                  className={`w-full text-left px-4 py-3 border-b border-zinc-100 transition-colors hover:bg-zinc-50 ${
                    selectedId === c.id ? "bg-indigo-50 border-l-2 border-l-indigo-500" : ""
                  }`}
                >
                  <p className="text-xs font-medium text-zinc-800 truncate">{c.title}</p>
                  <p className="text-[10px] text-zinc-400 mt-0.5">
                    {new Date(c.createdAt).toLocaleDateString()}
                  </p>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Chat area */}
        <div className="flex-1 overflow-hidden">
          {selected ? (
            <ConversationView
              key={selected.id}
              conversation={selected}
              onDeleted={() => setSelectedId(null)}
            />
          ) : (
            <div className="flex h-full flex-col items-center justify-center gap-4 p-8 text-center">
              <div className="rounded-full bg-indigo-100 p-4">
                <span className="text-3xl">🤖</span>
              </div>
              <div>
                <h2 className="text-base font-semibold text-zinc-800">LifeFlow AI</h2>
                <p className="mt-1 text-xs text-zinc-500 max-w-xs">
                  Your personal assistant with context about your calendar events and emails
                </p>
              </div>
              <div className="grid grid-cols-2 gap-2 w-full max-w-sm">
                {STARTERS.map((s) => (
                  <button
                    key={s}
                    onClick={() => createNew(s)}
                    className="rounded-xl border border-zinc-200 px-3 py-2.5 text-xs text-left text-zinc-600 hover:bg-zinc-50 hover:border-indigo-300 transition-colors"
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
