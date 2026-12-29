import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ActionIcon, Alert, Box, Button, Group, Menu, Stack, Text, UnstyledButton } from "@mantine/core";
import { useProjectStore, activeBookOf } from "../../store/projectStore";
import { defaultCoverage, roleNames, ROLE_KEY } from "../../lib/roles";
import { isRampOutOfOrder, paletteHasValidHexes, sortDarkToLight, validHex } from "../../lib/color";
import type { PaintColor } from "../../api/types";
import { StepSection } from "../StepSection";
import { BandCard } from "./BandCard";
import { GeneratePanel } from "./GeneratePanel";
import { PicturePanel } from "./PicturePanel";
import type { Picture } from "./PicturePanel";
import { RampEditor } from "./RampEditor";
import { RecipeLoader } from "./RecipeLoader";

type Source = "scheme" | "ramp" | "recipe" | "picture";

const outOfOrder = (palette: PaintColor[]) => paletteHasValidHexes(palette) && isRampOutOfOrder(palette);

/** Every region's paints at a glance; details open one region and one layer at a time. */
export function ColoursStep() {
  const { t } = useTranslation();
  const book = useProjectStore((s) => activeBookOf(s));
  const setSelected = useProjectStore((s) => s.setSelected);
  const undo = useProjectStore((s) => s.undo);
  const canUndo = useProjectStore((s) => s.undoSnapshot !== null);
  const [open, setOpen] = useState(false);          // the selected region's layers
  const [source, setSource] = useState<Source | null>(null);
  const [picture, setPicture] = useState<Picture | null>(null);   // kept while the panel is closed

  if (!book) return null;
  const regions = [
    { id: "whole", name: t("region.whole_mini"), palette: book.whole.palette, blank: false },
    ...book.drawn.map((r) => ({ id: r.id, name: r.name, palette: r.palette, blank: !!r.blank })),
  ];
  const g = book.selected;
  const current = regions[g];
  if (!current) return null;
  const titles: Record<Source, string> = {
    scheme: `${t("studio.from_main")} · ${t("studio.all_regions")}`,
    ramp: `${t("studio.from_one")} · ${current.name}`,
    recipe: `${t("studio.from_recipe")} · ${current.name}`,
    picture: `${t("studio.from_picture")} · ${current.name}`,
  };

  return (
    <StepSection n={2} title={t("studio.step_colours")} testId="step-colours"
      right={
        <Group gap="xs" ml="auto">
          {canUndo && <Button size="xs" variant="subtle" aria-label={t("colour.undo")} onClick={undo}>↺ {t("colour.undo")}</Button>}
          <Menu position="bottom-end" withArrow>
            <Menu.Target><Button size="xs">{t("studio.get_colours")} ▾</Button></Menu.Target>
            <Menu.Dropdown>
              <Menu.Label>{t("studio.all_regions")}</Menu.Label>
              <Menu.Item onClick={() => setSource("scheme")}>{t("studio.from_main")}</Menu.Item>
              <Menu.Label>{t("studio.only_region", { name: current.name })}</Menu.Label>
              <Menu.Item onClick={() => setSource("picture")}>{t("studio.from_picture")}</Menu.Item>
              <Menu.Item onClick={() => setSource("ramp")}>{t("studio.from_one")}</Menu.Item>
              <Menu.Item onClick={() => setSource("recipe")}>{t("studio.from_recipe")}</Menu.Item>
            </Menu.Dropdown>
          </Menu>
        </Group>
      }>
      {source && (
        <Box p="sm" data-testid="colour-source" style={{ border: "1px solid var(--mantine-primary-color-filled)", borderRadius: 6 }}>
          <Group justify="space-between" wrap="nowrap" mb="xs">
            <Text size="sm" fw={600}>{titles[source]}</Text>
            <ActionIcon size="sm" variant="subtle" aria-label={t("paint.close")} onClick={() => setSource(null)}>✕</ActionIcon>
          </Group>
          {source === "scheme" && <GeneratePanel onDone={() => setSource(null)} />}
          {source === "picture" && <PicturePanel picture={picture} onPicture={setPicture} regionName={current.name} />}
          {/* Keyed by region: a colour seeded from one region must not carry over to another. */}
          {source === "ramp" && <RampEditor key={current.id} />}
          {source === "recipe" && <RecipeLoader key={current.id} onRecipeLoaded={() => setSource(null)} />}
        </Box>
      )}
      <Stack gap={4}>
        {regions.map((r, i) => {
          const expanded = open && i === g;
          return (
            <Box key={r.id} style={{ borderRadius: 6, background: i === g ? "var(--mantine-primary-color-light)" : undefined }}>
              <UnstyledButton w="100%" p={6} data-testid={`colours-${i}`} aria-expanded={expanded}
                onClick={() => { setOpen(i !== g || !open); setSelected(i); }}>
                <Group gap="xs" wrap="nowrap" opacity={r.blank ? 0.45 : 1}>
                  <Text size="xs" w={10} aria-hidden>{expanded ? "▾" : "▸"}</Text>
                  <Text size="sm" truncate style={{ flex: "0 1 130px", minWidth: 70 }}>{r.name}</Text>
                  <Group gap={4} wrap="nowrap" style={{ flex: "1 1 0", maxWidth: 300 }}>
                    {r.palette.map((p, k) => (
                      <Box key={k} title={p.name === "custom" ? p.hex : p.name} h={28} bg={validHex(p.hex) ?? "#808080"}
                        style={{ flex: 1, borderRadius: 4, border: "1px solid rgba(255, 255, 255, 0.2)" }} />
                    ))}
                  </Group>
                  {!expanded && outOfOrder(r.palette) &&
                    <Text size="sm" c="yellow" role="img" aria-label={t("layers.out_of_order")} title={t("layers.out_of_order")}>⚠</Text>}
                </Group>
              </UnstyledButton>
              {expanded && <RegionLayers key={r.id} g={i} />}
            </Box>
          );
        })}
      </Stack>
    </StepSection>
  );
}

function RegionLayers({ g }: { g: number }) {
  const { t } = useTranslation();
  const region = useProjectStore((s) => {
    const book = activeBookOf(s);
    return g === 0 ? book?.whole : book?.drawn[g - 1];
  });
  const setCoverage = useProjectStore((s) => s.setCoverage);
  const setPaletteAt = useProjectStore((s) => s.setPaletteAt);
  const setBandCount = useProjectStore((s) => s.setBandCount);
  const setHexSlot = useProjectStore((s) => s.setHexSlot);
  const snapshotUndo = useProjectStore((s) => s.snapshotUndo);
  const [layer, setLayer] = useState<number | null>(null);

  if (!region) return null;
  const { palette, coverage, material } = region;
  const n = palette.length;
  const roles = roleNames(n).map((r) => t(ROLE_KEY[r] ?? r));

  // Adjust one layer; the last layer always fills the rest.
  const handleCoverage = (i: number, val: number) => {
    const others = coverage.reduce((sum, v, j) => (j !== i && j !== n - 1 ? sum + v : sum), 0);
    const newCov = coverage.slice();
    newCov[i] = Math.min(val / 100, Math.max(0, 1 - others - 0.03));
    newCov[n - 1] = Math.max(0, 1 - newCov.slice(0, n - 1).reduce((a, b) => a + b, 0));
    setCoverage(newCov);
  };
  const addLayer = () => {
    snapshotUndo();
    setBandCount(n + 1);
    setHexSlot(g, n, palette[n - 1]?.hex ?? "#808080");
    setLayer(n);
  };

  return (
    <Stack gap={4} px={6} pb="xs">
      {outOfOrder(palette) && (
        <Alert color="yellow" variant="light" p="xs">
          <Group justify="space-between" gap="xs">
            <Text size="sm">{t("layers.out_of_order")}</Text>
            <Button size="xs" variant="light" color="yellow"
              onClick={() => { setPaletteAt(g, sortDarkToLight(palette)); setLayer(null); }}>
              {t("layers.sort")}
            </Button>
          </Group>
        </Alert>
      )}
      {palette.map((paint, i) => (
        <BandCard key={i} g={g} i={i} paint={paint} finish={material} n={n} palette={palette}
          role={roles[i]} coverageValue={coverage[i] ?? 0} isAuto={i === n - 1} onCoverage={handleCoverage}
          open={layer === i} onToggle={() => setLayer(layer === i ? null : i)} onRemoved={() => setLayer(null)} />
      ))}
      <Group gap="xs">
        <Button size="xs" variant="subtle" onClick={addLayer} disabled={n >= 7}>{t("colour.add_band")}</Button>
        <Button size="xs" variant="subtle"
          onClick={() => { snapshotUndo(); setCoverage(defaultCoverage(n)); }}>{t("colour.reset_coverage")}</Button>
      </Group>
    </Stack>
  );
}
