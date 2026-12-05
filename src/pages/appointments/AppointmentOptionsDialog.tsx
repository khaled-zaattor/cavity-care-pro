import { useState, type Dispatch, type SetStateAction } from "react";
import { MedicalRecordDialog } from "@/components/MedicalRecordDialog";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { FileText, MessageCircle, CheckSquare, Pencil, Trash2, ClipboardCheck, CreditCard, CheckCircle2, XCircle, FolderOpen, UserRound, ScanLine, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { fileTitle } from "@/lib/medicalFile";
import { useUserRole } from "@/hooks/useUserRole";
import { useQueryClient } from "@tanstack/react-query";
import { appointmentsApi, apiErrorMessage, type Appointment, type AppointmentStatus, type Doctor } from "@/api/clinic";
import { useToast } from "@/hooks/use-toast";
import { format } from "date-fns";
import { isDentalAppointment } from "./utils";

interface AppointmentOptionsDialogProps {
  showOptionsMenu: boolean;
  setShowOptionsMenu: Dispatch<SetStateAction<boolean>>;
  selectedAppointment: Appointment | null;
  setIsRecordDialogOpen: Dispatch<SetStateAction<boolean>>;
  setIsExecutePlanDialogOpen: Dispatch<SetStateAction<boolean>>;
  setIsResumeDialogOpen: Dispatch<SetStateAction<boolean>>;
  setIsAddPaymentDialogOpen: Dispatch<SetStateAction<boolean>>;
  doctors: Doctor[] | undefined;
  sendWhatsAppMessage: (appointment: Appointment) => void;
  openEditAppointment: (appointment: Appointment) => void;
  deleteAppointmentMutation: { mutate: (appointmentId: string) => void };
}

/** "خيارات الموعد" dialog opened by clicking a table row. */
export function AppointmentOptionsDialog({
  showOptionsMenu,
  setShowOptionsMenu,
  selectedAppointment,
  setIsRecordDialogOpen,
  setIsExecutePlanDialogOpen,
  setIsResumeDialogOpen,
  setIsAddPaymentDialogOpen,
  doctors,
  sendWhatsAppMessage,
  openEditAppointment,
  deleteAppointmentMutation,
}: AppointmentOptionsDialogProps) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const { canManagePayments } = useUserRole();
  const isDental = isDentalAppointment(selectedAppointment, doctors);

  // الإضبارة of the appointment's specialty (or the doctor's primary one)
  const doctor = doctors?.find((d) => d.id === selectedAppointment?.doctor_id);
  const fileSpecialty =
    selectedAppointment?.specialty ??
    doctor?.specialties.find((s) => s.id === doctor.primary_specialty_id) ??
    doctor?.specialties[0] ??
    null;

  const [recordOpen, setRecordOpen] = useState(false);

  /** do the action, then close this menu */
  const run = (action: () => void) => {
    action();
    setShowOptionsMenu(false);
  };

  const updateAppointmentStatus = async (appointmentId: string, status: AppointmentStatus) => {
    try {
      await appointmentsApi.update(appointmentId, { status });
      queryClient.invalidateQueries({ queryKey: ["appointments"] });
      toast({ title: "Success", description: "Appointment updated successfully" });
    } catch (e) {
      toast({ title: "Error", description: apiErrorMessage(e), variant: "destructive" });
    }
  };

  return (
    <>
    <Dialog open={showOptionsMenu} onOpenChange={setShowOptionsMenu}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>خيارات الموعد</DialogTitle>
        </DialogHeader>
        {selectedAppointment && (
          <div className="space-y-4">
            {/* معلومات الموعد في عامودين */}
            <div className="grid grid-cols-2 gap-3 text-sm p-3 bg-muted/50 rounded-lg">
              <div>
                <span className="font-medium">المريض:</span> {selectedAppointment.patient?.full_name}
                {selectedAppointment.patient?.file_number != null && (
                  <span className="ms-2 text-muted-foreground">(رقم الإضبارة: <span className="font-mono">{selectedAppointment.patient.file_number}</span>)</span>
                )}
              </div>
              <div><span className="font-medium">الطبيب:</span> {selectedAppointment.doctor?.full_name}</div>
              <div><span className="font-medium">التاريخ:</span> {format(new Date(selectedAppointment.scheduled_at), 'dd/MM/yyyy')}</div>
              <div><span className="font-medium">الوقت:</span> {new Date(selectedAppointment.scheduled_at).toLocaleTimeString('ar', { hour: '2-digit', minute: '2-digit' })}</div>
              <div className="col-span-2">
                <span className="font-medium">الحالة:</span>{" "}
                <span className={`px-2 py-1 rounded text-xs ${selectedAppointment.status === 'Completed' ? 'bg-green-100 text-green-800' :
                  selectedAppointment.status === 'Scheduled' ? 'bg-blue-100 text-blue-800' :
                    'bg-red-100 text-red-800'
                  }`}>
                  {selectedAppointment.status === 'Completed' ? 'مكتمل' :
                    selectedAppointment.status === 'Scheduled' ? 'مجدول' : 'ملغي'}
                </span>
              </div>
              {selectedAppointment.notes && (
                <div className="col-span-2"><span className="font-medium">ملاحظات:</span> {selectedAppointment.notes}</div>
              )}
            </div>

            {/* الخيارات في عامودين، كل خيار بلونه */}
            <div className="grid grid-cols-2 gap-2">
              {selectedAppointment.status === 'Scheduled' && (
                <>
                  <OptionButton tone="blue" icon={FileText} onClick={() => run(() => setIsRecordDialogOpen(true))}>
                    تسجيل علاج
                  </OptionButton>
                  {isDental && (
                    <>
                      <OptionButton tone="indigo" icon={ClipboardCheck} onClick={() => run(() => setIsExecutePlanDialogOpen(true))}>
                        تنفيذ خطة علاج
                      </OptionButton>
                      <OptionButton tone="violet" icon={CheckSquare} onClick={() => run(() => setIsResumeDialogOpen(true))}>
                        استكمال علاج
                      </OptionButton>
                    </>
                  )}
                  <OptionButton tone="green" icon={CheckCircle2} onClick={() => run(() => updateAppointmentStatus(selectedAppointment.id, 'Completed'))}>
                    تمييز كمكتمل
                  </OptionButton>
                  <OptionButton tone="orange" icon={XCircle} onClick={() => run(() => updateAppointmentStatus(selectedAppointment.id, 'Cancelled'))}>
                    إلغاء الموعد
                  </OptionButton>
                </>
              )}
              {fileSpecialty && (
                <OptionButton
                  tone="cyan"
                  icon={FolderOpen}
                  onClick={() => run(() => window.open(`/medical-file/${selectedAppointment.patient_id}?specialty=${fileSpecialty.id}`, '_blank'))}
                >
                  {fileTitle(fileSpecialty)}
                </OptionButton>
              )}
              <OptionButton tone="teal" icon={ScanLine} onClick={() => run(() => setRecordOpen(true))}>
                السجل الطبي
              </OptionButton>
              {canManagePayments && (
                <OptionButton tone="amber" icon={CreditCard} onClick={() => run(() => setIsAddPaymentDialogOpen(true))}>
                  إضافة دفعة
                </OptionButton>
              )}
              <OptionButton tone="emerald" icon={MessageCircle} onClick={() => run(() => sendWhatsAppMessage(selectedAppointment))}>
                إرسال واتساب
              </OptionButton>
              <OptionButton tone="slate" icon={UserRound} onClick={() => run(() => window.open(`/patient-profile/${selectedAppointment.patient_id}`, '_blank'))}>
                عرض ملف المريض
              </OptionButton>
              <OptionButton tone="sky" icon={Pencil} onClick={() => run(() => openEditAppointment(selectedAppointment))}>
                تعديل الموعد
              </OptionButton>
              <OptionButton
                tone="red"
                icon={Trash2}
                onClick={() => {
                  if (confirm("هل أنت متأكد من حذف هذا الموعد؟")) {
                    deleteAppointmentMutation.mutate(selectedAppointment.id);
                    setShowOptionsMenu(false);
                  }
                }}
              >
                حذف الموعد
              </OptionButton>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
    <MedicalRecordDialog
      patientId={selectedAppointment?.patient_id}
      patientName={selectedAppointment?.patient?.full_name}
      fileNumber={selectedAppointment?.patient?.file_number}
      open={recordOpen}
      onOpenChange={setRecordOpen}
    />
    </>
  );
}

const TONES = {
  blue: "border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100 hover:text-blue-800 dark:border-blue-900 dark:bg-blue-950/40 dark:text-blue-300 dark:hover:bg-blue-900/50",
  indigo: "border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 hover:text-indigo-800 dark:border-indigo-900 dark:bg-indigo-950/40 dark:text-indigo-300 dark:hover:bg-indigo-900/50",
  violet: "border-violet-200 bg-violet-50 text-violet-700 hover:bg-violet-100 hover:text-violet-800 dark:border-violet-900 dark:bg-violet-950/40 dark:text-violet-300 dark:hover:bg-violet-900/50",
  green: "border-green-200 bg-green-50 text-green-700 hover:bg-green-100 hover:text-green-800 dark:border-green-900 dark:bg-green-950/40 dark:text-green-300 dark:hover:bg-green-900/50",
  orange: "border-orange-200 bg-orange-50 text-orange-700 hover:bg-orange-100 hover:text-orange-800 dark:border-orange-900 dark:bg-orange-950/40 dark:text-orange-300 dark:hover:bg-orange-900/50",
  cyan: "border-cyan-200 bg-cyan-50 text-cyan-700 hover:bg-cyan-100 hover:text-cyan-800 dark:border-cyan-900 dark:bg-cyan-950/40 dark:text-cyan-300 dark:hover:bg-cyan-900/50",
  pink: "border-pink-200 bg-pink-50 text-pink-700 hover:bg-pink-100 hover:text-pink-800 dark:border-pink-900 dark:bg-pink-950/40 dark:text-pink-300 dark:hover:bg-pink-900/50",
  amber: "border-amber-200 bg-amber-50 text-amber-700 hover:bg-amber-100 hover:text-amber-800 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-300 dark:hover:bg-amber-900/50",
  emerald: "border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 hover:text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300 dark:hover:bg-emerald-900/50",
  slate: "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 hover:text-slate-800 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-300 dark:hover:bg-slate-800",
  sky: "border-sky-200 bg-sky-50 text-sky-700 hover:bg-sky-100 hover:text-sky-800 dark:border-sky-900 dark:bg-sky-950/40 dark:text-sky-300 dark:hover:bg-sky-900/50",
  teal: "border-teal-200 bg-teal-50 text-teal-700 hover:bg-teal-100 hover:text-teal-800 dark:border-teal-900 dark:bg-teal-950/40 dark:text-teal-300 dark:hover:bg-teal-900/50",
  red: "border-red-200 bg-red-50 text-red-700 hover:bg-red-100 hover:text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300 dark:hover:bg-red-900/50",
} as const;

function OptionButton({ tone, icon: Icon, onClick, children }: { tone: keyof typeof TONES; icon: LucideIcon; onClick: () => void; children: ReactNode }) {
  return (
    <Button variant="outline" className={cn("justify-start font-medium", TONES[tone])} onClick={onClick}>
      <Icon className="h-4 w-4 ml-1" />
      {children}
    </Button>
  );
}
