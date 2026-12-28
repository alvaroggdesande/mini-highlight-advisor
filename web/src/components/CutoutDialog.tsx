import { useCallback, useEffect, useRef, useState } from "react";
import type { PointerEvent } from "react";
import { useTranslation } from "react-i18next";
import { Box, Button, Center, Group, Loader, Modal, Progress, SegmentedControl, Slider, Stack, Text } from "@mantine/core";
import { applyMask, copyCanvas, ctx2d, findMini, photoToCanvas } from "../lib/cutout";

type Tool = "keep" | "erase" | "move";
const REMOVED = "rgba(224, 52, 139, 0.6)";
const MAX_UNDO = 12;
const ZOOMS = [1, 2, 3];

interface Props {
  photo: Blob;
  /** The cut-out PNG, or the untouched photo when no model could run (the server then guesses). */
  onDone: (result: Blob) => void;
  onCancel: () => void;
}

/** Shows what will be treated as the mini and lets the user fix it with a brush. */
export function CutoutDialog({ photo, onDone, onCancel }: Props) {
  const { t } = useTranslation();
  const view = useRef<HTMLCanvasElement>(null);
  const image = useRef<HTMLCanvasElement | null>(null);
  const mask = useRef<HTMLCanvasElement | null>(null);
  const start = useRef<HTMLCanvasElement | null>(null);
  const history = useRef<HTMLCanvasElement[]>([]);
  const last = useRef<{ x: number; y: number } | null>(null);
  const [ready, setReady] = useState(false);
  const [progress, setProgress] = useState(0);
  const [tool, setTool] = useState<Tool>("erase");
  const [brush, setBrush] = useState(6);   // % of the photo's longest side
  const [zoom, setZoom] = useState(1);
  const [undos, setUndos] = useState(0);
  const [saving, setSaving] = useState(false);
  const done = useRef(onDone);
  useEffect(() => { done.current = onDone; });

  const draw = useCallback(() => {
    const v = view.current, p = image.current, m = mask.current;
    if (!v || !p || !m) return;
    v.width = p.width; v.height = p.height;
    const shade = copyCanvas(m);
    const s = ctx2d(shade);
    s.globalCompositeOperation = "source-out";   // fill only where the mask is empty
    s.fillStyle = REMOVED;
    s.fillRect(0, 0, shade.width, shade.height);
    const ctx = ctx2d(v);
    ctx.drawImage(p, 0, 0);
    ctx.drawImage(shade, 0, 0);
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const p = await photoToCanvas(photo);
        const m = await findMini(p, (f) => { if (!cancelled) setProgress(f); });
        if (cancelled) return;
        image.current = p; mask.current = m; start.current = copyCanvas(m);
        setReady(true);
      } catch (e) {
        console.warn("background removal unavailable, using the server's", e);
        if (!cancelled) done.current(photo);
      }
    })();
    return () => { cancelled = true; };
  }, [photo]);

  useEffect(() => { if (ready) draw(); }, [ready, draw]);

  function point(e: PointerEvent<HTMLCanvasElement>) {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * e.currentTarget.width,
             y: ((e.clientY - r.top) / r.height) * e.currentTarget.height };
  }
  function stroke(to: { x: number; y: number }) {
    const m = mask.current, from = last.current;
    if (!m || !from) return;
    const ctx = ctx2d(m);
    ctx.globalCompositeOperation = tool === "erase" ? "destination-out" : "source-over";
    ctx.lineCap = ctx.lineJoin = "round";
    ctx.lineWidth = (brush / 100) * Math.max(m.width, m.height);
    ctx.beginPath(); ctx.moveTo(from.x, from.y); ctx.lineTo(to.x, to.y); ctx.stroke();
    last.current = to;
    draw();
  }
  function onDown(e: PointerEvent<HTMLCanvasElement>) {
    if (tool === "move" || !mask.current || e.button > 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    history.current = [...history.current, copyCanvas(mask.current)].slice(-MAX_UNDO);
    setUndos(history.current.length);
    last.current = point(e);
    stroke({ x: last.current.x + 0.01, y: last.current.y });   // a tap leaves a dot
  }
  const onMove = (e: PointerEvent<HTMLCanvasElement>) => { if (last.current) stroke(point(e)); };
  const onUp = () => { last.current = null; };

  function undo() {
    const prev = history.current.pop();
    if (prev) mask.current = prev;
    setUndos(history.current.length);
    draw();
  }
  function reset() {
    if (!start.current || !mask.current) return;
    history.current = [...history.current, mask.current].slice(-MAX_UNDO);
    mask.current = copyCanvas(start.current);
    setUndos(history.current.length);
    draw();
  }
  async function confirm() {
    if (!image.current || !mask.current) return;
    setSaving(true);
    try { onDone(await applyMask(image.current, mask.current)); }
    catch { onDone(photo); }
  }

  return (
    <Modal opened onClose={onCancel} title={t("cutout.title")} size="lg" closeOnClickOutside={false}>
      {!ready ? (
        <Center mih={240}>
          <Stack align="center" gap="xs" w="100%" maw={320}>
            <Loader />
            <Text size="sm">{t("cutout.working")}</Text>
            {progress > 0 && progress < 1 && (
              <>
                <Progress value={progress * 100} w="100%" aria-label={t("cutout.downloading")} />
                <Text size="xs" c="dimmed" ta="center">{t("cutout.downloading")}</Text>
              </>
            )}
          </Stack>
        </Center>
      ) : (
        <Stack gap="sm">
          <Text size="sm" c="dimmed">{t("cutout.hint")}</Text>
          <Group gap="sm" wrap="wrap">
            <SegmentedControl size="xs" value={tool} onChange={(v) => setTool(v as Tool)} aria-label={t("cutout.tool")}
              data={(["erase", "keep", "move"] as const).map((v) => ({ value: v, label: t(`cutout.${v}`) }))} />
            <SegmentedControl size="xs" value={String(zoom)} onChange={(v) => setZoom(Number(v))} aria-label={t("cutout.zoom")}
              data={ZOOMS.map((z) => ({ value: String(z), label: `${z}×` }))} />
            <Group gap="xs" wrap="nowrap" style={{ flex: "1 1 160px" }}>
              <Text size="xs">{t("cutout.brush")}</Text>
              <Slider thumbLabel={t("cutout.brush")} min={1} max={20} value={brush} onChange={setBrush}
                size="sm" label={null} style={{ flex: 1 }} />
            </Group>
          </Group>
          <Box style={{ overflow: "auto", maxHeight: "58vh", textAlign: "center" }}>
            <canvas ref={view} data-testid="cutout-canvas" onPointerDown={onDown} onPointerMove={onMove}
              onPointerUp={onUp} onPointerCancel={onUp}
              style={{ ...(zoom === 1 ? { maxWidth: "100%", maxHeight: "56vh" } : { width: `${zoom * 100}%` }),
                touchAction: tool === "move" ? "auto" : "none", cursor: tool === "move" ? "grab" : "crosshair" }} />
          </Box>
          <Group justify="space-between">
            <Group gap="xs">
              <Button size="xs" variant="default" disabled={undos === 0} onClick={undo}>{t("cutout.undo")}</Button>
              <Button size="xs" variant="subtle" disabled={undos === 0} onClick={reset}>{t("cutout.reset")}</Button>
            </Group>
            <Button loading={saving} onClick={confirm}>{t("cutout.use")}</Button>
          </Group>
        </Stack>
      )}
    </Modal>
  );
}
