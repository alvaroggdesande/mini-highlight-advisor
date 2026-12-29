import { useCallback, useEffect, useRef, useState } from "react";
import type { PointerEvent, ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Box, Button, Group, SegmentedControl, Slider, Stack, Text } from "@mantine/core";
import { copyCanvas, ctx2d } from "../lib/cutout";
import { fillLoop, isTinyLoop } from "../lib/regionMask";
import type { Pt } from "../lib/geometry";

export type Tool = "loop" | "keep" | "erase" | "move";
const MAX_UNDO = 12;
const ZOOMS = [1, 2, 3];

interface Props {
  photo: HTMLCanvasElement;
  /** Same size as the photo; opaque where selected. Never modified. */
  initial: HTMLCanvasElement;
  /** The first one starts selected. */
  tools: { value: Tool; label: string }[];
  /** Draws the photo and mask on the visible canvas. */
  paint: (ctx: CanvasRenderingContext2D, photo: HTMLCanvasElement, mask: HTMLCanvasElement) => void;
  /** After each finished action; `edits` is 0 when everything has been undone. */
  onChange: (mask: HTMLCanvasElement, edits: number) => void;
  /** The confirm button(s), opposite Undo. */
  actions: ReactNode;
  testId: string;
}

/** Correct a mask over a photo with a loop, a brush and an eraser. */
export function MaskEditor({ photo, initial, tools, paint, onChange, actions, testId }: Props) {
  const { t } = useTranslation();
  const view = useRef<HTMLCanvasElement>(null);
  const mask = useRef<HTMLCanvasElement | null>(null);
  const history = useRef<HTMLCanvasElement[]>([]);
  const edits = useRef(0);
  const last = useRef<Pt | null>(null);
  const finger = useRef<number | null>(null);   // the pointer that is drawing
  const loop = useRef<Pt[]>([]);
  const [tool, setTool] = useState<Tool>(tools[0].value);
  const [brush, setBrush] = useState(6);   // % of the photo's longest side
  const [zoom, setZoom] = useState(1);
  const [undos, setUndos] = useState(0);
  const paintRef = useRef(paint);
  useEffect(() => { paintRef.current = paint; });

  const draw = useCallback(() => {
    const v = view.current, m = mask.current;
    if (!v || !m) return;
    v.width = photo.width; v.height = photo.height;
    const ctx = ctx2d(v);
    paintRef.current(ctx, photo, m);
    if (loop.current.length > 1) {
      ctx.strokeStyle = "#ff28c8";
      ctx.lineWidth = Math.max(2, Math.max(v.width, v.height) / 300);
      ctx.beginPath();
      loop.current.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      ctx.stroke();
    }
  }, [photo]);

  useEffect(() => {
    mask.current = copyCanvas(initial);
    history.current = [];
    edits.current = 0;
    draw();
  }, [initial, draw]);

  function remember() {
    history.current = [...history.current, copyCanvas(mask.current!)].slice(-MAX_UNDO);
    edits.current += 1;
    setUndos(history.current.length);
  }
  const changed = () => { draw(); onChange(mask.current!, edits.current); };

  function point(e: PointerEvent<HTMLCanvasElement>): Pt {
    const r = e.currentTarget.getBoundingClientRect();
    return [((e.clientX - r.left) / r.width) * e.currentTarget.width,
            ((e.clientY - r.top) / r.height) * e.currentTarget.height];
  }
  function stroke(to: Pt) {
    const m = mask.current, from = last.current;
    if (!m || !from) return;
    const ctx = ctx2d(m);
    ctx.globalCompositeOperation = tool === "erase" ? "destination-out" : "source-over";
    ctx.lineCap = ctx.lineJoin = "round";
    ctx.lineWidth = (brush / 100) * Math.max(m.width, m.height);
    ctx.beginPath(); ctx.moveTo(from[0], from[1]); ctx.lineTo(to[0], to[1]); ctx.stroke();
    last.current = to;
    draw();
  }
  function onDown(e: PointerEvent<HTMLCanvasElement>) {
    // A second finger must not draw or break the stroke in progress.
    if (tool === "move" || !mask.current || e.button > 0 || finger.current !== null) return;
    finger.current = e.pointerId;
    e.currentTarget.setPointerCapture(e.pointerId);
    last.current = point(e);
    if (tool === "loop") { loop.current = [last.current]; return; }
    remember();
    stroke([last.current[0] + 0.01, last.current[1]]);   // a tap leaves a dot
  }
  function onMove(e: PointerEvent<HTMLCanvasElement>) {
    if (finger.current !== e.pointerId) return;
    if (tool !== "loop") { stroke(point(e)); return; }
    loop.current.push(point(e));
    draw();
  }
  function finish(e: PointerEvent<HTMLCanvasElement>, cancelled: boolean) {
    if (finger.current !== e.pointerId) return;
    last.current = finger.current = null;
    if (tool !== "loop") { changed(); return; }
    const drawn = loop.current;
    loop.current = [];
    if (cancelled || isTinyLoop(drawn, photo.width, photo.height)) { draw(); return; }
    remember();
    fillLoop(mask.current!, drawn);
    changed();
  }

  function undo() {
    const prev = history.current.pop();
    if (!prev) return;
    mask.current = prev;
    edits.current -= 1;
    setUndos(history.current.length);
    changed();
  }
  function reset() {
    remember();
    mask.current = copyCanvas(initial);
    changed();
  }

  return (
    <Stack gap="sm">
      <Group gap="sm" wrap="wrap">
        <SegmentedControl size="xs" value={tool} onChange={(v) => setTool(v as Tool)}
          aria-label={t("cutout.tool")} data={tools} />
        <SegmentedControl size="xs" value={String(zoom)} onChange={(v) => setZoom(Number(v))} aria-label={t("cutout.zoom")}
          data={ZOOMS.map((z) => ({ value: String(z), label: `${z}×` }))} />
        <Group gap="xs" wrap="nowrap" style={{ flex: "1 1 160px" }}>
          <Text size="xs">{t("cutout.brush")}</Text>
          <Slider thumbLabel={t("cutout.brush")} min={1} max={20} value={brush} onChange={setBrush}
            size="sm" label={null} style={{ flex: 1 }} />
        </Group>
      </Group>
      <Box style={{ overflow: "auto", maxHeight: "58vh", textAlign: "center" }}>
        <canvas ref={view} data-testid={testId} onPointerDown={onDown} onPointerMove={onMove}
          onPointerUp={(e) => finish(e, false)} onPointerCancel={(e) => finish(e, true)}
          style={{ ...(zoom === 1 ? { maxWidth: "100%", maxHeight: "56vh" } : { width: `${zoom * 100}%` }),
            touchAction: tool === "move" ? "auto" : "none", cursor: tool === "move" ? "grab" : "crosshair" }} />
      </Box>
      <Group justify="space-between">
        <Group gap="xs">
          <Button size="xs" variant="default" disabled={undos === 0} onClick={undo}>{t("cutout.undo")}</Button>
          <Button size="xs" variant="subtle" disabled={undos === 0} onClick={reset}>{t("cutout.reset")}</Button>
        </Group>
        {actions}
      </Group>
    </Stack>
  );
}
