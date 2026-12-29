"use client";

import React, { use, useEffect, useState } from "react";
import { Check, ThumbsUp } from "lucide-react";
import { FriendPoll } from "@/types/truefit";

const REACTIONS = ["Love the fit!", "Great color!", "Clean silhouette"];

export default function FriendPollPage({
  params,
}: {
  params: Promise<{ pollId: string }>;
}) {
  const { pollId } = use(params);
  const [poll, setPoll] = useState<FriendPoll | null>(null);
  const [voted, setVoted] = useState<"A" | "B" | null>(null);
  const [selectedTag, setSelectedTag] = useState(REACTIONS[0]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch(`/api/polls/${pollId}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error("Poll not found"))))
      .then((d: { poll: FriendPoll }) => setPoll(d.poll))
      .catch((err) => setError(err instanceof Error ? err.message : "Poll not found"));
  }, [pollId]);

  async function castVote(choice: "A" | "B") {
    const res = await fetch(`/api/polls/${pollId}/vote`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ choice, reactionTag: selectedTag }),
    });
    if (res.ok) {
      const json = (await res.json()) as { poll: FriendPoll };
      setPoll(json.poll);
      setVoted(choice);
    }
  }

  if (error) {
    return (
      <main style={{ maxWidth: 640, margin: "60px auto", padding: 24, textAlign: "center" }}>
        <h1>Poll Expired or Not Found</h1>
        <p style={{ color: "var(--muted)", marginTop: 8 }}>{error}</p>
      </main>
    );
  }

  if (!poll) {
    return (
      <main style={{ maxWidth: 640, margin: "60px auto", padding: 24, textAlign: "center" }}>
        Loading friend comparison…
      </main>
    );
  }

  const totalVotes = poll.votesA + poll.votesB;
  const pctA = totalVotes > 0 ? Math.round((poll.votesA / totalVotes) * 100) : 50;
  const pctB = totalVotes > 0 ? 100 - pctA : 50;

  return (
    <main style={{ maxWidth: 780, margin: "0 auto", padding: "28px 18px" }}>
      <div style={{ textAlign: "center", marginBottom: 20 }}>
        <span
          style={{
            background: "var(--amber-soft)",
            border: "1px solid var(--amber-border)",
            color: "var(--amber-ink)",
            padding: "4px 12px",
            borderRadius: 999,
            fontSize: "0.75rem",
            fontWeight: 700,
          }}
        >
          Pehnava • Ask a Friend
        </span>
        <h1 className="font-display" style={{ fontSize: "1.6rem", fontWeight: 800, marginTop: 8 }}>
          Which Look Fits Better?
        </h1>
        <p style={{ color: "var(--muted)", fontSize: "0.88rem" }}>
          Tap a quick note and vote in 3 seconds — no sign-in needed.
        </p>
      </div>

      {/* Reaction Selector */}
      <div style={{ display: "flex", justifyContent: "center", gap: 8, marginBottom: 18, flexWrap: "wrap" }}>
        {REACTIONS.map((tag) => (
          <button
            key={tag}
            type="button"
            className={`tf-pill-btn ${selectedTag === tag ? "active" : ""}`}
            onClick={() => setSelectedTag(tag)}
          >
            {tag}
          </button>
        ))}
      </div>

      <div className="tf-compare-modal-grid">
        {[
          { key: "A" as const, data: poll.lookA, votes: poll.votesA, pct: pctA },
          { key: "B" as const, data: poll.lookB, votes: poll.votesB, pct: pctB },
        ].map(({ key, data, votes, pct }) => (
          <div
            key={key}
            style={{
              background: "var(--surface)",
              border: voted === key ? "2px solid var(--terracotta)" : "1px solid var(--border)",
              borderRadius: 16,
              padding: 14,
              display: "flex",
              flexDirection: "column",
              gap: 10,
            }}
          >
            <div style={{ fontWeight: 800, fontSize: "0.9rem", color: "var(--ink)" }}>
              Look {key}: {data.label} (Size {data.size})
            </div>
            <img
              src={data.imageUrl}
              alt={data.label}
              style={{
                width: "100%",
                aspectRatio: "3 / 4.2",
                objectFit: "contain",
                borderRadius: 12,
                background: "var(--surface-muted)",
              }}
            />
            <div style={{ fontSize: "0.8rem", fontWeight: 700, color: "var(--ink-soft)" }}>
              {votes} vote{votes === 1 ? "" : "s"} ({pct}%)
            </div>
            <button
              type="button"
              className="tf-primary-indigo-btn"
              onClick={() => void castVote(key)}
            >
              {voted === key ? <Check size={16} /> : <ThumbsUp size={16} />}
              {voted === key ? `Voted Look ${key}` : `Vote Look ${key}`}
            </button>
          </div>
        ))}
      </div>
    </main>
  );
}
