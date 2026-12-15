import { describe, expect, it } from "vitest";
import { emptyData, saveDay, saveLimit } from "./tracker";
import { backupName, makeBackup, openBackup, readBackup } from "./trackerBackup";
import { seal, sealKey, unseal } from "./trackerSeal";

const secret = new Uint8Array(32).fill(7);
const other = new Uint8Array(32).fill(8);
const data = saveLimit(saveDay(emptyData(), { date: "2026-12-13", habit: 2, trigger: "bored after class" }), "2026-12-07", "habit", 10);

describe("a sealed tracker backup", () => {
  it("names the passkey and the day, and carries nothing readable", async () => {
    const text = await (await makeBackup(secret, "-_8B", data, "2026-12-15")).text();
    expect(text).not.toContain("bored");
    expect(readBackup(text)).toMatchObject({ kind: "acadkit-tracker-backup", v: 1, credentialId: "-_8B", savedOn: "2026-12-15" });
    expect(backupName("2026-12-15")).toBe("tracker-backup-2026-12-15.json");
  });

  it("opens with that passkey's secret, entries, weights and limits whole", async () => {
    const backup = readBackup(await (await makeBackup(secret, "-_8B", data, "2026-12-15")).text())!;
    expect(await openBackup(secret, backup)).toEqual(data);
  });

  it("stays shut to another secret, and to a changed byte", async () => {
    const backup = readBackup(await (await makeBackup(secret, "-_8B", data, "2026-12-15")).text())!;
    await expect(openBackup(other, backup)).rejects.toThrow();
    const ct = backup.ct.startsWith("A") ? `B${backup.ct.slice(1)}` : `A${backup.ct.slice(1)}`;
    await expect(openBackup(secret, { ...backup, ct })).rejects.toThrow();
  });

  it("isn't opened by the key that seals the entries on the device", async () => {
    const onDevice = await seal(await sealKey(secret, "data"), "entries");
    await expect(unseal(await sealKey(secret, "backup"), onDevice)).rejects.toThrow();
  });

  it("turns away files that aren't backups", () => {
    expect(readBackup("date,habit\n2026-12-13,2")).toBeNull();
    expect(readBackup(JSON.stringify({ kind: "acadkit-tracker-backup", v: 2, credentialId: "x", savedOn: "", iv: "", ct: "" }))).toBeNull();
    expect(readBackup(JSON.stringify({ kind: "acadkit-tracker-backup", v: 1, credentialId: "", savedOn: "", iv: "", ct: "" }))).toBeNull();
  });
});
