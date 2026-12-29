import { useTranslation } from "react-i18next";
import { ColorSwatch, Group, Text } from "@mantine/core";
import type { StepImageDto } from "../api/types";
import { ROLE_KEY } from "../lib/roles";
import { useMatch } from "../hooks/useMatch";
import { matchPhrase } from "../lib/matchPhrase";
import { validHex } from "../lib/color";

/** Under a step's header: owned / not owned for a catalogue paint, or the mix
 *  guide from your collection for a custom hex (as the Streamlit Paint tab did). */
export function StepPaintGuide({ step }: { step: StepImageDto }) {
  const { t } = useTranslation();
  const isCustom = !step.paint_code;
  const { result, hasOwned, ownedCodes } = useMatch(
    isCustom ? validHex(step.paint_hex) : null, step.paint_finish ?? "matte");
  if (!isCustom) {
    return <Text size="xs" c="dimmed" mt={-6} mb="xs" data-testid="step-guide">
      {step.paint_hex} · {ownedCodes.has(step.paint_code!) ? t("colour.owned") : t("colour.not_owned")}
    </Text>;
  }
  if (!result) return null;
  return <Text size="xs" c="dimmed" mt={-6} mb="xs" data-testid="step-guide">
    {matchPhrase(result, hasOwned, t)}
  </Text>;
}

const OSL_TIP: Record<string, string> = {
  "OSL Light": "osl.tip_light", "OSL Wide Glaze": "osl.tip_wide",
  "OSL Tight Glaze": "osl.tip_tight", "OSL Bright Spots": "osl.tip_bright",
};

/** How to paint an OSL step; nothing for the usual layers. */
export function StepTip({ step }: { step: StepImageDto }) {
  const { t } = useTranslation();
  const tip = step.kind === "osl" && OSL_TIP[step.label];
  if (!tip) return null;
  return <Text size="sm" mb="xs">{t(tip)}{step.dark_beneath && ` ${t("osl.tip_dark")}`}</Text>;
}

export function StepHeader({ step }: { step: StepImageDto }) {
  const { t } = useTranslation();
  const role = t(ROLE_KEY[step.label] ?? step.label);
  if (!step.paint_name) return <Text fw={600} mb="xs">{role}</Text>;
  return (
    <Group gap="xs" mb="xs" wrap="nowrap">
      {step.paint_hex && <ColorSwatch data-testid="step-swatch" color={step.paint_hex} size={20} />}
      <Text fw={600}>
        {role} — {step.paint_name}
        {step.paint_code && <Text span c="dimmed" fw={400}> · {step.paint_code}</Text>}
      </Text>
    </Group>
  );
}
