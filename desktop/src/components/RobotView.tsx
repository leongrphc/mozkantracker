import { Loader2, Send, Sparkles } from "lucide-react";
import { useState } from "react";
import { ROBOT_SUGGESTIONS, askRobot, type RobotReply } from "@/lib/robot";
import type { TmdbCard } from "@/lib/tmdb";
import { MediaCard } from "./MediaCard";

interface RobotViewProps {
  onSelectMedia: (item: TmdbCard) => void;
}

export function RobotView({ onSelectMedia }: RobotViewProps) {
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [reply, setReply] = useState<RobotReply | null>(null);
  const [error, setError] = useState<string | null>(null);

  const runPrompt = async (prompt: string) => {
    if (!prompt.trim()) return;
    setInput(prompt);
    setLoading(true);
    setError(null);
    try {
      const res = await askRobot(prompt);
      setReply(res);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Öneri alınamadı.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto max-w-6xl px-6 py-6">
      <div className="flex items-center gap-2.5">
        <Sparkles className="h-6 w-6 text-accent" />
        <h1 className="font-display text-4xl text-fg">İçerik Öneri Robotu</h1>
      </div>
      <p className="mt-1 text-xs text-muted">
        Ne izlemek istediğini günlük Türkçe ile yaz; tür, yıl, puan ve modunu anlayıp TMDB’den öneri getirsin.
      </p>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void runPrompt(input);
        }}
        className="mt-5 flex gap-2"
      >
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Örn: Bu akşam güldürecek 2024 komedi filmi veya yüksek puanlı bilim kurgu dizisi…"
          className="flex-1 rounded-xl border border-line bg-surface px-4 py-3 text-sm text-fg placeholder:text-muted focus:border-accent focus:outline-none"
        />
        <button
          type="submit"
          disabled={loading}
          className="inline-flex items-center gap-2 rounded-xl bg-accent px-5 py-3 text-sm font-semibold text-accent-ink transition hover:brightness-110 disabled:opacity-60"
        >
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
          Öner
        </button>
      </form>

      <div className="mt-3 flex flex-wrap gap-2">
        {ROBOT_SUGGESTIONS.map((s) => (
          <button
            key={s.label}
            type="button"
            onClick={() => void runPrompt(s.prompt)}
            className="rounded-full border border-line bg-surface px-3 py-1 text-xs text-muted transition hover:border-accent/60 hover:text-fg"
          >
            {s.label}
          </button>
        ))}
      </div>

      {error && <p className="mt-6 text-sm text-danger">{error}</p>}

      {reply && (
        <div className="mt-8">
          <p className="text-sm font-medium text-fg">{reply.text}</p>
          <div className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-4 md:grid-cols-6">
            {reply.items.map((item) => (
              <MediaCard key={`${item.type}:${item.id}`} item={item} onSelect={onSelectMedia} />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
