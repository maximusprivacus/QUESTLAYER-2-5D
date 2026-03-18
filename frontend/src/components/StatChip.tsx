export function StatChip({
  label,
  value,
  accent = "blue"
}: {
  label: string;
  value: string | number;
  accent?: "blue" | "cyan" | "teal" | "amber" | "muted";
}) {
  const isAccent = accent !== "muted";
  return (
    <div className="quest-chip rounded-lg px-2 py-2 shadow-[inset_0_1px_0_rgba(255,255,255,0.02)]">
      <p className="text-[9px] font-medium uppercase tracking-[0.14em] text-[color:var(--quest-muted)]">
        {label}
      </p>
      <p
        className={`mt-0.5 text-sm font-semibold ${isAccent ? "text-[color:var(--quest-accent)]" : "text-[color:var(--quest-text)]"}`}
      >
        {value}
      </p>
    </div>
  );
}
