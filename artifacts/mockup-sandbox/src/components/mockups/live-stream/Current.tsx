import { Eye, Gift, MessageCircle, Mic, Radio, Share2, UserPlus, Volume2 } from "lucide-react";
import "./_group.css";

const messages = [
  { name: "Nia", text: "Great to see you live!", color: "text-white" },
  { name: "Kevin", text: "Welcome from Mombasa", color: "text-white" },
  { name: "System", text: "A new viewer joined", color: "text-green-300" },
];

export function Current() {
  return (
    <div className="flex h-screen min-h-[600px] overflow-hidden bg-[#050000] font-sans text-white">
      <main className="relative flex min-w-0 flex-1 flex-col">
        <header className="z-10 flex shrink-0 items-center justify-between gap-2 bg-black/60 px-3 py-2">
          <div className="flex min-w-0 items-center gap-2">
            <span className="text-white/70" aria-label="Close stream">×</span>
            <span className="flex shrink-0 items-center gap-1 rounded-full bg-[#8b0000] px-2.5 py-1 text-[10px] font-bold">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-white" />
              LIVE
            </span>
            <div className="min-w-0">
              <p className="truncate text-xs font-bold">Nia Wanjiku</p>
              <p className="truncate text-[10px] text-white/60">Late night chat</p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <span className="flex items-center gap-1 rounded-full bg-black/40 px-2 py-1 text-[10px]">
              <Eye size={10} /> 128
            </span>
            <span className="rounded-full bg-white/10 px-2 py-1 text-[10px]">
              <Share2 size={12} />
            </span>
            <span className="rounded-full bg-white/10 p-1.5">
              <Volume2 size={12} />
            </span>
          </div>
        </header>

        <section className="relative flex min-h-0 flex-1 items-center justify-center bg-black">
          <div className="px-2 text-center text-white/25">
            <Radio className="mx-auto mb-2" size={30} />
            <p className="text-xs">Live video</p>
          </div>
        </section>

        <footer className="flex shrink-0 items-center justify-between gap-2 bg-black/60 px-3 py-3">
          <div className="flex min-w-0 flex-1 items-center justify-between gap-1 text-lg">
            <span>❤️</span><span>🔥</span><span>😍</span><span>💯</span><span>👑</span>
          </div>
          <span className="flex shrink-0 items-center gap-1 rounded-full bg-[#8b0000] px-3 py-1.5 text-[11px] font-bold">
            <Gift size={12} /> Gift
          </span>
          <span className="flex shrink-0 items-center gap-1 rounded-full bg-white/10 px-3 py-1.5 text-[11px]">
            <UserPlus size={12} /> Follow
          </span>
        </footer>
      </main>

      <aside className="flex w-72 shrink-0 flex-col border-l border-[#8b0000]/20 bg-[#0a0000]">
        <header className="flex shrink-0 items-center justify-between border-b border-[#8b0000]/20 px-3 py-2.5">
          <span className="text-xs font-bold">Live Chat</span>
          <span className="flex items-center gap-1 text-[10px] text-white/60"><Eye size={10} />128</span>
        </header>
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3">
          {messages.map((message) => (
            <p key={message.name} className={`text-[11px] ${message.color}`}>
              <strong className="mr-1 text-[#ffd700]">{message.name}</strong>
              {message.text}
            </p>
          ))}
        </div>
        <div className="flex shrink-0 items-center gap-2 border-t border-[#8b0000]/20 p-3">
          <div className="min-w-0 flex-1 rounded-full border border-white/10 bg-black/50 px-3 py-2 text-[11px] text-white/40">
            Say something…
          </div>
          <span className="rounded-full bg-[#8b0000] p-2"><Mic size={13} /></span>
          <MessageCircle className="text-white/50" size={14} />
        </div>
      </aside>
    </div>
  );
}
