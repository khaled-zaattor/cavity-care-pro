import type { PatientFileCategory } from "@/api/clinic";

const EVENT = "patient-files:add";

export interface AddPatientFilesDetail {
  patientId: string;
  files: File[];
  category: PatientFileCategory;
  /** set by the «الملفات والصور» section that took the files */
  handled: boolean;
}

/**
 * Hand files to the «الملفات والصور» upload form of this patient, if one is on
 * the page (it selects the category and scrolls to its form). Returns false
 * when none took them, so the caller can upload another way.
 */
export function addToPatientFilesSection(patientId: string, files: File[], category: PatientFileCategory): boolean {
  const detail: AddPatientFilesDetail = { patientId, files, category, handled: false };
  window.dispatchEvent(new CustomEvent<AddPatientFilesDetail>(EVENT, { detail }));
  return detail.handled;
}

export function onAddPatientFiles(listener: (detail: AddPatientFilesDetail) => void): () => void {
  const h = (e: Event) => listener((e as CustomEvent<AddPatientFilesDetail>).detail);
  window.addEventListener(EVENT, h);
  return () => window.removeEventListener(EVENT, h);
}
