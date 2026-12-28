import { Component, type ReactNode } from "react";
import { onlineManager } from "@tanstack/react-query";
import { Outlet, useLocation } from "react-router-dom";
import { CloudOff } from "lucide-react";
import { DeskLoading } from "@/components/desk/states";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/misc";
import { isStaleChunkError, recoverFromStaleChunk, reloadApp } from "@/lib/staleChunk";

/**
 * Around the coding gym, whose files aren't part of the app's install: opened
 * offline before its first use, it says so here and the rest of the app stays.
 */
export default function CodeGate() {
  const { pathname, search } = useLocation();
  return (
    <Catch at={pathname + search}>
      <Outlet />
    </Catch>
  );
}

interface Props {
  at: string;
  children: ReactNode;
}
interface State {
  error: Error | null;
  updating: boolean;
}

class Catch extends Component<Props, State> {
  state: State = { error: null, updating: false };

  static getDerivedStateFromError(error: Error): Partial<State> {
    return { error };
  }

  componentDidCatch(error: Error) {
    // Online, a missing file means a new version is out.
    if (isStaleChunkError(error) && onlineManager.isOnline()) this.setState({ updating: recoverFromStaleChunk() });
  }

  componentDidUpdate(before: Props) {
    if (this.state.error && before.at !== this.props.at) this.setState({ error: null });
  }

  render() {
    const { error, updating } = this.state;
    if (!error) return this.props.children;
    // A real crash goes on to the app's own screen for it.
    if (!isStaleChunkError(error)) throw error;
    if (updating) return <DeskLoading />;
    return (
      <section className="card mx-auto max-w-3xl">
        <EmptyState
          icon={CloudOff}
          title="This couldn't load"
          description="It needs the internet the first time you open it. After that it works offline."
          action={<Button onClick={() => void reloadApp()}>Try again</Button>}
          className="py-10"
        />
      </section>
    );
  }
}
