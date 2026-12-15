import { AlertTriangle, CheckCircle2 } from "lucide-react";

/** A portal card headline's icon and colour, by tone (src/lib/portalCheck.ts Headline). */
export const TONE = {
  good: { icon: CheckCircle2, text: "text-good-deep" },
  warn: { icon: AlertTriangle, text: "text-warn-deep" },
  bad: { icon: AlertTriangle, text: "text-bad-deep" },
};
