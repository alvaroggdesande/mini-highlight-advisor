import { useTranslation } from "react-i18next";
import { Image, Paper, SimpleGrid, Stack, Text } from "@mantine/core";
import { OSL_PLAN } from "../api/types";
import type { RegionPlanDto, StepImageDto } from "../api/types";
import { StepHeader, StepPaintGuide, StepTip } from "./StepPaint";

function StepCard({ step }: { step: StepImageDto }) {
  const { t } = useTranslation();
  return (
    <Paper p="sm" withBorder mb="sm">
      <StepHeader step={step} />
      {step.paint_hex && <StepPaintGuide step={step} />}
      <StepTip step={step} />
      <SimpleGrid cols={step.is_last || !step.exact_png ? 2 : 3} spacing="xs">
        <Stack gap={4}>
          <Image src={step.zone_png} alt={t("paint.step_zone")} />
          <Text size="xs" c="dimmed" ta="center">{t("paint.step_zone")}</Text>
        </Stack>
        <Stack gap={4}>
          <Image src={step.cumulative_png} alt={t("paint.step_cumulative")} />
          <Text size="xs" c="dimmed" ta="center">{t("paint.step_cumulative")}</Text>
        </Stack>
        {!step.is_last && step.exact_png && (
          <Stack gap={4}>
            <Image src={step.exact_png} alt={t("paint.step_exact")} />
            <Text size="xs" c="dimmed" ta="center">{t("paint.step_exact")}</Text>
          </Stack>
        )}
      </SimpleGrid>
    </Paper>
  );
}

export interface StepListProps { plan: RegionPlanDto; }

/** Steps for a single region. The region name is shown by the selecting tab, so
 *  it is not repeated here. */
export function StepList({ plan }: StepListProps) {
  const { t } = useTranslation();
  if (plan.name === OSL_PLAN && plan.steps.length === 0) return <Text c="dimmed">{t("osl.nothing")}</Text>;
  return (
    <Stack gap="xs">
      <Text size="sm" c="dimmed">{t(plan.name === OSL_PLAN ? "osl.hint" : "paint.steps_hint")}</Text>
      {plan.steps.map((step) => (
        <StepCard key={`${step.kind}-${step.index}`} step={step} />
      ))}
    </Stack>
  );
}
