"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type WheelEvent as ReactWheelEvent,
} from "react";

type MindNode = {
  id: string;
  title: string;
  x: number;
  y: number;
  width: number;
  height: number;
  color: string;
  connections: string[];
};

type PointerState =
  | {
      type: "idle";
    }
  | {
      type: "dragging";
      nodeId: string;
      originX: number;
      originY: number;
      pointerStartX: number;
      pointerStartY: number;
    };

const palette = [
  "#5B9BEC",
  "#FF8B8B",
  "#9BE7C4",
  "#F7C46C",
  "#C89BFF",
  "#6FEAFF",
];

const canvasPadding = 80;

const baseNodes: MindNode[] = [
  {
    id: "root",
    title: "Central Idea",
    x: 0,
    y: 0,
    width: 240,
    height: 96,
    color: palette[0],
    connections: ["energy", "focus", "next"],
  },
  {
    id: "energy",
    title: "Energy Boosters",
    x: -360,
    y: -160,
    width: 220,
    height: 84,
    color: palette[1],
    connections: ["movement"],
  },
  {
    id: "focus",
    title: "Focus Rituals",
    x: 360,
    y: -120,
    width: 220,
    height: 84,
    color: palette[2],
    connections: ["flow"],
  },
  {
    id: "next",
    title: "Next Steps",
    x: -40,
    y: 260,
    width: 200,
    height: 84,
    color: palette[4],
    connections: [],
  },
  {
    id: "movement",
    title: "5 minute stretch",
    x: -600,
    y: -20,
    width: 220,
    height: 84,
    color: palette[5],
    connections: [],
  },
  {
    id: "flow",
    title: "Pomodoro 25/5",
    x: 640,
    y: 60,
    width: 220,
    height: 84,
    color: palette[3],
    connections: [],
  },
];

const titleFont = "600 20px var(--font-geist-sans, 'Geist', sans-serif)";

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value));
}

export default function MindMapPage() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const [nodes, setNodes] = useState<MindNode[]>(baseNodes);
  const [selectedNodeId, setSelectedNodeId] = useState<string>("root");
  const [pointerState, setPointerState] = useState<PointerState>({ type: "idle" });
  const [captureDraft, setCaptureDraft] = useState("");
  const [editingNodeId, setEditingNodeId] = useState<string | null>(null);
  const [editingDraft, setEditingDraft] = useState("");
  const [connectMode, setConnectMode] = useState(false);
  const [connectSourceId, setConnectSourceId] = useState<string | null>(null);
  const [scale, setScale] = useState(1);
  const [camera, setCamera] = useState({ x: 0, y: 0 });
  const skipBlurRef = useRef(false);
  const isConnecting = connectMode && connectSourceId !== null;

  const nodeMap = useMemo(() => {
    const map = new Map<string, MindNode>();
    nodes.forEach((node) => map.set(node.id, node));
    return map;
  }, [nodes]);

  const resizeCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    const wrapper = wrapperRef.current;
    if (!canvas || !wrapper) return;

    const dpr = window.devicePixelRatio || 1;
    const rect = wrapper.getBoundingClientRect();
    canvas.width = rect.width * dpr;
    canvas.height = rect.height * dpr;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.scale(dpr, dpr);
  }, []);

  useEffect(() => {
    resizeCanvas();
    window.addEventListener("resize", resizeCanvas);
    return () => window.removeEventListener("resize", resizeCanvas);
  }, [resizeCanvas]);

  const nodeAtPoint = useCallback(
    (x: number, y: number) => {
      const worldX = (x - camera.x) / scale;
      const worldY = (y - camera.y) / scale;
      for (let i = nodes.length - 1; i >= 0; i -= 1) {
        const node = nodes[i];
        const left = node.x - node.width / 2;
        const top = node.y - node.height / 2;
        if (
          worldX >= left &&
          worldX <= left + node.width &&
          worldY >= top &&
          worldY <= top + node.height
        ) {
          return node;
        }
      }
      return null;
    },
    [camera.x, camera.y, nodes, scale],
  );

  const render = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const { width, height } = canvas;
    const pixelRatio = window.devicePixelRatio || 1;
    ctx.resetTransform();
    ctx.clearRect(0, 0, width, height);
    ctx.scale(pixelRatio, pixelRatio);
    ctx.scale(scale, scale);
    ctx.translate(camera.x / scale, camera.y / scale);

    const viewWidth = width / pixelRatio / scale;
    const viewHeight = height / pixelRatio / scale;

    // Background gradient
    const gradient = ctx.createLinearGradient(0, 0, viewWidth, viewHeight);
    gradient.addColorStop(0, "#090B10");
    gradient.addColorStop(1, "#111723");
    ctx.fillStyle = gradient;
    ctx.fillRect(
      (-camera.x - viewWidth * (scale - 1)) / scale,
      (-camera.y - viewHeight * (scale - 1)) / scale,
      viewWidth + canvasPadding,
      viewHeight + canvasPadding,
    );

    // Guiding grid
    const gridGap = 80;
    ctx.save();
    ctx.lineWidth = 1;
    ctx.strokeStyle = "rgba(255, 255, 255, 0.04)";
    ctx.beginPath();
    for (let gx = -2000; gx <= 2000; gx += gridGap) {
      ctx.moveTo(gx, -2000);
      ctx.lineTo(gx, 2000);
    }
    for (let gy = -2000; gy <= 2000; gy += gridGap) {
      ctx.moveTo(-2000, gy);
      ctx.lineTo(2000, gy);
    }
    ctx.stroke();
    ctx.restore();

    // Connections
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    nodes.forEach((node) => {
      node.connections.forEach((connectionId) => {
        const target = nodeMap.get(connectionId);
        if (!target) return;
        const startX = node.x;
        const startY = node.y;
        const endX = target.x;
        const endY = target.y;
        const deltaX = (endX - startX) * 0.3;
        const deltaY = (endY - startY) * 0.3;

        ctx.beginPath();
        ctx.moveTo(startX, startY);
        ctx.bezierCurveTo(
          startX + deltaX,
          startY + deltaY,
          endX - deltaX,
          endY - deltaY,
          endX,
          endY,
        );
        const gradientStroke = ctx.createLinearGradient(startX, startY, endX, endY);
        gradientStroke.addColorStop(0, `${node.color}90`);
        gradientStroke.addColorStop(1, `${target.color}90`);
        ctx.strokeStyle = gradientStroke;
        ctx.lineWidth = node.id === selectedNodeId || target.id === selectedNodeId ? 6 : 4;
        ctx.stroke();
      });
    });

    // Nodes
    nodes.forEach((node) => {
      const isSelected = node.id === selectedNodeId;
      const radius = 26;
      const shadowStrength = isSelected ? 18 : 10;
      ctx.save();
      ctx.shadowColor = `${node.color}55`;
      ctx.shadowBlur = shadowStrength;
      ctx.fillStyle = node.color;
      const left = node.x - node.width / 2;
      const top = node.y - node.height / 2;
      const right = node.x + node.width / 2;
      const bottom = node.y + node.height / 2;
      ctx.beginPath();
      ctx.moveTo(left + radius, top);
      ctx.lineTo(right - radius, top);
      ctx.quadraticCurveTo(right, top, right, top + radius);
      ctx.lineTo(right, bottom - radius);
      ctx.quadraticCurveTo(right, bottom, right - radius, bottom);
      ctx.lineTo(left + radius, bottom);
      ctx.quadraticCurveTo(left, bottom, left, bottom - radius);
      ctx.lineTo(left, top + radius);
      ctx.quadraticCurveTo(left, top, left + radius, top);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      ctx.save();
      ctx.fillStyle = "rgba(0,0,0,0.28)";
      ctx.font = titleFont;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(node.title, node.x, node.y);
      ctx.restore();

      if (isSelected) {
        ctx.save();
        ctx.strokeStyle = "rgba(255,255,255,0.24)";
        ctx.lineWidth = 4 / scale;
        ctx.strokeRect(left - 8, top - 8, node.width + 16, node.height + 16);
        ctx.restore();
      }
    });
  }, [camera.x, camera.y, nodeMap, nodes, scale, selectedNodeId]);

  useEffect(() => {
    render();
  }, [render]);

  const handlePointerDown = useCallback(
    (event: ReactPointerEvent<HTMLCanvasElement>) => {
      const canvasRect = event.currentTarget.getBoundingClientRect();
      const pointerX = event.clientX - canvasRect.left;
      const pointerY = event.clientY - canvasRect.top;
      const hitNode = nodeAtPoint(pointerX, pointerY);
      if (hitNode) {
        if (connectMode) {
          if (isConnecting) {
            if (connectSourceId !== hitNode.id) {
              setNodes((prev) =>
                prev.map((node) =>
                  node.id === connectSourceId && !node.connections.includes(hitNode.id)
                    ? {
                        ...node,
                        connections: [...node.connections, hitNode.id],
                      }
                    : node,
                ),
              );
            }
            setConnectMode(false);
            setConnectSourceId(null);
          } else {
            setConnectSourceId(hitNode.id);
          }
        } else {
          setSelectedNodeId(hitNode.id);
          setPointerState({
            type: "dragging",
            nodeId: hitNode.id,
            originX: hitNode.x,
            originY: hitNode.y,
            pointerStartX: pointerX,
            pointerStartY: pointerY,
          });
        }
      } else {
        setPointerState({
          type: "dragging",
          nodeId: "camera",
          originX: camera.x,
          originY: camera.y,
          pointerStartX: pointerX,
          pointerStartY: pointerY,
        });
        setSelectedNodeId("");
      }
    },
    [
      camera.x,
      camera.y,
      connectMode,
      connectSourceId,
      isConnecting,
      nodeAtPoint,
      setNodes,
    ],
  );

  const handlePointerMove = useCallback(
    (event: ReactPointerEvent<HTMLCanvasElement>) => {
      if (pointerState.type !== "dragging") return;
      const canvasRect = event.currentTarget.getBoundingClientRect();
      const pointerX = event.clientX - canvasRect.left;
      const pointerY = event.clientY - canvasRect.top;
      const deltaX = (pointerX - pointerState.pointerStartX) / scale;
      const deltaY = (pointerY - pointerState.pointerStartY) / scale;
      if (pointerState.nodeId === "camera") {
        setCamera({
          x: pointerState.originX + deltaX * scale,
          y: pointerState.originY + deltaY * scale,
        });
        return;
      }

      setNodes((prev) =>
        prev.map((node) =>
          node.id === pointerState.nodeId
            ? {
                ...node,
                x: pointerState.originX + deltaX,
                y: pointerState.originY + deltaY,
              }
            : node,
        ),
      );
    },
    [pointerState, scale],
  );

  const handlePointerUp = useCallback(() => {
    setPointerState({ type: "idle" });
  }, []);

  const handleDoubleClick = useCallback(
    (event: ReactMouseEvent<HTMLCanvasElement>) => {
      const canvasRect = event.currentTarget.getBoundingClientRect();
      const pointerX = event.clientX - canvasRect.left;
      const pointerY = event.clientY - canvasRect.top;
      const hitNode = nodeAtPoint(pointerX, pointerY);
      if (!hitNode) return;
      setEditingNodeId(hitNode.id);
      setEditingDraft(hitNode.title);
      skipBlurRef.current = false;
    },
    [nodeAtPoint],
  );

  const handleWheel = useCallback(
    (event: ReactWheelEvent<HTMLCanvasElement>) => {
      event.preventDefault();
      const zoomIntensity = 0.1;
      const direction = event.deltaY > 0 ? -1 : 1;
      const newScale = clamp(scale + direction * zoomIntensity, 0.5, 1.6);
      setScale(newScale);
    },
    [scale],
  );

  const createNode = useCallback(
    (label: string) => {
      const createId = () => (typeof crypto !== "undefined" ? crypto.randomUUID() : Date.now().toString());
      const id = createId();
      const trimmed = label.trim();
      if (!trimmed.length) return;
      const safeLabel = trimmed;
      const width = clamp(160, safeLabel.length * 13, 320);
      const height = 88;
      const anchor = selectedNodeId ? nodeMap.get(selectedNodeId) : null;
      const angle = anchor
        ? Math.atan2(anchor.y, anchor.x) + Math.PI / 2
        : Math.random() * Math.PI * 2;
      const radius = anchor ? anchor.width + 160 : 220;
      const x = anchor ? anchor.x + Math.cos(angle) * radius : Math.cos(angle) * 120;
      const y = anchor ? anchor.y + Math.sin(angle) * radius : Math.sin(angle) * 120;
      const newNode: MindNode = {
        id,
        title: safeLabel,
        x,
        y,
        width,
        height,
        color: palette[Math.floor(Math.random() * palette.length)],
        connections: [],
      };

      setNodes((prev) => {
        const next = [...prev, newNode];
        if (anchor) {
          return next.map((node) =>
            node.id === anchor.id
              ? {
                  ...node,
                  connections: [...new Set([...node.connections, id])],
                }
              : node,
          );
        }
        return next;
      });
      setSelectedNodeId(id);
      setCaptureDraft("");
    },
    [nodeMap, selectedNodeId],
  );

  const updateNodeLabel = useCallback((nodeId: string, label: string) => {
    const safeTitle = label.trim() || "Untitled";
    setNodes((prev) =>
      prev.map((node) =>
        node.id === nodeId
          ? {
              ...node,
              title: safeTitle,
              width: clamp(160, safeTitle.length * 13, 320),
            }
          : node,
      ),
    );
  }, []);

  const removeNode = useCallback(
    (nodeId: string) => {
      let nextNodes: MindNode[] = [];
      setNodes((prev) => {
        const pruned = prev
          .filter((node) => node.id !== nodeId)
          .map((node) => ({
            ...node,
            connections: node.connections.filter((connectionId) => connectionId !== nodeId),
          }));
        nextNodes = pruned;
        return pruned;
      });
      setSelectedNodeId((current) =>
        current === nodeId ? nextNodes[0]?.id ?? "" : current,
      );
    },
    [],
  );

  const canvasCursor =
    pointerState.type === "dragging" ? "cursor-grabbing" : "cursor-grab";

  return (
    <div className="relative flex min-h-screen flex-col overflow-hidden bg-[#090B10] text-slate-200">
      <div ref={wrapperRef} className="relative flex-1">
        <canvas
          ref={canvasRef}
          className={`absolute inset-0 h-full w-full touch-none ${canvasCursor}`}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerLeave={handlePointerUp}
          onDoubleClick={handleDoubleClick}
          onWheel={handleWheel}
        />
        {editingNodeId && (
          <div className="pointer-events-auto absolute left-1/2 top-6 z-20 w-full max-w-3xl -translate-x-1/2 rounded-3xl border border-white/20 bg-[#121825] p-4 shadow-xl">
            <label className="block text-sm uppercase tracking-[0.3em] text-white/50">
              Rename Node
            </label>
            <input
              autoFocus
              value={editingDraft}
              onChange={(event) => setEditingDraft(event.target.value)}
              onKeyDown={(event) => {
                const nodeId = editingNodeId;
                if (!nodeId) return;
                if (event.key === "Enter") {
                  event.preventDefault();
                  updateNodeLabel(nodeId, editingDraft);
                  skipBlurRef.current = true;
                  setEditingNodeId(null);
                  setEditingDraft("");
                } else if (event.key === "Escape") {
                  event.preventDefault();
                  skipBlurRef.current = true;
                  setEditingNodeId(null);
                  setEditingDraft("");
                }
              }}
              onBlur={() => {
                const nodeId = editingNodeId;
                if (skipBlurRef.current) {
                  skipBlurRef.current = false;
                  return;
                }
                if (!nodeId) return;
                updateNodeLabel(nodeId, editingDraft);
                setEditingNodeId(null);
                setEditingDraft("");
              }}
              className="mt-3 w-full rounded-2xl bg-white/10 px-5 py-3 text-lg text-white outline-none ring-2 ring-transparent transition focus:ring-sky-400/80"
            />
          </div>
        )}
        <div className="pointer-events-none absolute inset-0 bg-gradient-radial from-white/3 via-transparent to-transparent opacity-80" />
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-40 bg-gradient-to-t from-[#090B10] to-transparent" />
      </div>
      <div className="border-t border-white/10 bg-[#0B101A]/90 backdrop-blur-xl">
        <div className="mx-auto flex w-full max-w-4xl flex-wrap items-center gap-4 px-5 py-5">
          <form
            className="flex flex-1 items-center gap-3 rounded-3xl bg-white/8 px-5 py-3 shadow-[0_20px_40px_rgba(0,0,0,0.3)] transition focus-within:bg-white/12"
            onSubmit={(event) => {
              event.preventDefault();
              createNode(captureDraft);
            }}
          >
            <div className="flex flex-col">
              <label className="text-xs uppercase tracking-[0.35em] text-white/40">
                Quick Capture
              </label>
              <input
                placeholder="Drop what's in your head and press Enter…"
                value={captureDraft}
                onChange={(event) => setCaptureDraft(event.target.value)}
                className="mt-1 bg-transparent text-lg text-slate-100 placeholder:text-slate-500 focus:outline-none"
              />
            </div>
            <button
              type="submit"
              className="ml-auto rounded-2xl bg-sky-400 px-4 py-2 text-sm font-semibold text-sky-950 transition hover:bg-sky-300"
            >
              Add
            </button>
          </form>
          <div className="flex items-center gap-3">
            <button
              type="button"
              className={`rounded-3xl px-4 py-2 text-sm font-semibold transition ${
                connectMode ? "bg-emerald-400 text-emerald-950" : "bg-white/10 text-white"
              }`}
              onClick={() => {
                if (connectMode) {
                  setConnectMode(false);
                  setConnectSourceId(null);
                } else {
                  setConnectMode(true);
                  setConnectSourceId(selectedNodeId || null);
                }
              }}
            >
              {isConnecting ? "Tap target…" : "Link Nodes"}
            </button>
            <button
              type="button"
              className="rounded-3xl bg-white/10 px-4 py-2 text-sm text-white transition hover:bg-white/16"
              onClick={() => {
                setScale(1);
                setCamera({ x: 0, y: 0 });
              }}
            >
              Reset View
            </button>
            {selectedNodeId && (
              <button
                type="button"
                className="rounded-3xl bg-red-500/80 px-4 py-2 text-sm font-semibold text-white transition hover:bg-red-400"
                onClick={() => removeNode(selectedNodeId)}
              >
                Delete
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
