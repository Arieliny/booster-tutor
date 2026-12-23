/** Top of Play: opening packs, or dealing decks. */
export function PlaySwitch({ value, onChange }: { value: "packs" | "decks"; onChange: (v: "packs" | "decks") => void }) {
  return (
    <ModeSwitch
      label="Play"
      value={value}
      onChange={onChange}
      options={[
        ["packs", "Packs"],
        ["decks", "Decks"],
      ]}
    />
  );
}

/** Top of Judge: asking the judge, or practicing the rules. */
export function JudgeSwitch({ value, onChange }: { value: "judge" | "practice"; onChange: (v: "judge" | "practice") => void }) {
  return (
    <ModeSwitch
      label="Judge"
      value={value}
      onChange={onChange}
      options={[
        ["judge", "Ask"],
        ["practice", "Practice"],
      ]}
    />
  );
}

function ModeSwitch<T extends string>({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: T;
  onChange: (v: T) => void;
  options: [T, string][];
}) {
  return (
    <div role="tablist" aria-label={label} className="flex rounded-lg border border-(--color-border) bg-(--color-bg-elev) p-0.5">
      {options.map(([v, text]) => (
        <button
          key={v}
          type="button"
          role="tab"
          aria-selected={value === v}
          onClick={() => onChange(v)}
          className={
            "flex-1 rounded-md px-3 py-1.5 text-sm transition-colors " +
            (value === v ? "bg-(--color-accent) font-medium text-black" : "text-(--color-text-dim) hover:text-(--color-text)")
          }
        >
          {text}
        </button>
      ))}
    </div>
  );
}
