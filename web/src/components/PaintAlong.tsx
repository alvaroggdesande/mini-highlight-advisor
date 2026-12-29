import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button, Center, CloseButton, Group, Loader, Modal, NativeSelect, Progress, SegmentedControl, Text } from "@mantine/core";
import { OSL_PLAN } from "../api/types";
import type { RegionPlanDto } from "../api/types";
import { useWakeLock } from "../hooks/useWakeLock";
import { loadStep, saveStep } from "../lib/paintProgress";
import { ErrorNotice } from "./ErrorNotice";
import { StepHeader, StepPaintGuide, StepTip } from "./StepPaint";

type View = "zone" | "after" | "final";

export interface PaintAlongProps {
  photoId: string;
  /** Region plan names, in painting order. */
  parts: string[];
  active: string;
  partName: (name: string) => string;
  /** The active part's steps; undefined while they load. */
  plan?: RegionPlanDto;
  error: string | null;
  onSelectPart: (name: string) => void;
  onRetry: () => void;
  onClose: () => void;
}

/** One step at a time, full screen, for a phone propped up at the painting desk:
 *  one big picture, the paint to pick up, and thumb-sized buttons at the bottom. */
export function PaintAlong({ photoId, parts, active, partName, plan, error, onSelectPart, onRetry, onClose }: PaintAlongProps) {
  const { t } = useTranslation();
  useWakeLock();

  return (
    <Modal opened onClose={onClose} fullScreen withCloseButton={false} padding={0}
      transitionProps={{ duration: 0 }} aria-label={t("paint.follow")}
      styles={{ body: { height: "100dvh", display: "flex", flexDirection: "column" } }}>
      <Group px="sm" py={6} gap="xs" wrap="nowrap" justify="space-between">
        {/* Native: the phone's own picker beats a dropdown on a small screen. */}
        {parts.length > 1
          ? <NativeSelect aria-label={t("paint.part")} value={active} style={{ minWidth: 0 }}
              data={parts.map((p) => ({ value: p, label: partName(p) }))}
              onChange={(e) => onSelectPart(e.currentTarget.value)} />
          : <Text fw={600} truncate>{partName(active)}</Text>}
        <CloseButton size="xl" aria-label={t("paint.close")} onClick={onClose} />
      </Group>
      {plan && plan.steps.length > 0
        // Keyed by part, so each part opens at its own remembered step.
        ? <Steps key={active} plan={plan} photoId={photoId} part={active}
            nextPart={parts[parts.indexOf(active) + 1]} partName={partName}
            onSelectPart={onSelectPart} onClose={onClose} />
        : error
          ? <ErrorNotice message={t("errors.steps")} detail={error} onRetry={onRetry} />
          : plan ? plan.name === OSL_PLAN && <Text p="md">{t("osl.nothing")}</Text>
          : <Center flex={1}><Loader /></Center>}
    </Modal>
  );
}

interface StepsProps extends Pick<PaintAlongProps, "photoId" | "partName" | "onSelectPart" | "onClose"> {
  plan: RegionPlanDto;
  part: string;
  nextPart?: string;
}

function Steps({ plan, photoId, part, nextPart, partName, onSelectPart, onClose }: StepsProps) {
  const { t } = useTranslation();
  const total = plan.steps.length;
  // Clamped: the part may have fewer layers than when the step was saved.
  const [index, setIndex] = useState(() => Math.min(loadStep(photoId, part), total - 1));
  const [view, setView] = useState<View>("zone");
  const step = plan.steps[index];
  const last = index === total - 1;

  function go(to: number) {
    setIndex(to);
    setView("zone");
    saveStep(photoId, part, to);
  }
  function finishPart() {
    saveStep(photoId, part, 0);           // done: next time this part starts over
    if (nextPart) onSelectPart(nextPart); else onClose();
  }

  const src = { zone: step.zone_png, after: step.cumulative_png, final: step.exact_png ?? step.cumulative_png }[view];
  const views = [
    { value: "zone", label: t("paint.view_zone") },
    { value: "after", label: t("paint.view_after") },
    ...(step.exact_png && !step.is_last ? [{ value: "final", label: t("paint.view_final") }] : []),
  ];

  return (
    <>
      <Progress value={(100 * (index + 1)) / total} size="sm" radius={0} aria-label={t("paint.step_of", { n: index + 1, total })} />
      <div style={{ flex: 1, minHeight: 0, padding: 8 }}>
        <img src={src} alt={views.find((v) => v.value === view)?.label}
          style={{ width: "100%", height: "100%", objectFit: "contain", display: "block" }} />
      </div>
      <div style={{ padding: "0 12px", paddingBottom: "max(12px, env(safe-area-inset-bottom))" }}>
        <SegmentedControl fullWidth mb="xs" data={views} value={view} onChange={(v) => setView(v as View)} />
        <Text size="xs" c="dimmed" aria-live="polite">{t("paint.step_of", { n: index + 1, total })}</Text>
        <StepHeader step={step} />
        {step.paint_hex && <StepPaintGuide step={step} />}
        <StepTip step={step} />
        <Group grow gap="sm" wrap="nowrap" preventGrowOverflow={false}>
          <Button size="lg" variant="default" disabled={index === 0} onClick={() => go(index - 1)}>{t("paint.back")}</Button>
          <Button size="lg" onClick={last ? finishPart : () => go(index + 1)}>
            {!last ? t("paint.next") : nextPart ? t("paint.next_part", { name: partName(nextPart) }) : t("paint.finish")}
          </Button>
        </Group>
      </div>
    </>
  );
}
