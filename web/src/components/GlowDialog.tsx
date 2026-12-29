import { useState } from "react";
import type { MouseEvent } from "react";
import { useTranslation } from "react-i18next";
import { Button, ColorInput, ColorSwatch, Group, Loader, Modal, Slider, Stack, Text, UnstyledButton } from "@mantine/core";
import type { Crop, Glow } from "../api/types";
import { useProjectStore, activeAngleOf } from "../store/projectStore";
import { validHex } from "../lib/color";
import { ErrorNotice } from "./ErrorNotice";

const PRESETS = [["torch", "#ff7814"], ["plasma", "#3cc8ff"], ["gem", "#3cff46"]] as const;

/** A first light in the middle, so opening the dialog already shows something. */
const firstGlow = ([y0, y1, x0, x1]: Crop): Glow =>
  ({ x: (x0 + x1) / 2, y: (y0 + y1) / 2, colour: PRESETS[2][1], strength: 0.6, reach: 0.2, dark: 0.5 });

/** One quiet line in the Studio; everything else about the glow lives in the dialog. */
export function GlowButton() {
  const { t } = useTranslation();
  const angle = useProjectStore(activeAngleOf);
  const setSettings = useProjectStore((s) => s.setSettings);
  const [open, setOpen] = useState(false);
  const glow = angle?.settings.glow;
  const crop = angle?.crop;

  return (
    <>
      <Button size="xs" variant="subtle" justify="flex-start" style={{ alignSelf: "flex-start" }} disabled={!crop}
        onClick={() => { if (!glow && crop) setSettings({ glow: firstGlow(crop) }); setOpen(true); }}>
        {glow ? t("glow.edit") : t("glow.add")}
        {glow && <ColorSwatch color={glow.colour} size={14} ml={8} />}
      </Button>
      {open && glow && <GlowDialog glow={glow} onClose={() => setOpen(false)} />}
    </>
  );
}

function GlowDialog({ glow, onClose }: { glow: Glow; onClose: () => void }) {
  const { t } = useTranslation();
  const angle = useProjectStore(activeAngleOf);
  const setSettings = useProjectStore((s) => s.setSettings);
  const retry = useProjectStore((s) => s.retryAnalyze);
  const [colour, setColour] = useState(glow.colour);   // may be half-typed; only a full colour is used
  const patch = (p: Partial<Glow>) => setSettings({ glow: { ...glow, ...p } });
  const crop = angle?.crop;

  function place(e: MouseEvent<HTMLImageElement>) {
    if (!crop) return;
    const [y0, y1, x0, x1] = crop;
    const r = e.currentTarget.getBoundingClientRect();
    patch({ x: x0 + ((e.clientX - r.left) / r.width) * (x1 - x0),
            y: y0 + ((e.clientY - r.top) / r.height) * (y1 - y0) });
  }
  function pick(hex: string) {
    setColour(hex);
    const full = validHex(hex);
    if (full) patch({ colour: full });
  }

  return (
    <Modal opened onClose={onClose} title={t("glow.title")} size="md">
      <Stack gap="sm">
        <Text size="xs" c="dimmed">{t("glow.hint")}</Text>
        {angle?.error && <ErrorNotice message={t("errors.analyze")} detail={angle.error} onRetry={retry} />}
        {angle?.preview && crop && (
          <div style={{ position: "relative", alignSelf: "center", lineHeight: 0 }}>
            <img src={angle.preview} alt={t("glow.picture")} onClick={place} draggable={false}
              style={{ maxWidth: "100%", maxHeight: "45vh", cursor: "crosshair", borderRadius: 8 }} />
            <span aria-hidden style={{
              position: "absolute", width: 22, height: 22, borderRadius: "50%", pointerEvents: "none",
              border: "2px solid #fff", boxShadow: "0 0 0 1px #000", transform: "translate(-50%, -50%)",
              left: `${(100 * (glow.x - crop[2])) / (crop[3] - crop[2])}%`,
              top: `${(100 * (glow.y - crop[0])) / (crop[1] - crop[0])}%`,
            }} />
            {angle.analyzing && <Loader size="sm" color="white" pos="absolute" top={8} left={8} />}
          </div>
        )}
        <Group gap="xs" align="flex-end">
          <ColorInput size="xs" label={t("glow.colour")} value={colour} format="hex" withEyeDropper={false}
            style={{ flex: 1 }} onChange={setColour} onChangeEnd={pick} onBlur={() => pick(validHex(colour) ?? glow.colour)} />
          {PRESETS.map(([name, hex]) => (
            <UnstyledButton key={name} aria-label={t(`glow.${name}`)} title={t(`glow.${name}`)} mb={2} onClick={() => pick(hex)}>
              <ColorSwatch color={hex} size={26} />
            </UnstyledButton>
          ))}
        </Group>
        <GlowSlider label={t("glow.strength")} value={glow.strength} min={0.1} max={1} onCommit={(strength) => patch({ strength })} />
        <GlowSlider label={t("glow.reach")} value={glow.reach} min={0.05} max={0.6} onCommit={(reach) => patch({ reach })} />
        <GlowSlider label={t("glow.dark")} value={glow.dark} min={0} max={0.9} onCommit={(dark) => patch({ dark })} />
        <Group justify="space-between">
          <Button size="xs" variant="subtle" color="red"
            onClick={() => { setSettings({ glow: null }); onClose(); }}>{t("glow.remove")}</Button>
          <Button size="xs" onClick={onClose}>{t("glow.done")}</Button>
        </Group>
      </Stack>
    </Modal>
  );
}

interface SliderProps { label: string; value: number; min: number; max: number; onCommit: (v: number) => void }

/** Applied on release, so a drag is one new preview, not dozens. */
function GlowSlider({ label, value, min, max, onCommit }: SliderProps) {
  const [drag, setDrag] = useState<number | null>(null);
  return (
    <Group gap="xs" wrap="nowrap">
      <Text size="xs" miw={110}>{label}</Text>
      <Slider style={{ flex: 1 }} size="sm" thumbLabel={label} label={null} min={min} max={max} step={0.05}
        value={drag ?? value} onChange={setDrag} onChangeEnd={(v) => { setDrag(null); onCommit(v); }} />
    </Group>
  );
}
