import { Component, type ReactNode } from "react";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { recoverChunkLoad } from "@/lib/chunkRecovery";

export class RouteErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() { return { failed: true }; }

  componentDidCatch(error: Error) { void recoverChunkLoad(error); }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main className="flex min-h-screen flex-col items-center justify-center gap-4 bg-background px-6 text-center text-foreground" role="alert">
        <h1 className="text-xl font-semibold">This page couldn’t load</h1>
        <p className="max-w-md text-sm text-muted-foreground">Check your connection and reload to get the latest version.</p>
        <Button onClick={() => window.location.reload()}><RefreshCw aria-hidden="true" />Reload page</Button>
      </main>
    );
  }
}