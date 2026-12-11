import { toast } from "sonner";
import { unpinFiles } from "@/lib/pinKeeper";
import { formatSize } from "@/lib/studyFiles";

/** Remove pins, and say what that freed on this device. */
export async function removeOffline(paths: string[]) {
  const freed = await unpinFiles(paths);
  toast(paths.length === 1 ? "Removed from offline" : `${paths.length} files removed from offline`, {
    description: freed ? `Freed ${formatSize(freed)} on this device.` : undefined,
  });
}
