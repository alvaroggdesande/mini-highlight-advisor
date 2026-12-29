import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Alert, Button, Center, Group, Loader, Modal, Stack, Text, TextInput } from "@mantine/core";
import { useProjectStore, activeAngleOf } from "../store/projectStore";
import { photoToCanvas } from "../lib/cutout";
import { cardFileName, cardParts, drawCard, oslPart } from "../lib/shareCard";
import { fetchPhotoImage, fetchSteps } from "../api/client";
import { OSL_PLAN, type StepImageDto } from "../api/types";
import { track } from "../lib/track";

/** The OSL steps, or null when the server no longer has them. */
async function loadOsl(token?: string): Promise<StepImageDto[] | null> {
  if (!token) return [];
  try { return (await fetchSteps(token, OSL_PLAN)).plans[0]?.steps ?? []; }
  catch (e) { console.warn("card without the OSL paints", e); return null; }
}

async function loadImage(src: string): Promise<HTMLImageElement> {
  const img = new Image();
  img.src = src;
  await img.decode();
  return img;
}

const canShareFiles = (): boolean => {
  try { return !!navigator.canShare?.({ files: [new File([], "card.png", { type: "image/png" })] }); }
  catch { return false; }
};

/** One picture to post: bare photo, plan and paints. Made here; nothing is uploaded. */
export function ShareCardDialog({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const [angle] = useState(() => activeAngleOf(useProjectStore.getState()));
  const [title, setTitle] = useState(() => useProjectStore.getState().projectName ?? "");
  const [images, setImages] = useState<{ photo: HTMLCanvasElement; plan: HTMLImageElement } | null>(null);
  const [osl, setOsl] = useState<StepImageDto[] | null>([]);
  const [failed, setFailed] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => { track("share card opened"); }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        if (!angle?.photoId || !angle.preview || !angle.crop) throw new Error("no preview");
        const res = await fetchPhotoImage(angle.photoId);
        if (!res.ok) throw new Error(`photo: ${res.status}`);
        const [photo, plan, steps] = await Promise.all([
          res.blob().then(photoToCanvas), loadImage(angle.preview), loadOsl(angle.oslToken)]);
        if (!cancelled) { setOsl(steps); setImages({ photo, plan }); }
      } catch (e) {
        console.warn("could not make the card", e);
        if (!cancelled) setFailed(true);
      }
    })();
    return () => { cancelled = true; };
  }, [angle]);

  useEffect(() => {
    if (!images || !angle?.crop || !canvasRef.current) return;
    try {
      drawCard(canvasRef.current, {
        ...images, title, crop: angle.crop, parts: [...cardParts(angle.book, t), ...oslPart(osl ?? [], t)],
        labels: { bare: t("card.bare"), plan: t("card.plan"), madeWith: t("card.made_with"), more: (n) => t("card.more", { n }) },
      });
    } catch (e) {
      console.warn("could not draw the card", e);
      setFailed(true);
    }
  }, [images, osl, angle, title, t]);

  const toFile = () => new Promise<File>((resolve, reject) =>
    canvasRef.current!.toBlob((b) => b
      ? resolve(new File([b], cardFileName(title), { type: "image/png" }))
      : reject(new Error("empty card")), "image/png"));

  async function download() {
    try {
      const file = await toFile();
      const url = URL.createObjectURL(file);
      const a = document.createElement("a");
      a.href = url; a.download = file.name; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);   // some phones read it after the click
    } catch (e) { console.warn("download failed", e); setFailed(true); }
  }

  async function share() {
    try { await navigator.share({ files: [await toFile()] }); }
    catch (e) {
      if ((e as Error).name === "AbortError") return;   // the user closed the share sheet
      console.warn("share failed, downloading instead", e);
      await download();
    }
  }

  return (
    <Modal opened onClose={onClose} size="md" title={t("card.title")}>
      {failed ? <Alert color="red">{t("card.failed")}</Alert>
        : !images ? <Center mih={240}><Loader /></Center>
        : (
          <Stack gap="sm">
            <TextInput size="xs" label={t("card.name")} value={title} maxLength={60}
              onChange={(e) => setTitle(e.target.value)} />
            <canvas ref={canvasRef} role="img" aria-label={t("card.alt")} data-testid="share-card"
              style={{ width: "100%", display: "block", borderRadius: 8 }} />
            {!osl && <Text size="xs" c="dimmed">{t("card.no_osl")}</Text>}
            <Group gap="xs" justify="flex-end">
              {canShareFiles() && <Button size="xs" variant="light" onClick={share}>{t("card.share")}</Button>}
              <Button size="xs" onClick={download}>{t("card.download")}</Button>
            </Group>
          </Stack>
        )}
    </Modal>
  );
}
