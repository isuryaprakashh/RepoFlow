"use client";

import { Excalidraw, serializeAsJSON } from "@excalidraw/excalidraw";
import "@excalidraw/excalidraw/index.css";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import type { Scene } from "@/lib/layout";
import { download } from "@/lib/render";

type Api = { getSceneElements: () => readonly unknown[]; getAppState: () => unknown; getFiles: () => unknown };

/** Full-screen Excalidraw editor preloaded with the generated diagram. Loaded lazily (it is big). */
export default function ExcalidrawEditor({ scene, topic, onClose }: { scene: Scene; topic: string; onClose: () => void }) {
  const api = useRef<Api | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose]);

  const save = () => {
    const a = api.current;
    if (!a) return;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const json = serializeAsJSON(a.getSceneElements() as any, a.getAppState() as any, a.getFiles() as any, "local");
    download(`${topic}-data-flow.excalidraw`, json);
  };

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-paper" role="dialog" aria-modal="true" aria-label="Edit diagram">
      <div className="flex flex-wrap items-center gap-3 border-b border-line bg-white px-4 py-2 text-sm">
        <strong className="hand text-lg">Edit your diagram</strong>
        <span className="hidden text-muted md:inline">Click a box to move or retype it · drag the empty canvas to pan · scroll to zoom</span>
        <span className="flex-1" />
        <Button variant="solid" onClick={save} disabled={!ready}>
          Save .excalidraw
        </Button>
        <Button onClick={onClose}>
          Done
        </Button>
      </div>
      <div className="min-h-0 flex-1">
        <Excalidraw
          excalidrawAPI={(a) => {
            api.current = a as unknown as Api;
            setReady(true);
          }}
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          initialData={{ elements: scene.elements as any, appState: { viewBackgroundColor: "#ffffff" }, scrollToContent: true }}
        />
      </div>
    </div>
  );
}
