import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Alert, Button, Center, Group, Loader, Modal, Stack, Text, TextInput } from "@mantine/core";
import { fetchPhotoImage } from "../api/client";
import { useProjectStore, activeAngleOf, activeBookOf } from "../store/projectStore";
import { copyCanvas, ctx2d, photoToCanvas } from "../lib/cutout";
import { REGION_COLORS } from "../lib/geometry";
import { canvasToRings, outline, ringsToMask } from "../lib/regionMask";
import { MaskEditor } from "./MaskEditor";

const TINT = "rgba(255, 40, 200, 0.4)";

interface Props {
  /** The region to correct; leave out to draw a new one. */
  regionId?: string;
  onClose: () => void;
}

/** Draw a new region or correct an existing one. Nothing changes until it is saved. */
export function RegionDialog({ regionId, onClose }: Props) {
  const { t } = useTranslation();
  const angle = useProjectStore(activeAngleOf);
  const book = useProjectStore(activeBookOf);
  const addRegion = useProjectStore((s) => s.addRegion);
  const setRegionRings = useProjectStore((s) => s.setRegionRings);
  const region = book?.drawn.find((r) => r.id === regionId);
  const [start] = useState(() => region?.rings ?? []);
  const [rings, setRings] = useState(start);
  const [name, setName] = useState("");
  const [loaded, setLoaded] = useState<{ photo: HTMLCanvasElement; mask: HTMLCanvasElement } | null>(null);
  const [failed, setFailed] = useState(false);
  const photoId = angle?.photoId, width = angle?.width ?? 0, height = angle?.height ?? 0;

  useEffect(() => {
    if (!photoId || !width || !height) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await fetchPhotoImage(photoId);
        if (!res.ok) throw new Error(`photo: ${res.status}`);
        const photo = await photoToCanvas(await res.blob());
        if (!cancelled) setLoaded({ photo, mask: ringsToMask(start, photo, width, height) });
      } catch (e) {
        console.warn("could not open the photo for drawing", e);
        if (!cancelled) setFailed(true);
      }
    })();
    return () => { cancelled = true; };
  }, [photoId, width, height, start]);

  const drawn = book?.drawn;
  const paint = useCallback((ctx: CanvasRenderingContext2D, photo: HTMLCanvasElement, mask: HTMLCanvasElement) => {
    const tint = copyCanvas(mask);
    const c = ctx2d(tint);
    c.globalCompositeOperation = "source-in";   // colour only the selected area
    c.fillStyle = TINT;
    c.fillRect(0, 0, tint.width, tint.height);
    ctx.drawImage(photo, 0, 0);
    ctx.drawImage(tint, 0, 0);
    drawn?.forEach((r, i) => {
      if (r.id !== regionId) outline(ctx, r.rings, photo.width / width, photo.height / height,
        REGION_COLORS[i % REGION_COLORS.length], Math.max(1.5, Math.max(photo.width, photo.height) / 500));
    });
  }, [drawn, regionId, width, height]);

  if (!book) return null;
  const defaultName = t("region.default_name", { n: book.drawn.length + 1 });

  function save() {
    if (region) { if (rings !== start) setRegionRings(region.id, rings); }
    else addRegion(rings, name.trim() || defaultName);
    onClose();
  }

  return (
    <Modal opened onClose={onClose} size="lg" closeOnClickOutside={false}
      title={region ? t("region.edit_title", { name: region.name }) : t("region.new_title")}>
      {failed ? <Alert color="red">{t("region.photo_failed")}</Alert>
        : !loaded ? <Center mih={240}><Loader /></Center>
        : (
          <Stack gap="sm">
            <Text size="sm" c="dimmed">{t("region.draw_hint")}</Text>
            {!region && (
              <TextInput size="xs" aria-label={t("region.name")} placeholder={defaultName} value={name}
                onChange={(e) => setName(e.target.value)} />
            )}
            <MaskEditor photo={loaded.photo} initial={loaded.mask} paint={paint} testId="region-canvas"
              tools={[{ value: "loop", label: t("region.loop") }, { value: "keep", label: t("region.brush") },
                { value: "erase", label: t("cutout.erase") }, { value: "move", label: t("cutout.move") }]}
              // With everything undone, keep the original outline exactly.
              onChange={(m, edits) => setRings(edits === 0 ? start : canvasToRings(m, width, height))}
              actions={
                <Group gap="xs">
                  <Button size="xs" variant="subtle" onClick={onClose}>{t("region.cancel")}</Button>
                  <Button size="xs" onClick={save} disabled={rings.length === 0}>
                    {t(region ? "region.save" : "region.add")}
                  </Button>
                </Group>
              } />
          </Stack>
        )}
    </Modal>
  );
}
