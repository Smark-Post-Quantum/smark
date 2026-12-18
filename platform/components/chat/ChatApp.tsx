"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { PublicModel } from "@/lib/models";
import { Markdown, CopyButton } from "./MarkdownView";
import { deleteChat, listChats, putChat, uid, wipeChats, type Chat, type Msg } from "./store";
import s from "./chat.module.css";

type Trial = { left: number; total: number; dailyEmpty: boolean };
type Info = { ready: boolean; default: string; models: PublicModel[] };

const SUGGESTIONS = [
  "Explain how a hash function works, like I'm twelve",
  "What is a post-quantum signature, in three sentences?",
  "Why can a stock's price move while its exchange is closed?",
];
const NAV = [
  { href: "/#how", label: "How it works" },
  { href: "/#receipts", label: "Receipts" },
  { href: "/#desk", label: "Desk" },
  { href: "/#chain", label: "On-chain" },
];

const newChat = (model: string): Chat => ({ id: uid(), title: "New chat", model, messages: [], updatedAt: Date.now() });

/** Reads the streamed reply (OpenAI-style SSE) and reports text and reasoning as they arrive. */
async function readStream(r: Response, on: (d: { content?: string; reasoning?: string }) => void) {
  const reader = r.body!.getReader(), dec = new TextDecoder();
  let buf = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let i;
    while ((i = buf.indexOf("\n\n")) >= 0) {
      const ev = buf.slice(0, i).trim();
      buf = buf.slice(i + 2);
      if (!ev.startsWith("data:") || ev.includes("[DONE]")) continue;
      try {
        const d = JSON.parse(ev.slice(5)).choices?.[0]?.delta;
        if (d) on({ content: d.content, reasoning: d.reasoning_content });
      } catch {}
    }
  }
}

export default function ChatApp() {
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [info, setInfo] = useState<Info | null>(null);
  const [trial, setTrial] = useState<Trial | null>(null);
  const [chats, setChats] = useState<Chat[]>([]);
  const [chat, setChat] = useState<Chat | null>(null);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [side, setSide] = useState(false);
  const abort = useRef<AbortController | null>(null);
  const end = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);

  // same theme switch as the SMARK site (localStorage "theme")
  useEffect(() => {
    try { if (localStorage.getItem("theme") === "dark") setTheme("dark"); } catch {}
  }, []);
  const flipTheme = () => {
    const t = theme === "dark" ? "light" : "dark";
    setTheme(t);
    try { localStorage.setItem("theme", t); } catch {}
  };

  const loadTrial = useCallback(() => fetch("/api/trial", { cache: "no-store" }).then((r) => r.json()).then(setTrial).catch(() => {}), []);
  useEffect(() => {
    fetch("/api/chat/models", { cache: "no-store" }).then((r) => r.json()).then((i: Info) => {
      setInfo(i);
      setChat((c) => c ?? newChat(i.default));
    }).catch(() => setInfo({ ready: false, default: "", models: [] }));
    loadTrial();
    listChats().then(setChats).catch(() => {});
  }, [loadTrial]);
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [chat?.messages]);

  const save = useCallback(async (c: Chat) => {
    await putChat(c).catch(() => {});
    setChats(await listChats().catch(() => []));
  }, []);

  const send = async (text: string) => {
    const t = text.trim();
    if (!t || busy || !chat || !info?.ready) return;
    const user: Msg = { id: uid(), role: "user", content: t };
    const bot: Msg = { id: uid(), role: "assistant", content: "", model: chat.model };
    let cur: Chat = { ...chat, title: chat.messages.length ? chat.title : t.slice(0, 60), messages: [...chat.messages, user, bot], updatedAt: Date.now() };
    setChat(cur); setInput(""); setBusy(true);
    const patch = (p: Partial<Msg>) => {
      cur = { ...cur, messages: cur.messages.map((m) => (m.id === bot.id ? { ...m, ...p } : m)) };
      setChat(cur);
    };
    const ac = new AbortController();
    abort.current = ac;
    try {
      const history = cur.messages.filter((m) => m.id !== bot.id && !m.error && m.content).map((m) => ({ role: m.role, content: m.content }));
      const r = await fetch("/api/chat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ model: chat.model, messages: history }), signal: ac.signal });
      if (!r.ok || !r.body) throw new Error((await r.json().catch(() => ({}))).error?.message || `Request failed (${r.status})`);
      let content = "", reasoning = "";
      await readStream(r, (d) => {
        if (d.content) content += d.content;
        if (d.reasoning) reasoning += d.reasoning;
        patch({ content, reasoning: reasoning || undefined });
      });
      if (!content && !reasoning) patch({ error: "The model sent an empty reply. Try again or pick another model." });
    } catch (e) {
      if ((e as Error).name !== "AbortError") patch({ error: (e as Error).message });
    } finally {
      setBusy(false);
      abort.current = null;
      loadTrial();
      save(cur);
    }
  };

  const open = (c: Chat) => { if (!busy) { setChat(c); setSide(false); } };
  const fresh = () => { if (!busy && info) { setChat(newChat(chat?.model || info.default)); setSide(false); box.current?.focus(); } };
  const remove = async (id: string) => {
    await deleteChat(id).catch(() => {});
    setChats(await listChats().catch(() => []));
    if (chat?.id === id && info) setChat(newChat(chat.model));
  };
  const wipe = async () => {
    if (!confirm("Delete every chat saved in this browser?")) return;
    await wipeChats().catch(() => {});
    setChats([]);
    if (info) setChat(newChat(chat?.model || info.default));
  };

  const left = trial?.left ?? null;
  const out = left === 0;
  const ready = !!info?.ready;
  const msgs = chat?.messages ?? [];

  return (
    <div className={s.root} data-theme={theme}>
      <header className={s.top}>
        <a className={s.brand} href="/"><img src="/site/logo.svg" alt="" width={24} height={24} />SMARK</a>
        <nav className={s.nav} aria-label="Main">
          {NAV.map((n) => <a key={n.href} href={n.href}>{n.label}</a>)}
          <a href="/chat" aria-current="page" className={s.on}>Chat</a>
        </nav>
        <div className={s.topAct}>
          <button className={s.iconBtn} type="button" onClick={() => setSide((v) => !v)} aria-label="Chats" data-only="mobile">☰</button>
          <button className={s.iconBtn} type="button" onClick={flipTheme} aria-label="Switch theme">
            <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></svg>
          </button>
        </div>
      </header>

      <div className={s.body}>
        <aside className={s.side} data-open={side}>
          <button className={s.btn} type="button" onClick={fresh} disabled={busy}>+ New chat</button>
          <p className={s.sideK}>History <span>(this browser only)</span></p>
          <ul className={s.list}>
            {chats.map((c) => (
              <li key={c.id} data-on={c.id === chat?.id}>
                <button type="button" onClick={() => open(c)} title={c.title}>{c.title}</button>
                <button type="button" className={s.del} onClick={() => remove(c.id)} aria-label={`Delete ${c.title}`}>×</button>
              </li>
            ))}
            {!chats.length && <li className={s.empty}>No saved chats yet.</li>}
          </ul>
          {!!chats.length && <button className={s.link} type="button" onClick={wipe}>Delete all chats</button>}
          <p className={s.note}>Your prompts go to the model host under SMARK&apos;s key, without your IP, browser or wallet. SMARK keeps no prompt and no reply.</p>
        </aside>

        <main className={s.main}>
          <div className={s.bar}>
            <label className={s.pick}>
              <span>Model</span>
              <select value={chat?.model || ""} disabled={busy || !info} onChange={(e) => chat && setChat({ ...chat, model: e.target.value })}>
                {info?.models.map((m) => <option key={m.id} value={m.id}>{m.name} · {m.maker}</option>)}
              </select>
            </label>
            <span className={s.trial} data-out={out}>
              {left == null ? "" : out ? (trial?.dailyEmpty ? "Today's free prompts are used up" : "Free prompts used up") : `${left} of ${trial?.total} free prompts left`}
            </span>
          </div>

          <div className={s.scroll}>
            {info && !ready && (
              <div className={s.notice} role="status">
                <b>Chat is not switched on yet.</b> The server has no model host key (NVIDIA_API_KEY). Once the owner adds it, chat works here with no sign-up.
              </div>
            )}
            {!msgs.length ? (
              <div className={s.hello}>
                <p className={s.tag}>Free AI chat</p>
                <h1>Ask anything.</h1>
                <p className={s.sub}>Open models, free for {trial?.total ?? 30} prompts in this browser. No wallet, no account. History stays on this device.</p>
                <div className={s.sugs}>
                  {SUGGESTIONS.map((g) => <button key={g} type="button" disabled={!ready || busy || out} onClick={() => send(g)}>{g}</button>)}
                </div>
              </div>
            ) : (
              <div className={s.msgs}>
                {msgs.map((m) => (
                  <div key={m.id} className={s.msg} data-role={m.role}>
                    {m.role === "user" ? <div className={s.userText}>{m.content}</div> : (
                      <div className={s.botText}>
                        {m.reasoning && (
                          <details className={s.think} open={!m.content}>
                            <summary>Reasoning</summary>
                            <div>{m.reasoning}</div>
                          </details>
                        )}
                        {m.content ? <Markdown text={m.content} /> : !m.error && busy && <span className={s.dots} aria-label="Thinking"><i /><i /><i /></span>}
                        {m.error && <p className={s.err} role="alert">{m.error}</p>}
                        {m.content && !busy && (
                          <div className={s.meta}>
                            <span>{info?.models.find((x) => x.id === m.model)?.name ?? m.model}</span>
                            <CopyButton text={m.content} />
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                ))}
                <div ref={end} />
              </div>
            )}
          </div>

          <form className={s.composer} onSubmit={(e) => { e.preventDefault(); send(input); }}>
            <textarea
              ref={box} rows={1} value={input} maxLength={20000}
              placeholder={!ready ? "Chat is not switched on yet" : out ? "Your free prompts are used up" : "Message SMARK chat…"}
              disabled={!ready || out}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(input); } }}
            />
            {busy
              ? <button className={s.send} type="button" onClick={() => abort.current?.abort()}>Stop</button>
              : <button className={s.send} type="submit" disabled={!ready || out || !input.trim()}>Send</button>}
          </form>
          <p className={s.fine}>Answers can be wrong. Nothing here is investment advice.</p>
        </main>
      </div>
    </div>
  );
}
