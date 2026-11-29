import { useState, type FormEvent } from "react";
import {
  Check,
  ChevronDown,
  Eye,
  Gift,
  Heart,
  MessageCircle,
  MoreHorizontal,
  Radio,
  Send,
  Share2,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import "./_group.css";

type ChatMessage = {
  name: string;
  text: string;
  color: string;
  time?: string;
};

const initialMessages: ChatMessage[] = [
  { name: "Akinyi", text: "Good evening Nia, joining from Kilimani", color: "text-white", time: "9:42" },
  { name: "Nia Wanjiku", text: "Karibu! How has your week been?", color: "text-[#ffd700]", time: "9:43" },
  { name: "Kevin M.", text: "Mombasa checking in from the coast", color: "text-white", time: "9:43" },
  { name: "System", text: "Wanjiru joined the room", color: "text-emerald-300", time: "9:44" },
  { name: "Wanjiru", text: "The stories tonight are everything", color: "text-white", time: "9:44" },
  { name: "Sam", text: "Sending good energy from Nakuru", color: "text-white", time: "9:45" },
];

const reactions = ["❤️", "🔥", "😍", "💯", "👑"];
const giftOptions = [
  { name: "Rose", value: "KES 50", Icon: Heart },
  { name: "Golden star", value: "KES 150", Icon: Radio },
  { name: "Spotlight", value: "KES 300", Icon: Gift },
];

export function Responsive() {
  const [followed, setFollowed] = useState(false);
  const [muted, setMuted] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [shareCopied, setShareCopied] = useState(false);
  const [giftOpen, setGiftOpen] = useState(false);
  const [giftSent, setGiftSent] = useState("");
  const [message, setMessage] = useState("");
  const [messages, setMessages] = useState(initialMessages);
  const [reactionCount, setReactionCount] = useState(23);

  function sendMessage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = message.trim();
    if (!text) return;
    setMessages((current) => [...current, { name: "You", text, color: "text-white", time: "now" }]);
    setMessage("");
  }

  function shareRoom() {
    setShareCopied(true);
    window.setTimeout(() => setShareCopied(false), 1800);
  }

  return (
    <div className="relative flex h-[100dvh] min-h-[600px] w-full overflow-hidden bg-[#080606] font-sans text-white">
      <main className="relative flex min-w-0 flex-1 flex-col">
        <header className="relative z-20 flex min-h-[62px] shrink-0 items-center justify-between gap-2 border-b border-white/[0.07] bg-[#100c0c] px-3 py-2.5 sm:px-5">
          <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
            <button
              aria-label="Close live room"
              className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-white/65 transition hover:bg-white/10 hover:text-white"
              onClick={() => setChatOpen(false)}
              type="button"
            >
              <X size={17} />
            </button>
            <div className="relative grid h-9 w-9 shrink-0 place-items-center rounded-full bg-gradient-to-br from-[#e49c79] via-[#8b0000] to-[#310909] text-[11px] font-bold ring-1 ring-[#ffd700]/50">
              NW
              <span className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-[#100c0c] bg-emerald-400" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <p className="truncate text-[13px] font-semibold tracking-[-0.01em]">Nia Wanjiku</p>
                <span className="hidden rounded-sm border border-[#ffd700]/35 px-1 py-0.5 text-[8px] font-bold uppercase tracking-[0.12em] text-[#ffd700] sm:inline">18+</span>
              </div>
              <p className="truncate text-[10px] text-white/50 sm:text-[11px]">Late night chat · Nairobi, KE</p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <span className="inline-flex h-7 items-center gap-1.5 rounded-full border border-[#ff4e4e]/20 bg-[#8b0000]/25 px-2.5 text-[9px] font-bold tracking-[0.12em] text-[#ff8a81]">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#ff6155]" />
              LIVE
            </span>
            <span className="inline-flex h-7 items-center gap-1.5 rounded-full bg-white/[0.07] px-2.5 text-[10px] tabular-nums text-white/75">
              <Eye size={12} className="text-white/55" /> 1,284
            </span>
            <button
              aria-label={shareCopied ? "Room link copied" : "Share live room"}
              className="grid h-8 w-8 place-items-center rounded-full text-white/65 transition hover:bg-white/10 hover:text-white"
              onClick={shareRoom}
              type="button"
            >
              {shareCopied ? <Check size={15} className="text-emerald-300" /> : <Share2 size={15} />}
            </button>
            <button
              aria-label={muted ? "Turn sound on" : "Mute sound"}
              className="grid h-8 w-8 place-items-center rounded-full text-white/65 transition hover:bg-white/10 hover:text-white"
              onClick={() => setMuted((current) => !current)}
              type="button"
            >
              {muted ? <VolumeX size={16} /> : <Volume2 size={16} />}
            </button>
            <button aria-label="More room options" className="hidden h-8 w-8 place-items-center rounded-full text-white/60 transition hover:bg-white/10 hover:text-white sm:grid" type="button">
              <MoreHorizontal size={17} />
            </button>
          </div>
        </header>

        <section className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden bg-[#100d0d]">
          <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_48%_42%,rgba(103,24,21,0.44),transparent_54%),linear-gradient(135deg,#170d0c_0%,#090707_48%,#170c0c_100%)]" />
          <div className="absolute inset-x-0 top-0 h-24 bg-gradient-to-b from-black/40 to-transparent" />
          <div className="absolute inset-x-0 bottom-0 h-48 bg-gradient-to-t from-black/70 via-black/25 to-transparent" />
          <div className="absolute left-[12%] top-[20%] h-44 w-44 rounded-full bg-[#8b0000]/10 blur-3xl" />
          <div className="absolute bottom-[15%] right-[10%] h-52 w-52 rounded-full bg-[#ffd700]/[0.035] blur-3xl" />

          <div className="relative z-10 flex w-full max-w-[760px] flex-col items-center px-6 text-center">
            <div className="relative mb-5 grid h-[112px] w-[112px] place-items-center rounded-full border border-[#ffd700]/30 bg-gradient-to-br from-[#77392f] via-[#4a1212] to-[#1b0909] shadow-[0_0_0_10px_rgba(255,215,0,0.035),0_20px_70px_rgba(0,0,0,0.45)] sm:h-[140px] sm:w-[140px]">
              <span className="font-serif text-[38px] font-semibold tracking-[-0.07em] text-[#ffe9c2] sm:text-[48px]">NW</span>
              <span className="absolute -bottom-1 -right-1 grid h-8 w-8 place-items-center rounded-full border-2 border-[#100d0d] bg-[#8b0000] text-[#ffd700]">
                <Radio size={13} />
              </span>
            </div>
            <span className="mb-3 inline-flex items-center gap-2 text-[9px] font-semibold uppercase tracking-[0.28em] text-[#ffd700]/75">
              <span className="h-px w-6 bg-[#ffd700]/45" /> Live from Nairobi <span className="h-px w-6 bg-[#ffd700]/45" />
            </span>
            <h1 className="font-serif text-[25px] font-medium tracking-[-0.03em] text-white/95 sm:text-[34px]">A little room to unwind</h1>
            <p className="mt-2 max-w-[340px] text-[11px] leading-relaxed text-white/55 sm:text-[13px]">
              Join Nia for a relaxed late-night conversation. Keep it kind, keep it consensual.
            </p>
            <div className="mt-5 flex items-center gap-2 rounded-full border border-white/[0.09] bg-black/20 px-3 py-1.5 text-[10px] text-white/55">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
              Stream connection is steady
            </div>
          </div>

          <div className="absolute bottom-4 left-3 z-10 flex items-center gap-2 rounded-xl border border-white/[0.08] bg-black/35 px-3 py-2 backdrop-blur-sm sm:bottom-5 sm:left-5">
            <div className="grid h-7 w-7 place-items-center rounded-full bg-[#8b0000]/55 text-[9px] font-bold text-[#ffd700]">NW</div>
            <div>
              <p className="text-[10px] font-semibold">Nia Wanjiku</p>
              <p className="text-[9px] text-white/45">Host · Nairobi</p>
            </div>
          </div>
          <div className="absolute bottom-4 right-3 z-10 flex items-center gap-1.5 rounded-full bg-black/35 px-2.5 py-1.5 text-[9px] text-white/55 sm:bottom-5 sm:right-5">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" /> HD · Stable
          </div>
        </section>

        <footer className="relative z-20 flex shrink-0 flex-col gap-2 border-t border-white/[0.07] bg-[#100c0c] px-3 pb-[max(12px,env(safe-area-inset-bottom))] pt-2.5 sm:flex-row sm:items-center sm:justify-between sm:gap-4 sm:px-5 sm:py-3">
          <div className="flex items-center justify-between gap-1 sm:max-w-[300px] sm:flex-1 sm:justify-start sm:gap-3">
            {reactions.map((reaction, index) => (
              <button
                aria-label={`Send ${["heart", "fire", "smile", "hundred", "crown"][index]} reaction`}
                className="grid h-9 min-w-9 place-items-center rounded-full text-[17px] transition hover:scale-110 hover:bg-white/[0.07] active:scale-95 sm:h-10 sm:min-w-10 sm:text-[19px]"
                key={reaction}
                onClick={() => setReactionCount((count) => count + 1)}
                type="button"
              >
                {reaction}
              </button>
            ))}
            <span className="ml-1 hidden text-[9px] text-white/35 sm:inline">{reactionCount} reactions</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              className="inline-flex h-9 flex-1 items-center justify-center gap-2 rounded-full bg-[#8b0000] px-4 text-[11px] font-semibold shadow-[inset_0_1px_0_rgba(255,255,255,0.13)] transition hover:bg-[#a10b0b] sm:flex-none sm:px-5"
              onClick={() => setGiftOpen(true)}
              type="button"
            >
              <Gift size={14} /> Send a gift
            </button>
            <button
              className={`inline-flex h-9 flex-1 items-center justify-center gap-2 rounded-full border px-4 text-[11px] font-semibold transition sm:flex-none sm:px-5 ${followed ? "border-[#ffd700]/35 bg-[#ffd700]/10 text-[#ffd700]" : "border-white/10 bg-white/[0.06] text-white/85 hover:bg-white/10"}`}
              onClick={() => setFollowed((current) => !current)}
              type="button"
            >
              {followed ? <Check size={14} /> : <Heart size={14} />}
              {followed ? "Following" : "Follow"}
            </button>
            <button
              aria-expanded={chatOpen}
              aria-label={chatOpen ? "Close live chat" : "Open live chat"}
              className="relative grid h-9 w-10 shrink-0 place-items-center rounded-full border border-white/10 bg-white/[0.06] text-white/85 transition hover:bg-white/10 md:hidden"
              onClick={() => setChatOpen((current) => !current)}
              type="button"
            >
              {chatOpen ? <ChevronDown size={16} /> : <MessageCircle size={16} />}
              {!chatOpen && <span className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-[#ffd700]" />}
            </button>
          </div>
        </footer>
      </main>

      <aside className="hidden w-[330px] shrink-0 flex-col border-l border-[#8b0000]/20 bg-[#100c0c] md:flex lg:w-[360px]">
        <ChatPanel messages={messages} message={message} setMessage={setMessage} sendMessage={sendMessage} />
      </aside>

      {chatOpen && (
        <div className="absolute inset-x-0 bottom-0 top-[62px] z-30 bg-black/55 backdrop-blur-[2px] md:hidden" onClick={() => setChatOpen(false)}>
          <section
            aria-label="Live chat"
            className="absolute inset-x-0 bottom-0 flex h-[min(72dvh,560px)] flex-col rounded-t-[22px] border-t border-[#8b0000]/35 bg-[#100c0c] shadow-[0_-18px_60px_rgba(0,0,0,0.45)]"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="mx-auto mt-2 h-1 w-9 rounded-full bg-white/20" />
            <ChatPanel messages={messages} message={message} setMessage={setMessage} sendMessage={sendMessage} mobile />
          </section>
        </div>
      )}

      {giftOpen && (
        <div className="absolute inset-0 z-40 flex items-end justify-center bg-black/65 p-3 backdrop-blur-sm sm:items-center" onClick={() => setGiftOpen(false)}>
          <section aria-label="Choose a gift" className="w-full max-w-[390px] rounded-2xl border border-[#ffd700]/15 bg-[#171010] p-4 shadow-2xl sm:p-5" onClick={(event) => event.stopPropagation()}>
            <div className="mb-4 flex items-start justify-between">
              <div>
                <p className="text-[13px] font-semibold">Send Nia a little something</p>
                <p className="mt-1 text-[10px] text-white/45">Choose a gift · Kenyan shillings</p>
              </div>
              <button aria-label="Close gifts" className="grid h-7 w-7 place-items-center rounded-full text-white/55 hover:bg-white/10" onClick={() => setGiftOpen(false)} type="button"><X size={15} /></button>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {giftOptions.map(({ name, value, Icon }) => (
                <button
                  className="flex min-h-[92px] flex-col items-center justify-center gap-2 rounded-xl border border-white/[0.09] bg-white/[0.035] text-center transition hover:border-[#ffd700]/40 hover:bg-[#ffd700]/[0.06]"
                  key={name}
                  onClick={() => {
                    setGiftSent(name);
                    setGiftOpen(false);
                  }}
                  type="button"
                >
                  <Icon size={19} className="text-[#ffd700]" />
                  <span className="text-[10px] font-medium">{name}</span>
                  <span className="text-[9px] text-white/45">{value}</span>
                </button>
              ))}
            </div>
            <p className="mt-3 text-center text-[9px] text-white/35">Prototype only · no payment will be made</p>
          </section>
        </div>
      )}

      {giftSent && (
        <div className="pointer-events-none absolute bottom-24 left-1/2 z-50 -translate-x-1/2 rounded-full border border-[#ffd700]/25 bg-[#25190d] px-4 py-2 text-[11px] text-[#ffe9b0] shadow-xl sm:bottom-20">
          {giftSent} gift sent to Nia
          <button className="pointer-events-auto ml-2 text-white/40 hover:text-white" onClick={() => setGiftSent("")} type="button" aria-label="Dismiss gift message"><X size={12} /></button>
        </div>
      )}
    </div>
  );
}

function ChatPanel({
  messages,
  message,
  setMessage,
  sendMessage,
  mobile = false,
}: {
  messages: ChatMessage[];
  message: string;
  setMessage: (value: string) => void;
  sendMessage: (event: FormEvent<HTMLFormElement>) => void;
  mobile?: boolean;
}) {
  return (
    <>
      <header className={`flex shrink-0 items-center justify-between border-b border-white/[0.07] px-4 ${mobile ? "py-3" : "py-3.5"}`}>
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-[12px] font-semibold">Live chat</h2>
            <span className="rounded-full bg-[#8b0000]/25 px-1.5 py-0.5 text-[8px] font-semibold uppercase tracking-[0.09em] text-[#ff9c93]">Room</span>
          </div>
          <p className="mt-0.5 text-[9px] text-white/40">A welcoming space for everyone</p>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-white/[0.05] px-2.5 py-1.5 text-[10px] tabular-nums text-white/65">
          <Eye size={12} className="text-white/40" /> 1,284
        </span>
      </header>
      <div className="flex min-h-0 flex-1 flex-col">
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-3.5 py-4">
          {messages.map((item, index) => (
            <div className="flex gap-2.5" key={`${item.name}-${index}`}>
              <div className={`mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-full text-[8px] font-bold ${item.name === "System" ? "bg-emerald-400/10 text-emerald-300" : item.name === "Nia Wanjiku" ? "bg-[#8b0000]/45 text-[#ffd700]" : "bg-white/[0.08] text-white/65"}`}>
                {item.name === "System" ? <Radio size={11} /> : item.name.split(" ").map((part) => part[0]).slice(0, 2).join("")}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline gap-2">
                  <span className={`text-[10px] font-semibold ${item.color}`}>{item.name}</span>
                  {item.time && <span className="text-[8px] text-white/25">{item.time}</span>}
                </div>
                <p className="mt-0.5 break-words text-[11px] leading-[1.55] text-white/70">{item.text}</p>
              </div>
            </div>
          ))}
        </div>
        <div className="shrink-0 border-t border-white/[0.07] p-3">
          <form className="flex items-center gap-2" onSubmit={sendMessage}>
            <input
              aria-label="Write a chat message"
              className="h-10 min-w-0 flex-1 rounded-full border border-white/[0.09] bg-black/25 px-4 text-[11px] text-white outline-none placeholder:text-white/35 focus:border-[#8b0000]/70"
              maxLength={180}
              onChange={(event) => setMessage(event.target.value)}
              placeholder="Say something kind…"
              value={message}
            />
            <button aria-label="Send message" className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-[#8b0000] text-white transition hover:bg-[#a10b0b] disabled:cursor-not-allowed disabled:opacity-45" disabled={!message.trim()} type="submit">
              <Send size={14} />
            </button>
          </form>
          <p className="mt-2 px-1 text-[9px] text-white/30">Be respectful. Report anything that crosses the line.</p>
        </div>
      </div>
    </>
  );
}
