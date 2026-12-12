import { toast } from "sonner";
import { unpinFiles } from "@/lib/pinKeeper";
import { formatSize } from "@/lib/studyFiles";

/** A pin refused for room: what it needs, and what this device has free. */
export function noRoom(res: { need: number; left: number }, what = "It") {
  toast.error("Not enough room on this device", { description: `${what} needs ${formatSize(res.need)}; ${formatSize(res.left)} is free.` });
}

/** Remove pins, and say what that freed on this device. */
export async function removeOffline(paths: string[]) {
  const freed = await unpinFiles(paths);
  toast(paths.length === 1 ? "Removed from offline" : `${paths.length} files removed from offline`, {
    description: freed ? `Freed ${formatSize(freed)} on this device.` : undefined,
  });
}
