import { useState, useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { Button, Center, Group, Loader, Tabs, Text } from "@mantine/core";
import { fetchSteps, fetchPlanNames, analyze, TokenExpiredError } from "../api/client";
import { useProjectStore, activeAngleOf } from "../store/projectStore";
import { StepList } from "./StepList";
import { PaintAlong } from "./PaintAlong";
import { ErrorNotice } from "./ErrorNotice";
import { OSL_PLAN } from "../api/types";
import { track } from "../lib/track";
import type { Crop, RegionPlanDto, RegionPayload, PlansManifest, StepsResponse } from "../api/types";

const WHOLE_MINI_PLAN = "Whole mini";   // backend plan name (pipeline.WHOLE_MINI) — display translated

/** Re-run analyze for the active angle to mint a fresh result token (used when a
 *  cached token has expired after a worker restart). Returns the new token. */
async function reanalyze(
  setPreview: (png: string, token: string, crop?: Crop, oslToken?: string | null) => void,
): Promise<string> {
  const { angles, activeAngle } = useProjectStore.getState();
  const a = angles[activeAngle];
  if (!a?.photoId) throw new Error("no photo");
  const regions: RegionPayload[] = a.book.drawn
    .filter((r) => !r.blank && r.rings.length > 0)
    .map((r) => ({ name: r.name, rings: r.rings, palette: r.palette, coverage: r.coverage, material: r.material }));
  const res = await analyze({ photo_id: a.photoId, whole: a.book.whole, regions, settings: a.settings });
  setPreview(res.preview_png, res.result_token, res.crop, res.osl_token);
  return res.result_token;
}

/** `active` = the Paint tab is showing. Tabs stay mounted, so while hidden the
 *  tab must not fetch: on project import that added a heavy steps render to the
 *  request burst. Effects resume (and use the cache) once it is shown. */
export function PaintTab({ active: visible = true }: { active?: boolean } = {}) {
  const { t } = useTranslation();
  const token = useProjectStore((s) => activeAngleOf(s)?.resultToken);
  const oslToken = useProjectStore((s) => activeAngleOf(s)?.oslToken);
  const photoId = useProjectStore((s) => activeAngleOf(s)?.photoId);
  const setPreview = useProjectStore((s) => s.setPreview);

  const [regionNames, setNames] = useState<string[] | null>(null);
  const [chosen, setActive] = useState<string | null>(null);
  // OSL goes over the finished mini, so it comes last; it is only there when a light is set.
  const names = regionNames && (oslToken ? [...regionNames, OSL_PLAN] : regionNames);
  const active = chosen !== null && names?.includes(chosen) ? chosen : names?.[0] ?? null;
  // Moving the light changes only the OSL steps: they are cached per light.
  const cacheKey = (n: string) => (n === OSL_PLAN ? `${OSL_PLAN}:${oslToken}` : n);
  const [cache, setCache] = useState<Record<string, RegionPlanDto>>({});
  const [namesLoading, setNamesLoading] = useState(false);
  const [stepLoading, setStepLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [retryNonce, setRetryNonce] = useState(0);
  const [following, setFollowing] = useState(false);
  const loadedNamesToken = useRef<string | undefined>(undefined);

  useEffect(() => { if (visible && token) track("painting steps opened"); }, [visible, token]);

  // Load the region manifest (names only) whenever the result token changes.
  useEffect(() => {
    if (!visible || !token) return;
    if (loadedNamesToken.current === token) return;
    let cancelled = false;

    async function load() {
      setNamesLoading(true); setError(null);
      try {
        let manifest: PlansManifest;
        try {
          manifest = await fetchPlanNames(token!);
        } catch (e) {
          if (!(e instanceof TokenExpiredError)) throw e;
          // Mint a fresh token, then let this effect run again to reload the manifest.
          // The same plan gets the same token back, so the nonce has to fire it.
          await reanalyze(setPreview);
          if (!cancelled) setRetryNonce((n) => n + 1);
          return;
        }
        if (cancelled) return;
        loadedNamesToken.current = token!;
        const ns = manifest.plans.map((p) => p.name);
        setNames(ns);
        setActive(ns[0] ?? null);
        setCache({});
      } catch (e) {
        // Drop the previous token's steps so they are never shown under a failed reload.
        if (!cancelled) { setNames(null); setActive(null); setCache({}); setError(String(e)); }
      } finally {
        if (!cancelled) setNamesLoading(false);
      }
    }
    load();
    return () => { cancelled = true; };
  }, [token, retryNonce, visible]); // eslint-disable-line react-hooks/exhaustive-deps

  // Fetch the active region's step images on demand; cache so re-selecting is instant.
  useEffect(() => {
    if (!visible || !token || !active) return;
    const key = cacheKey(active);
    if (cache[key]) return;
    let cancelled = false;

    async function load() {
      setStepLoading(true); setError(null);
      try {
        let resp: StepsResponse;
        try {
          resp = await fetchSteps(active === OSL_PLAN ? oslToken! : token!, active!);
        } catch (e) {
          if (!(e instanceof TokenExpiredError)) throw e;
          await reanalyze(setPreview);
          if (!cancelled) setRetryNonce((n) => n + 1);
          return;
        }
        if (cancelled) return;
        const plan = resp.plans[0];
        if (plan) setCache((c) => ({
          // Drop the pictures of earlier lights.
          ...Object.fromEntries(Object.entries(c).filter(([k]) => active !== OSL_PLAN || !k.startsWith(OSL_PLAN))),
          [key]: plan,
        }));
      } catch (e) {
        if (!cancelled) setError(String(e));
      } finally {
        if (!cancelled) setStepLoading(false);
      }
    }
    load();
    return () => { cancelled = true; };
  }, [token, oslToken, active, cache, setPreview, retryNonce, visible]); // eslint-disable-line react-hooks/exhaustive-deps

  function retry() {
    setError(null);
    if (!names) loadedNamesToken.current = undefined;   // manifest failed → refetch it
    setRetryNonce((n) => n + 1);                          // step failed → effect re-runs for `active`
  }
  const loading = (
    <Center mt="xl"><Group gap="xs"><Loader size="sm" /><Text size="sm" c="dimmed">{t("paint.loading")}</Text></Group></Center>
  );

  if (!token) return <Text c="dimmed">{t("paint.no_preview")}</Text>;
  if (namesLoading) return loading;
  if (error && !names) return <ErrorNotice message={t("errors.steps")} detail={error} onRetry={retry} />;
  if (!names || names.length === 0) return null;

  const partName = (n: string) =>
    n === WHOLE_MINI_PLAN ? t("region.whole_mini") : n === OSL_PLAN ? t("osl.part") : n;

  return (
    <Tabs value={active} onChange={setActive} keepMounted={false}>
      <Button mb="sm" onClick={() => setFollowing(true)}>{t("paint.follow")}</Button>
      {following && visible && photoId && active && (
        <PaintAlong
          photoId={photoId} parts={names} active={active} partName={partName}
          plan={cache[cacheKey(active)]} error={error}
          onSelectPart={(n) => { setError(null); setActive(n); }}
          onRetry={retry} onClose={() => setFollowing(false)}
        />
      )}
      <Tabs.List mb="md">
        {names.map((n) => <Tabs.Tab key={n} value={n}>{partName(n)}</Tabs.Tab>)}
      </Tabs.List>
      {names.map((n) => (
        <Tabs.Panel key={n} value={n}>
          {cache[cacheKey(n)]
            ? <StepList plan={cache[cacheKey(n)]} />
            : error && n === active
              ? <ErrorNotice message={t("errors.steps")} detail={error} onRetry={retry} />
              : stepLoading
                ? loading
                : null}
        </Tabs.Panel>
      ))}
    </Tabs>
  );
}
