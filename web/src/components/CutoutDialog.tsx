import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button, Center, Loader, Modal, Progress, Stack, Text } from "@mantine/core";
import { applyMask, copyCanvas, ctx2d, findMini, photoToCanvas } from "../lib/cutout";
import { MaskEditor } from "./MaskEditor";

const REMOVED = "rgba(224, 52, 139, 0.6)";

interface Props {
  photo: Blob;
  /** The cut-out PNG, or the untouched photo when no model could run (the server then guesses). */
  onDone: (result: Blob) => void;
  onCancel: () => void;
}

function paint(ctx: CanvasRenderingContext2D, photo: HTMLCanvasElement, mask: HTMLCanvasElement) {
  const shade = copyCanvas(mask);
  const s = ctx2d(shade);
  s.globalCompositeOperation = "source-out";   // fill only where the mask is empty
  s.fillStyle = REMOVED;
  s.fillRect(0, 0, shade.width, shade.height);
  ctx.drawImage(photo, 0, 0);
  ctx.drawImage(shade, 0, 0);
}

/** Shows what will be treated as the mini and lets the user fix it with a brush. */
export function CutoutDialog({ photo, onDone, onCancel }: Props) {
  const { t } = useTranslation();
  const [found, setFound] = useState<{ image: HTMLCanvasElement; mask: HTMLCanvasElement } | null>(null);
  const mask = useRef<HTMLCanvasElement | null>(null);
  const [progress, setProgress] = useState(0);
  const [saving, setSaving] = useState(false);
  const done = useRef(onDone);
  useEffect(() => { done.current = onDone; });

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const image = await photoToCanvas(photo);
        const m = await findMini(image, (f) => { if (!cancelled) setProgress(f); });
        if (cancelled) return;
        mask.current = m;
        setFound({ image, mask: m });
      } catch (e) {
        console.warn("background removal unavailable, using the server's", e);
        if (!cancelled) done.current(photo);
      }
    })();
    return () => { cancelled = true; };
  }, [photo]);

  async function confirm() {
    if (!found || !mask.current) return;
    setSaving(true);
    try { onDone(await applyMask(found.image, mask.current)); }
    catch { onDone(photo); }
  }

  return (
    <Modal opened onClose={onCancel} title={t("cutout.title")} size="lg" closeOnClickOutside={false}>
      {!found ? (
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
          <MaskEditor photo={found.image} initial={found.mask} paint={paint} testId="cutout-canvas"
            tools={(["erase", "keep", "move"] as const).map((v) => ({ value: v, label: t(`cutout.${v}`) }))}
            onChange={(m) => { mask.current = m; }}
            actions={<Button loading={saving} onClick={confirm}>{t("cutout.use")}</Button>} />
        </Stack>
      )}
    </Modal>
  );
}
