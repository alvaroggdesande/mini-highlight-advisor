import { useCallback, useState } from "react";
import type { ReactNode } from "react";
import { CutoutDialog } from "../components/CutoutDialog";
import { canCutOut } from "../lib/cutout";

/** `cutOut(photo)` opens the background-removal step and resolves with the photo to
 *  upload, or null if the user cancelled. Render `dialog` somewhere in the component. */
export function useCutout(): { cutOut: (photo: Blob) => Promise<Blob | null>; dialog: ReactNode } {
  const [job, setJob] = useState<{ photo: Blob; resolve: (b: Blob | null) => void } | null>(null);
  const cutOut = useCallback((photo: Blob) =>
    canCutOut() ? new Promise<Blob | null>((resolve) => setJob({ photo, resolve })) : Promise.resolve(photo), []);
  const finish = (result: Blob | null) => { job?.resolve(result); setJob(null); };
  return { cutOut, dialog: job && <CutoutDialog photo={job.photo} onDone={finish} onCancel={() => finish(null)} /> };
}
