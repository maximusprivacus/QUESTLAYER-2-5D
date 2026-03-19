"use client";

import clsx from "clsx";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import type { MessageRecord, MessageThreadResponse, ProfileOverview, UserProfile } from "../game/types";
import { apiRequest } from "../utils/api";
import { decryptMessage, encryptMessage } from "../utils/messageCrypto";
import { EmptyState } from "./EmptyState";
import { LoadingState } from "./LoadingState";
import { ScreenLayout } from "./ScreenLayout";

function formatTimestamp(value: string) {
  return new Intl.DateTimeFormat("en-GB", {
    dateStyle: "short",
    timeStyle: "short"
  }).format(new Date(value));
}

interface ChatScreenProps {
  walletAddress: string | null;
  onBack: () => void;
  className?: string;
}

export function ChatScreen({ walletAddress, onBack, className = "" }: ChatScreenProps) {
  const [contacts, setContacts] = useState<UserProfile[]>([]);
  const [loading, setLoading] = useState(!!walletAddress);
  const [view, setView] = useState<"list" | "thread">("list");
  const [selectedPeer, setSelectedPeer] = useState<UserProfile | null>(null);
  const [thread, setThread] = useState<MessageRecord[]>([]);
  const [threadLoading, setThreadLoading] = useState(false);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (!walletAddress) {
      setContacts([]);
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    apiRequest<ProfileOverview>(`/profile?wallet_address=${encodeURIComponent(walletAddress)}`)
      .then((data) => {
        if (!cancelled) {
          const list = (data.knownPlayers ?? []).filter((p) => p.walletAddress !== walletAddress);
          setContacts(list);
        }
      })
      .catch(() => {
        if (!cancelled) setContacts([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [walletAddress]);

  useEffect(() => {
    if (view !== "thread" || !selectedPeer || !walletAddress) {
      setThread([]);
      return;
    }
    let cancelled = false;
    setThreadLoading(true);
    apiRequest<MessageThreadResponse>(
      `/messages/thread?wallet_address=${walletAddress}&with_address=${selectedPeer.walletAddress}`
    )
      .then((res) => {
        if (!cancelled) setThread(res.messages ?? []);
      })
      .catch(() => {
        if (!cancelled) setThread([]);
      })
      .finally(() => {
        if (!cancelled) setThreadLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [view, selectedPeer, walletAddress]);

  const openThread = useCallback((peer: UserProfile) => {
    setSelectedPeer(peer);
    setView("thread");
  }, []);

  const closeThread = useCallback(() => {
    setView("list");
    setSelectedPeer(null);
    setDraft("");
  }, []);

  const handleSend = useCallback(
    async (e: FormEvent) => {
      e.preventDefault();
      if (!walletAddress || !selectedPeer || !draft.trim()) return;
      setSending(true);
      try {
        await apiRequest("/messages/send", {
          method: "POST",
          body: JSON.stringify({
            from_address: walletAddress,
            to_address: selectedPeer.walletAddress,
            encrypted_content: encryptMessage(draft.trim(), walletAddress, selectedPeer.walletAddress)
          })
        });
        setDraft("");
        const res = await apiRequest<MessageThreadResponse>(
          `/messages/thread?wallet_address=${walletAddress}&with_address=${selectedPeer.walletAddress}`
        );
        setThread(res.messages ?? []);
      } finally {
        setSending(false);
      }
    },
    [walletAddress, selectedPeer, draft]
  );

  if (!walletAddress) {
    return (
      <ScreenLayout title="Messages" onBack={onBack} className={className}>
        <div className="flex flex-1 flex-col items-center justify-center gap-4 px-6 py-12">
          <p className="text-center text-sm text-[color:var(--quest-muted)]">
            Sign in on the map to use messages.
          </p>
        </div>
      </ScreenLayout>
    );
  }

  if (view === "thread" && selectedPeer) {
    return (
      <div className={`flex min-h-screen flex-col bg-[color:var(--quest-bg)] ${className}`}>
        <header className="flex shrink-0 items-center gap-2 border-b border-[color:var(--quest-border)] px-4 pb-3 pt-[max(env(safe-area-inset-top),0.75rem)]">
          <button
            type="button"
            onClick={closeThread}
            className="flex h-11 min-h-[44px] w-11 min-w-[44px] shrink-0 items-center justify-center rounded-2xl border border-[color:var(--quest-border)] text-[color:var(--quest-text)]"
            aria-label="Back"
          >
            <svg className="h-5 w-5" viewBox="0 0 24 24" fill="currentColor">
              <path d="M19.5 11H7.41l4.3-4.3a1 1 0 1 0-1.42-1.4l-6 6a1 1 0 0 0 0 1.4l6 6a1 1 0 1 0 1.42-1.4L7.41 13H19.5a1 1 0 1 0 0-2Z" />
            </svg>
          </button>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium text-[color:var(--quest-text)]">
              {selectedPeer.nickname}
            </p>
            <p className="truncate text-[10px] text-[color:var(--quest-muted)]">
              {selectedPeer.walletAddress.slice(0, 8)}…{selectedPeer.walletAddress.slice(-4)}
            </p>
          </div>
        </header>
        <div className="quest-scroll flex-1 space-y-2 overflow-y-auto p-4">
          {threadLoading ? (
            <LoadingState />
          ) : thread.length === 0 ? (
            <EmptyState message="No messages yet." />
          ) : (
            thread.map((msg) => {
              const incoming = msg.fromAddress !== walletAddress;
              return (
                <div
                  key={msg.messageId}
                  className={clsx(
                    "max-w-[85%] rounded-2xl px-4 py-2.5",
                    incoming
                      ? "mr-auto bg-[color:var(--quest-panel-muted)] text-[color:var(--quest-text)]"
                      : "ml-auto bg-[color:var(--quest-accent-muted)] text-[color:var(--quest-accent)]"
                  )}
                >
                  <p className="text-sm leading-relaxed">
                    {decryptMessage(msg.encryptedContent, msg.fromAddress, msg.toAddress)}
                  </p>
                  <p className="mt-1 text-[10px] text-[color:var(--quest-muted)]">
                    {formatTimestamp(msg.createdAt)}
                  </p>
                </div>
              );
            })
          )}
        </div>
        <form onSubmit={handleSend} className="border-t border-[color:var(--quest-border)] p-4 pb-[max(env(safe-area-inset-bottom),1rem)]">
          <div className="flex gap-2">
            <input
              type="text"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="Message"
              className="quest-input flex-1 rounded-2xl px-4 py-3 text-sm"
            />
            <button
              type="submit"
              disabled={sending || !draft.trim()}
              className="quest-primary shrink-0 rounded-2xl px-4 py-3 text-sm"
            >
              Send
            </button>
          </div>
        </form>
      </div>
    );
  }

  return (
    <ScreenLayout title="Messages" onBack={onBack} className={className}>
      <main className="flex-1 overflow-y-auto p-4 pb-[max(env(safe-area-inset-bottom),1rem)]">
        {loading ? (
          <LoadingState />
        ) : contacts.length === 0 ? (
          <EmptyState message="No conversations yet. Complete quests to meet other travelers." />
        ) : (
          <ul className="space-y-2">
            {contacts.map((player) => (
              <li key={player.walletAddress}>
                <button
                  type="button"
                  onClick={() => openThread(player)}
                  className="flex w-full items-center gap-3 rounded-2xl border border-[color:var(--quest-border)] bg-[color:var(--quest-panel-muted)] px-4 py-3 text-left transition hover:border-[color:var(--quest-accent)]/30"
                >
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[color:var(--quest-surface)] text-sm font-medium text-[color:var(--quest-muted)]">
                    {(player.nickname ?? "?").slice(0, 1)}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="font-medium text-[color:var(--quest-text)]">{player.nickname}</p>
                    <p className="text-[10px] text-[color:var(--quest-muted)]">
                      {player.walletAddress.slice(0, 8)}…{player.walletAddress.slice(-4)}
                    </p>
                  </div>
                </button>
              </li>
            ))}
          </ul>
        )}
      </main>
    </ScreenLayout>
  );
}
