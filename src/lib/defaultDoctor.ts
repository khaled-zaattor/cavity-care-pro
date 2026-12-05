import type { Doctor } from "@/api/clinic";

/**
 * Doctor a doctor field starts on: the signed-in user's own doctor when it is
 * in the list, otherwise the first doctor offered (2026-12-05 request).
 */
export const defaultDoctorId = (doctors: Pick<Doctor, "id">[] | undefined, myDoctorId: string | null | undefined): string => {
  if (!doctors?.length) return "";
  return (myDoctorId && doctors.some((d) => d.id === myDoctorId) ? myDoctorId : doctors[0].id) ?? "";
};
