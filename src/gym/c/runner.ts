import { programRunner } from "../program";
import { runC } from "./index";

export const cRunner = programRunner((code, stdin) => {
  const { output, error, warnings } = runC(code, stdin);
  return { output, tables: [], error, notes: warnings };
});
