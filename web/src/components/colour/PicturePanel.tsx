import { useEffect, useRef, useState } from "react";
import type { MouseEvent } from "react";
import { useTranslation } from "react-i18next";
import { Button, FileButton, Group, Stack, Text, UnstyledButton } from "@mantine/core";
import { useProjectStore, activeBookOf } from "../../store/projectStore";
import type { Book } from "../../store/projectStore";
import { generateScheme } from "../../api/client";
import { ctx2d, photoToCanvas } from "../../lib/cutout";
import { mainColours, patchColour } from "../../lib/pictureColours";
import { ErrorNotice } from "../ErrorNotice";

export interface Picture { canvas: HTMLCanvasElement; colours: string[] }

const LOOK = 160, PATCH = 5;   // px: size the colours are searched at; side of a tapped patch
const regionOf = (book: Book | undefined) => (book?.selected ? book.drawn[book.selected - 1] : book?.whole);

async function readPicture(file: Blob): Promise<Picture> {
  const canvas = await photoToCanvas(file);
  const k = Math.min(1, LOOK / Math.max(canvas.width, canvas.height));
  const small = document.createElement("canvas");
  small.width = Math.max(1, Math.round(canvas.width * k));
  small.height = Math.max(1, Math.round(canvas.height * k));
  const c = ctx2d(small);
  c.drawImage(canvas, 0, 0, small.width, small.height);
  return { canvas, colours: mainColours(c.getImageData(0, 0, small.width, small.height).data) };
}

/** Pick a colour from box art or a photo and use it for the selected region. The picture is not uploaded. */
export function PicturePanel({ picture, onPicture, regionName }: {
  picture: Picture | null; onPicture: (p: Picture) => void; regionName: string;
}) {
  const { t } = useTranslation();
  const setPaletteAt = useProjectStore((s) => s.setPaletteAt);
  const snapshotUndo = useProjectStore((s) => s.snapshotUndo);
  const [used, setUsed] = useState<string | null>(null);
  const [error, setError] = useState<{ message: string; detail?: string } | null>(null);
  const view = useRef<HTMLCanvasElement>(null);
  const latest = useRef(0);

  useEffect(() => {
    if (!picture || !view.current) return;
    view.current.width = picture.canvas.width;
    view.current.height = picture.canvas.height;
    ctx2d(view.current).drawImage(picture.canvas, 0, 0);
  }, [picture]);

  async function load(file: File | null) {
    if (!file) return;
    setError(null); setUsed(null);
    try { onPicture(await readPicture(file)); }
    catch (e) { console.warn("could not read the picture", e); setError({ message: t("picture.unreadable") }); }
  }

  async function apply(hex: string) {
    const before = useProjectStore.getState(), book = activeBookOf(before), region = regionOf(book);
    if (!book || !region) return;
    const run = ++latest.current, g = book.selected, name = "region";
    setUsed(hex); setError(null);
    try {
      const { palettes } = await generateScheme({
        specs: [{ region_name: name, surface: region.surface ?? "other", n_bands: region.palette.length, is_anchor: true }],
        anchor_name: name, anchor_hex: hex, mood: "neutral", variant: "complementary", owned_codes: [],
      });
      // A newer tap, or a region deleted or switched meanwhile: this answer belongs nowhere.
      const now = useProjectStore.getState(), current = activeBookOf(now);
      const same = now.activeAngle === before.activeAngle && current &&
        (g === 0 || current.drawn[g - 1]?.id === book.drawn[g - 1].id);
      if (run !== latest.current || !same || !palettes[name]) return;
      snapshotUndo();
      setPaletteAt(g, palettes[name]);
    } catch (e) {
      if (run === latest.current) setError({ message: t("errors.generate"), detail: e instanceof Error ? e.message : String(e) });
    }
  }

  function tap(e: MouseEvent<HTMLCanvasElement>) {
    if (!picture) return;
    const { canvas } = picture, box = e.currentTarget.getBoundingClientRect();
    const at = (v: number, side: number) => Math.max(0, Math.min(side - PATCH, Math.round(v * side - PATCH / 2)));
    const x = at((e.clientX - box.left) / box.width, canvas.width), y = at((e.clientY - box.top) / box.height, canvas.height);
    const hex = patchColour(ctx2d(canvas).getImageData(x, y, PATCH, PATCH).data);
    if (hex) void apply(hex);
  }

  const swatches = picture && used && !picture.colours.includes(used) ? [...picture.colours, used] : picture?.colours ?? [];
  return (
    <Stack gap="xs">
      {picture && (
        <>
          <canvas ref={view} role="img" aria-label={t("picture.alt")} onClick={tap} data-testid="picture"
            style={{ maxWidth: "100%", maxHeight: 280, alignSelf: "flex-start", borderRadius: 6, cursor: "crosshair" }} />
          <Group gap={6}>
            {swatches.map((hex) => (
              <UnstyledButton key={hex} w={44} h={44} aria-label={t("picture.use", { hex })} title={hex}
                aria-pressed={hex === used} onClick={() => void apply(hex)}
                style={{ background: hex, borderRadius: 6, border: "1px solid rgba(255, 255, 255, 0.35)",
                         outline: hex === used ? "2px solid var(--mantine-color-white)" : undefined, outlineOffset: 1 }} />
            ))}
          </Group>
          <Text size="xs">{t("picture.hint", { name: regionName })}</Text>
        </>
      )}
      {error && <ErrorNotice message={error.message} detail={error.detail} />}
      <Group gap="xs">
        <FileButton accept="image/*" onChange={load}>
          {(props) => <Button {...props} size="xs" variant={picture ? "subtle" : "filled"}>
            {t(picture ? "picture.another" : "picture.choose")}</Button>}
        </FileButton>
        <Text size="xs" c="dimmed">{t("picture.private")}</Text>
      </Group>
    </Stack>
  );
}
