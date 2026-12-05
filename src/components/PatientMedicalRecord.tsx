import { useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { PATIENT_FILE_ACCEPT, ZoomableImage } from "@/components/PatientFiles";
import { FileText, ImagePlus, Pill, ScanLine, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "@/hooks/use-toast";
import { addToPatientFilesSection } from "@/lib/patientFilesBus";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { apiErrorMessage, medicalApi, patientFilesApi, patientsApi, type PatientFile } from "@/api/clinic";
import { fmtDate } from "@/pages/patient-profile/utils";
import { useUserRole } from "@/hooks/useUserRole";
import { GynecologyProfileSection } from "@/components/GynecologyProfileSection";

/** Which specialty's sections the record shows. */
export type MedicalRecordView = "gynecology" | "dental" | "all";

const ECHOS = [
  { key: "echo_abdominal", label: "آخر إيكو بطن" },
  { key: "echo_gyn", label: "آخر إيكو نسائي" },
] as const;

type EchoKey = (typeof ECHOS)[number]["key"];

/**
 * Upload window for an echo when the page has no «الملفات والصور» section
 * (e.g. the medical record opened from an appointment).
 */
function EchoUploadDialog({
  patientId,
  file,
  category,
  onCategory,
  onClose,
}: {
  patientId: string;
  file: File | null;
  category: EchoKey;
  onCategory: (c: EchoKey) => void;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const today = format(new Date(), "yyyy-MM-dd");
  const [takenAt, setTakenAt] = useState(today);
  const [title, setTitle] = useState("");
  const [busy, setBusy] = useState(false);

  const upload = async () => {
    if (!file) return;
    setBusy(true);
    try {
      await patientFilesApi.upload(patientId, file, {
        category,
        title: title.trim() || file.name.replace(/\.[^.]+$/, ""),
        taken_at: takenAt || undefined,
      });
      queryClient.invalidateQueries({ queryKey: ["patient-files", patientId] });
      queryClient.invalidateQueries({ queryKey: ["patient-timeline", patientId] });
      queryClient.invalidateQueries({ queryKey: ["medical-summary", patientId] });
      toast({ title: "تم رفع الملف" });
      onClose();
    } catch (e) {
      toast({ title: "خطأ", description: apiErrorMessage(e), variant: "destructive" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={!!file} onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent dir="rtl" className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>رفع صورة إيكو</DialogTitle>
        </DialogHeader>
        {file && (
          <div className="space-y-3">
            <p className="truncate text-sm text-muted-foreground" dir="auto">{file.name}</p>
            <div className="space-y-1">
              <Label>نوع الملف</Label>
              <Select value={category} onValueChange={(v) => onCategory(v as EchoKey)} dir="rtl">
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {ECHOS.map((e) => (
                    <SelectItem key={e.key} value={e.key}>{e.label.replace("آخر ", "")}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>تاريخ الفحص</Label>
              <Input type="date" value={takenAt} max={today} onChange={(e) => setTakenAt(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label>العنوان (اختياري)</Label>
              <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder={file.name} maxLength={255} />
            </div>
          </div>
        )}
        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={onClose} disabled={busy}>إلغاء</Button>
          <Button onClick={upload} disabled={busy}>
            <Upload className="h-4 w-4 ms-1" />
            {busy ? "جاري الرفع..." : "رفع"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function EchoTile({ label, file, onPick }: { label: string; file: PatientFile | null | undefined; onPick: () => void }) {
  const [open, setOpen] = useState(false);
  if (!file) {
    // Empty: a click opens the file picker; the chosen file goes to the upload form with this echo type.
    return (
      <button
        type="button"
        onClick={onPick}
        className="block w-full rounded-lg border border-dashed p-3 text-center transition-colors hover:border-primary hover:bg-primary/5"
        title="رفع صورة"
      >
        <div className="text-sm font-medium">{label}</div>
        <ImagePlus className="mx-auto mt-5 h-8 w-8 text-muted-foreground/60" />
        <div className="mt-2 mb-5 text-xs text-muted-foreground">لا توجد صورة — اضغط لرفع «{label.replace("آخر ", "")}»</div>
      </button>
    );
  }
  const src = file.has_thumbnail ? patientFilesApi.thumbnailUrl(file.id) : patientFilesApi.contentUrl(file.id);
  const date = fmtDate(file.taken_at ?? file.created_at);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="block w-full rounded-lg border p-3 text-right hover:bg-accent/40 transition-colors"
        title="عرض الصورة"
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-sm font-medium">{label}</span>
          <span className="text-xs text-muted-foreground">{date}</span>
        </div>
        <div className="mt-2 flex h-40 items-center justify-center overflow-hidden rounded-md bg-muted">
          {file.is_image ? (
            <img src={src} alt={file.title} className="h-full w-full object-contain" loading="lazy" />
          ) : (
            <FileText className="h-10 w-10 text-muted-foreground" />
          )}
        </div>
        <div className="mt-1 truncate text-xs text-muted-foreground">{file.title}</div>
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent dir="rtl" className="max-h-[95vh] max-w-6xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex flex-wrap items-center gap-2 pe-6">
              <span>{label}</span>
              <span className="text-sm font-normal text-muted-foreground">{date} — {file.title}</span>
            </DialogTitle>
          </DialogHeader>
          {file.is_image ? (
            <ZoomableImage src={patientFilesApi.contentUrl(file.id)} alt={file.title} heightClass="h-[70vh]" allowRotate />
          ) : (
            <iframe src={patientFilesApi.contentUrl(file.id)} title={file.title} className="h-[75vh] w-full rounded-md border" />
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

/**
 * السجل الطبي, by specialty: a gynecologist sees the gynecology information and
 * the latest echoes; a dentist sees only the allergy and medical histories. Everyone sees the medicines the patient
 * took. Without `view` it follows the signed-in doctor's specialties (admins,
 * reception and doctors of both kinds see everything).
 */
export function PatientMedicalRecord({ patientId, view, showFileNumber = true }: { patientId: string; view?: MedicalRecordView; showFileNumber?: boolean }) {
  const { isDentalOnlyDoctor, isNonDentalDoctor } = useUserRole();
  const shown: MedicalRecordView = view ?? (isDentalOnlyDoctor ? "dental" : isNonDentalDoctor ? "gynecology" : "all");
  const showGynecology = shown !== "dental";
  const { data, isLoading } = useQuery({
    queryKey: ["medical-summary", patientId],
    queryFn: () => medicalApi.summary(patientId),
  });
  const medications = data?.medications ?? [];
  // رقم الإضبارة in the header (same cache as the patient pages)
  const { data: patient } = useQuery({
    queryKey: ["patient", patientId],
    queryFn: () => patientsApi.get(patientId),
    enabled: showFileNumber,
  });

  // Empty echo tile → file picker → «الملفات والصور» upload form (or a small upload window)
  const pickerRef = useRef<HTMLInputElement>(null);
  const [pickCategory, setPickCategory] = useState<EchoKey>("echo_gyn");
  const [fallbackFile, setFallbackFile] = useState<File | null>(null);
  const pickFor = (category: EchoKey) => {
    setPickCategory(category);
    pickerRef.current?.click();
  };

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-lg">
          <ScanLine className="h-5 w-5 text-primary" />
          السجل الطبي
          {showFileNumber && patient?.file_number != null && (
            <span className="ms-auto rounded-md bg-primary/10 px-2 py-0.5 text-sm font-normal text-primary">
              رقم الإضبارة: <span className="font-mono font-semibold">{patient.file_number}</span>
            </span>
          )}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <GynecologyProfileSection patientId={patientId} general={!showGynecology} />

        {showGynecology && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {ECHOS.map((e) => (
              <EchoTile key={e.key} label={e.label} file={data?.latest_echo?.[e.key]} onPick={() => pickFor(e.key)} />
            ))}
            <input
              ref={pickerRef}
              type="file"
              accept={PATIENT_FILE_ACCEPT}
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (!file) return;
                if (!addToPatientFilesSection(patientId, [file], pickCategory)) setFallbackFile(file);
              }}
            />
            <EchoUploadDialog
              key={fallbackFile ? `${fallbackFile.name}-${fallbackFile.lastModified}` : "none"}
              patientId={patientId}
              file={fallbackFile}
              category={pickCategory}
              onCategory={setPickCategory}
              onClose={() => setFallbackFile(null)}
            />
          </div>
        )}

        <div>
          <div className="mb-2 flex items-center gap-2 text-sm font-semibold">
            <Pill className="h-4 w-4" />
            الأدوية التي أخذها المريض
          </div>
          {isLoading ? (
            <p className="text-sm text-muted-foreground">جاري التحميل...</p>
          ) : medications.length === 0 ? (
            <p className="text-sm text-muted-foreground">لا توجد أدوية في وصفات هذا المريض.</p>
          ) : (
            <div className="max-h-80 overflow-auto rounded-md border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="text-right">التاريخ</TableHead>
                    <TableHead className="text-right">الدواء</TableHead>
                    <TableHead className="text-right">الجرعة</TableHead>
                    <TableHead className="text-right">المدة</TableHead>
                    <TableHead className="text-right">الطبيب</TableHead>
                    <TableHead className="text-right">الوصفة</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {medications.map((m) => (
                    <TableRow key={m.id}>
                      <TableCell className="whitespace-nowrap">{fmtDate(m.issued_at)}</TableCell>
                      <TableCell className="font-medium" dir="auto">
                        {m.medicine_name}
                        {m.instructions && <div className="text-xs text-muted-foreground">{m.instructions}</div>}
                      </TableCell>
                      <TableCell>{[m.dose, m.frequency].filter(Boolean).join(" — ") || "-"}</TableCell>
                      <TableCell>{m.duration || "-"}</TableCell>
                      <TableCell>{m.doctor_name || "-"}</TableCell>
                      <TableCell>
                        <a className="text-primary hover:underline" href={`/print/prescription/${m.prescription_id}`} target="_blank" rel="noreferrer">
                          #{m.prescription_number}
                        </a>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
