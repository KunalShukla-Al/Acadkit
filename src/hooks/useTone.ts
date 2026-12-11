import { useAppStore } from "@/store/app";
import type { ThemeName } from "@/lib/themes";
import type { Tone } from "@/lib/voice";

/** Each theme's register for the personality lines (src/lib/voice.ts). Functional copy has none. */
const VOICE_OF: Record<ThemeName, Tone> = { brutalist: "brutal", oled: "quiet", studio: "quiet" };

export function useTone(): Tone {
  return VOICE_OF[useAppStore((s) => s.themeName)];
}
