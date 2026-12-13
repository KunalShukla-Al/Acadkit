import { useState } from "react";
import { rupees, type Person, type Rule } from "@acadkit/core/money";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { useMergePerson } from "@/hooks/useMoney";
import { useResetOn } from "@/hooks/useResetOn";

/** "₹5,000 out" when I've paid them more, "₹2,000 in" when they've sent more, else "Even". */
function balance(p: Person): string {
  const net = p.paid - p.received;
  if (net === 0) return "Even";
  return net > 0 ? `${rupees(net)} out` : `${rupees(-net)} in`;
}

/** Each person's running balance; a tap shows their names, merges two, or says they aren't a person. */
export function PeopleSheet({ open, persons, rules, onClose }: { open: boolean; persons: Person[]; rules: Rule[]; onClose: () => void }) {
  const merge = useMergePerson();
  const [picked, setPicked] = useState<string | null>(null);
  useResetOn(open || null, () => setPicked(null));

  return (
    <Sheet
      open={open}
      onOpenChange={(o) => !o && onClose()}
      title="People"
      description="What you've paid each person, less what they've sent you. A credit that pays back one payment stays out of it."
    >
      {persons.length === 0 ? (
        <p className="text-sm text-muted">No one yet. Open a payment to or from someone and switch on "A person".</p>
      ) : (
        <ul className="divide-y">
          {persons.map((p) => {
            const isOpen = picked === p.name;
            const names = rules.filter((r) => r.person === p.name).map((r) => r.party_key);
            const others = persons.filter((o) => o.name !== p.name);
            return (
              <li key={p.name} className="py-3">
                <button
                  type="button"
                  aria-expanded={isOpen}
                  onClick={() => setPicked(isOpen ? null : p.name)}
                  className="flex w-full items-center gap-3 text-left"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold">{p.name}</span>
                    <span className="tabular mt-0.5 block text-xs text-muted">
                      Paid {rupees(p.paid)} · got {rupees(p.received)}
                    </span>
                  </span>
                  <span className="tabular shrink-0 text-sm font-semibold">{balance(p)}</span>
                </button>

                {isOpen && (
                  <div className="mt-3 space-y-3">
                    <p className="text-xs text-muted">ICICI writes them as {names.join(", ")}.</p>
                    {others.length > 0 && (
                      <div role="group" aria-label="Same person as" className="space-y-2">
                        <p className="text-xs font-semibold">Same person as</p>
                        <div className="flex flex-wrap gap-2">
                          {others.map((o) => (
                            <Button key={o.name} type="button" variant="secondary" size="sm" onClick={() => merge(p.name, o.name)}>
                              {o.name}
                            </Button>
                          ))}
                        </div>
                      </div>
                    )}
                    <Button type="button" variant="ghost" size="sm" onClick={() => merge(p.name, null)}>
                      Not a person
                    </Button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </Sheet>
  );
}
