"use client";

import clsx from "clsx";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import type { ConfirmationType } from "../game/types";
import type { LayerWorldResponse, QuestSummary, ZoneSummary } from "../game/types";
import { apiRequest } from "../utils/api";
import { ScreenLayout } from "./ScreenLayout";

const CONFIRMATION_OPTIONS: { value: ConfirmationType; label: string }[] = [
  { value: "AUTO", label: "AUTO" },
  { value: "QUESTION", label: "QUESTION" },
  { value: "SCAN_QR", label: "SCAN_QR" },
  { value: "PHOTO", label: "PHOTO" }
];

interface CreateQuestForm {
  zoneId: string;
  title: string;
  description: string;
  requiredConfirmation: ConfirmationType;
  questionPrompt: string;
  answer: string;
  token: string;
  prompt: string;
}

const initialForm: CreateQuestForm = {
  zoneId: "",
  title: "",
  description: "",
  requiredConfirmation: "QUESTION",
  questionPrompt: "What local signal defines this stop?",
  answer: "plzen",
  token: "",
  prompt: "Upload a proof photo beside the landmark."
};

type CreateTab = "basic" | "rewards" | "validation";

interface CreateQuestScreenProps {
  walletAddress: string | null;
  onBack: () => void;
  onSuccess?: (quest: QuestSummary) => void;
  className?: string;
}

export function CreateQuestScreen({
  walletAddress,
  onBack,
  onSuccess,
  className = ""
}: CreateQuestScreenProps) {
  const [form, setForm] = useState<CreateQuestForm>(initialForm);
  const [zones, setZones] = useState<ZoneSummary[]>([]);
  const [loadingZones, setLoadingZones] = useState(true);
  const [activeTab, setActiveTab] = useState<CreateTab>("basic");
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState<{ tone: "success" | "error"; text: string } | null>(null);

  const layerId =
    typeof window !== "undefined"
      ? window.localStorage.getItem("questlayer.layerId") ?? "core"
      : "core";

  useEffect(() => {
    if (!walletAddress) {
      setLoadingZones(false);
      return;
    }
    let cancelled = false;
    setLoadingZones(true);
    apiRequest<LayerWorldResponse>(`/layers/${layerId}/world`)
      .then((data) => {
        if (!cancelled) setZones(data.world?.zones ?? []);
      })
      .catch(() => {
        if (!cancelled) setZones([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingZones(false);
      });
    return () => {
      cancelled = true;
    };
  }, [walletAddress, layerId]);

  const update = useCallback(<K extends keyof CreateQuestForm>(key: K, value: CreateQuestForm[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  }, []);

  const handleSubmit = useCallback(
    async (e: FormEvent) => {
      e.preventDefault();
      if (!walletAddress) return;
      if (!form.zoneId || !form.title.trim()) {
        setMessage({ tone: "error", text: "Zone and title are required." });
        return;
      }
      setSubmitting(true);
      setMessage(null);
      try {
        const validationPayload =
          form.requiredConfirmation === "QUESTION"
            ? { prompt: form.questionPrompt, answer: form.answer }
            : form.requiredConfirmation === "SCAN_QR"
              ? { token: form.token }
              : form.requiredConfirmation === "PHOTO"
                ? { prompt: form.prompt }
                : { requiredWithinMeters: 12 };

        const response = await apiRequest<{ quest: QuestSummary }>("/quests/create", {
          method: "POST",
          body: JSON.stringify({
            creator_wallet_address: walletAddress,
            zone_id: form.zoneId,
            title: form.title.trim(),
            description: form.description.trim(),
            required_confirmation: form.requiredConfirmation,
            validation_payload: validationPayload
          })
        });
        setMessage({ tone: "success", text: "Quest published." });
        setForm({ ...initialForm, zoneId: form.zoneId });
        onSuccess?.(response.quest);
      } catch (err) {
        setMessage({
          tone: "error",
          text: err instanceof Error ? err.message : "Publish failed."
        });
      } finally {
        setSubmitting(false);
      }
    },
    [walletAddress, form, onSuccess]
  );

  if (!walletAddress) {
    return (
      <ScreenLayout title="Create Quest" onBack={onBack} className={className}>
        <div className="flex flex-1 flex-col items-center justify-center gap-4 px-6 py-12">
          <p className="text-center text-sm text-[color:var(--quest-muted)]">
            Sign in on the map to create quests.
          </p>
        </div>
      </ScreenLayout>
    );
  }

  const tabs: { id: CreateTab; label: string }[] = [
    { id: "basic", label: "Basic" },
    { id: "rewards", label: "Rewards & type" },
    { id: "validation", label: "Validation" }
  ];

  return (
    <ScreenLayout title="Create Quest" onBack={onBack} className={className}>
      <form onSubmit={handleSubmit} className="flex flex-1 flex-col pb-[max(env(safe-area-inset-bottom),1rem)]">
        <div className="relative h-36 w-full shrink-0 overflow-hidden rounded-t-3xl bg-[color:var(--quest-panel-muted)] sm:h-44">
          <div className="absolute inset-0 flex items-center justify-center text-[color:var(--quest-muted)]">
            <span className="text-sm">Cover image (optional)</span>
          </div>
          <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/60 to-transparent p-4">
            <input
              type="text"
              value={form.title}
              onChange={(e) => update("title", e.target.value)}
              placeholder="Quest title"
              className="w-full bg-transparent text-lg font-bold text-white placeholder:text-white/70 focus:outline-none sm:text-xl"
            />
          </div>
        </div>

        <div className="flex flex-1 flex-col gap-4 p-4 sm:p-5">
          <div className="flex gap-2 border-b border-[color:var(--quest-border)] pb-3">
            {tabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={clsx(
                  "rounded-xl px-3 py-2 text-sm font-medium transition",
                  activeTab === tab.id
                    ? "bg-[color:var(--quest-accent-muted)] text-[color:var(--quest-accent)]"
                    : "text-[color:var(--quest-muted)] hover:text-[color:var(--quest-text)]"
                )}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {activeTab === "basic" && (
            <div className="space-y-4">
              <label className="block">
                <span className="text-xs font-medium text-[color:var(--quest-muted)]">Zone</span>
                <select
                  value={form.zoneId}
                  onChange={(e) => update("zoneId", e.target.value)}
                  className="quest-input mt-1 w-full rounded-2xl px-4 py-3"
                  disabled={loadingZones}
                >
                  <option value="">Select zone</option>
                  {zones.map((z) => (
                    <option key={z.zoneId} value={z.zoneId}>
                      {z.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="text-xs font-medium text-[color:var(--quest-muted)]">Description</span>
                <textarea
                  value={form.description}
                  onChange={(e) => update("description", e.target.value)}
                  placeholder="Describe the quest."
                  rows={4}
                  className="quest-input mt-1 w-full resize-none rounded-2xl px-4 py-3"
                />
              </label>
            </div>
          )}

          {activeTab === "rewards" && (
            <div className="space-y-4">
              <label className="block">
                <span className="text-xs font-medium text-[color:var(--quest-muted)]">
                  Confirmation type
                </span>
                <select
                  value={form.requiredConfirmation}
                  onChange={(e) => update("requiredConfirmation", e.target.value as ConfirmationType)}
                  className="quest-input mt-1 w-full rounded-2xl px-4 py-3"
                >
                  {CONFIRMATION_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </label>
              <p className="text-xs text-[color:var(--quest-muted)]">
                XP and money rewards are set by the layer. Cost to publish: 10 XP.
              </p>
            </div>
          )}

          {activeTab === "validation" && (
            <div className="space-y-4">
              {form.requiredConfirmation === "QUESTION" && (
                <>
                  <label className="block">
                    <span className="text-xs font-medium text-[color:var(--quest-muted)]">Prompt</span>
                    <input
                      type="text"
                      value={form.questionPrompt}
                      onChange={(e) => update("questionPrompt", e.target.value)}
                      placeholder="Question prompt"
                      className="quest-input mt-1 w-full rounded-2xl px-4 py-3"
                    />
                  </label>
                  <label className="block">
                    <span className="text-xs font-medium text-[color:var(--quest-muted)]">
                      Expected answer
                    </span>
                    <input
                      type="text"
                      value={form.answer}
                      onChange={(e) => update("answer", e.target.value)}
                      placeholder="Answer"
                      className="quest-input mt-1 w-full rounded-2xl px-4 py-3"
                    />
                  </label>
                </>
              )}
              {form.requiredConfirmation === "SCAN_QR" && (
                <label className="block">
                  <span className="text-xs font-medium text-[color:var(--quest-muted)]">Token</span>
                  <input
                    type="text"
                    value={form.token}
                    onChange={(e) => update("token", e.target.value)}
                    placeholder="Token to enter"
                    className="quest-input mt-1 w-full rounded-2xl px-4 py-3"
                  />
                </label>
              )}
              {form.requiredConfirmation === "PHOTO" && (
                <label className="block">
                  <span className="text-xs font-medium text-[color:var(--quest-muted)]">Prompt</span>
                  <input
                    type="text"
                    value={form.prompt}
                    onChange={(e) => update("prompt", e.target.value)}
                    placeholder="Photo prompt"
                    className="quest-input mt-1 w-full rounded-2xl px-4 py-3"
                  />
                </label>
              )}
              {form.requiredConfirmation === "AUTO" && (
                <p className="text-sm text-[color:var(--quest-muted)]">
                  Quest completes automatically when the player is inside the zone.
                </p>
              )}
            </div>
          )}

          {message && (
            <p
              className={
                message.tone === "error" ? "text-sm text-rose-400" : "text-sm text-emerald-400"
              }
            >
              {message.text}
            </p>
          )}

          <button
            type="submit"
            disabled={submitting || !form.zoneId || !form.title.trim()}
            className="quest-primary mt-auto w-full rounded-2xl py-3"
          >
            {submitting ? "Publishing…" : "Publish quest"}
          </button>
        </div>
      </form>
    </ScreenLayout>
  );
}
