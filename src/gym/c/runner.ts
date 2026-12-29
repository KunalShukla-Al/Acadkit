import { programRunner } from "../program";
import { runC } from "./index";
import { watchC } from "./watch";

export const cRunner = programRunner((code, stdin) => {
  const { output, error, warnings } = runC(code, stdin);
  return { output, tables: [], error, notes: warnings };
}, watchC);
