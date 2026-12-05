import type { Specialty } from "@/api/clinic";

/** "1234-D": the patient's one file number + the specialty's letter. */
export const fileCode = (fileNumber: number | null | undefined, specialty?: Pick<Specialty, "is_dental" | "name_en" | "name_ar"> | null) => {
  if (fileNumber == null) return "—";
  if (!specialty) return String(fileNumber);
  const letter = specialty.is_dental ? "D" : /نسائ/.test(specialty.name_ar) ? "G" : (specialty.name_en?.trim()[0] ?? "M").toUpperCase();
  return `${fileNumber}-${letter}`;
};

/** إضبارة name for a specialty: «الإضبارة السنية» / «الإضبارة النسائية» / «إضبارة <اسم>». */
export const fileTitle = (s: Pick<Specialty, "is_dental" | "name_ar">) =>
  s.is_dental ? "الإضبارة السنية" : /نسائ/.test(s.name_ar) ? "الإضبارة النسائية" : `إضبارة ${s.name_ar}`;
