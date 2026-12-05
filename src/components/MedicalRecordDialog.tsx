import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { PatientMedicalRecord } from "@/components/PatientMedicalRecord";

/** السجل الطبي in a window, from the patients list or an appointment (shows by the viewer's specialty). */
export function MedicalRecordDialog({
  patientId,
  patientName,
  fileNumber,
  open,
  onOpenChange,
}: {
  patientId: string | null | undefined;
  patientName?: string | null;
  /** رقم الإضبارة, shown in the title */
  fileNumber?: number | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-4xl max-h-[92vh] overflow-y-auto" dir="rtl">
        <DialogHeader>
          <DialogTitle className="flex flex-wrap items-center gap-x-3 gap-y-1 pe-6">
            <span>السجل الطبي{patientName ? ` — ${patientName}` : ""}</span>
            {fileNumber != null && (
              <span className="rounded-md bg-primary/10 px-2 py-0.5 text-sm font-normal text-primary">
                رقم الإضبارة: <span className="font-mono font-semibold">{fileNumber}</span>
              </span>
            )}
          </DialogTitle>
        </DialogHeader>
        {open && patientId && <PatientMedicalRecord patientId={patientId} showFileNumber={false} />}
      </DialogContent>
    </Dialog>
  );
}
