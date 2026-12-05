import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { PatientMedicalRecord } from "@/components/PatientMedicalRecord";

/** السجل الطبي in a window, from the patients list or an appointment (shows by the viewer's specialty). */
export function MedicalRecordDialog({
  patientId,
  patientName,
  open,
  onOpenChange,
}: {
  patientId: string | null | undefined;
  patientName?: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-4xl max-h-[92vh] overflow-y-auto" dir="rtl">
        <DialogHeader>
          <DialogTitle>السجل الطبي{patientName ? ` — ${patientName}` : ""}</DialogTitle>
        </DialogHeader>
        {open && patientId && <PatientMedicalRecord patientId={patientId} />}
      </DialogContent>
    </Dialog>
  );
}
