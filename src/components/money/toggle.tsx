import { Switch } from "@/components/ui/switch";

/** A switch with its label and what it does, as Money's sheets lay them out. */
export function Toggle({ label, hint, checked, onChange }: { label: string; hint: string; checked: boolean; onChange: (on: boolean) => void }) {
  return (
    <div className="flex items-center gap-3">
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold">{label}</span>
        <span className="mt-0.5 block text-xs text-muted">{hint}</span>
      </span>
      <Switch checked={checked} onChange={onChange} label={label} tone="accent" />
    </div>
  );
}
