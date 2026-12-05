import { useMemo } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, FolderOpen, Printer, User } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { PatientMedicalRecord } from "@/components/PatientMedicalRecord";
import { PatientFiles } from "@/components/PatientFiles";
import { Teeth3D } from "@/components/Teeth3D";
import { useUserRole } from "@/hooks/useUserRole";
import { patientsApi, specialtiesApi, type Specialty, type TreatmentRecord } from "@/api/clinic";
import { fmtDate } from "./patient-profile/utils";
import { fileCode, fileTitle } from "@/lib/medicalFile";

const age = (dob: string | null) => {
  if (!dob) return null;
  const years = Math.floor((Date.now() - new Date(dob).getTime()) / (365.25 * 24 * 3600 * 1000));
  return years >= 0 ? years : null;
};

/**
 * الإضبارة الطبية (2026-12-01): one file per specialty, all under the
 * patient's single file number. Gynecology = the medical record (with its
 * gynecology part); dental = treatments with dates + 3D teeth. The patient's
 * medical files (uploads) are reachable from every file.
 */
export default function MedicalFile() {
  const { patientId = "" } = useParams();
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const { isDentalOnlyDoctor, isNonDentalDoctor } = useUserRole();

  const { data: patient } = useQuery({ queryKey: ["patient", patientId], queryFn: () => patientsApi.get(patientId), enabled: !!patientId });
  const { data: specialties } = useQuery({ queryKey: ["specialties"], queryFn: () => specialtiesApi.list() });
  const { data: records } = useQuery({
    queryKey: ["all-treatment-records", patientId],
    queryFn: () => patientsApi.treatmentRecords(patientId),
    enabled: !!patientId,
  });
  const { data: plans } = useQuery({
    queryKey: ["treatment-plans", patientId, "pending"],
    queryFn: () => patientsApi.plans(patientId, true),
    enabled: !!patientId,
  });

  const active = useMemo(() => (specialties ?? []).filter((s) => s.is_active), [specialties]);
  const requested = params.get("specialty");
  const current =
    active.find((s) => s.id === requested) ??
    active.find((s) => (isDentalOnlyDoctor ? s.is_dental : isNonDentalDoctor ? !s.is_dental : false)) ??
    active[0];

  const recordsOf = (s: Specialty) =>
    (records ?? []).filter((r) => r.specialty_id === s.id || (!r.specialty_id && s.is_dental));

  if (!patient || !specialties) return <div className="p-6 text-muted-foreground">جاري تحميل الإضبارة...</div>;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="outline" size="sm" onClick={() => navigate(`/patient-profile/${patientId}`)}>
          <ArrowRight className="ml-1 h-4 w-4" />
          الملف الشخصي
        </Button>
        <h1 className="text-2xl font-bold flex items-center gap-2">
          <FolderOpen className="h-6 w-6 text-primary" />
          الإضبارة الطبية
        </h1>
        <Button variant="ghost" size="sm" className="mr-auto print:hidden" onClick={() => window.print()}>
          <Printer className="ml-1 h-4 w-4" />
          طباعة
        </Button>
      </div>

      <Card>
        <CardContent className="pt-6">
          <div className="flex flex-wrap items-start gap-6">
            <div className="flex flex-col items-center justify-center rounded-xl bg-primary/10 px-6 py-3 text-primary">
              <span className="text-xs">رقم الإضبارة</span>
              <span className="font-mono text-3xl font-bold">{patient.file_number ?? "—"}</span>
            </div>
            <div className="grid flex-1 grid-cols-2 gap-x-6 gap-y-1 text-sm md:grid-cols-3">
              <div className="col-span-2 md:col-span-3 flex items-center gap-2 text-lg font-semibold">
                <User className="h-5 w-5 text-muted-foreground" />
                {patient.full_name}
              </div>
              <div><span className="text-muted-foreground">اسم الأب: </span>{patient.father_name || "—"}</div>
              <div><span className="text-muted-foreground">اسم الأم: </span>{patient.mother_name || "—"}</div>
              <div>
                <span className="text-muted-foreground">تاريخ الميلاد: </span>
                {fmtDate(patient.date_of_birth)}
                {age(patient.date_of_birth) != null && <span className="text-muted-foreground"> ({age(patient.date_of_birth)} سنة)</span>}
              </div>
              <div><span className="text-muted-foreground">الهاتف: </span><span dir="ltr">{patient.phone_number || "—"}</span></div>
              {patient.job && <div><span className="text-muted-foreground">المهنة: </span>{patient.job}</div>}
              {patient.address && <div><span className="text-muted-foreground">العنوان: </span>{patient.address}</div>}
              {patient.husband_info && (
                <div className="col-span-2 md:col-span-3 whitespace-pre-wrap"><span className="text-muted-foreground">معلومات الزوج: </span>{patient.husband_info}</div>
              )}
              {patient.medical_notes && (
                <div className="col-span-2 md:col-span-3"><span className="text-muted-foreground">ملاحظات طبية: </span>{patient.medical_notes}</div>
              )}
            </div>
          </div>
        </CardContent>
      </Card>

      {current && (
        <Tabs value={current.id} onValueChange={(id) => setParams({ specialty: id }, { replace: true })} dir="rtl">
          <TabsList className="h-auto flex-wrap print:hidden">
            {active.map((s) => (
              <TabsTrigger key={s.id} value={s.id} className="gap-2">
                <span className="h-2.5 w-2.5 rounded-full" style={{ background: s.color ?? (s.is_dental ? "#0ea5e9" : "#ec4899") }} />
                {fileTitle(s)}
                <span className="font-mono text-xs text-muted-foreground">{fileCode(patient.file_number, s)}</span>
              </TabsTrigger>
            ))}
          </TabsList>

          {active.map((s) => (
            <TabsContent key={s.id} value={s.id} className="space-y-6 mt-4">
              <div className="flex items-center gap-3 rounded-lg border-r-4 bg-muted/40 px-4 py-2" style={{ borderColor: s.color ?? undefined }}>
                <span className="font-semibold">{fileTitle(s)}</span>
                <span className="text-sm text-muted-foreground">رقم</span>
                <span className="font-mono font-bold">{fileCode(patient.file_number, s)}</span>
                <span className="text-sm text-muted-foreground mr-auto">{s.name_ar}</span>
              </div>

              {s.is_dental ? (
                <>
                  <Card>
                    <CardHeader>
                      <CardTitle>حالة الأسنان</CardTitle>
                    </CardHeader>
                    <CardContent>
                      {/* mounted only for the visible tab: one WebGL context at a time */}
                      {current.id === s.id && <Teeth3D records={recordsOf(s)} plans={plans} />}
                    </CardContent>
                  </Card>
                  <TreatmentsHistory records={recordsOf(s)} showTooth />
                  <PatientMedicalRecord patientId={patientId} view="dental" />
                </>
              ) : (
                <>
                  <PatientMedicalRecord patientId={patientId} view="gynecology" />
                  {recordsOf(s).length > 0 && <TreatmentsHistory records={recordsOf(s)} />}
                </>
              )}

              <PatientFiles patientId={patientId} />
            </TabsContent>
          ))}
        </Tabs>
      )}
    </div>
  );
}

/** Treatments of one specialty with their dates (oldest visit last). */
function TreatmentsHistory({ records, showTooth = false }: { records: TreatmentRecord[]; showTooth?: boolean }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>العلاجات والتواريخ</CardTitle>
      </CardHeader>
      <CardContent>
        {records.length === 0 ? (
          <p className="text-center text-muted-foreground py-6">لا توجد علاجات مسجلة في هذه الإضبارة</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="text-right">التاريخ</TableHead>
                <TableHead className="text-right">العلاج</TableHead>
                <TableHead className="text-right">الإجراء</TableHead>
                {showTooth && <TableHead className="text-right">السن</TableHead>}
                <TableHead className="text-right">الخطوات المنفذة</TableHead>
                <TableHead className="text-right">الطبيب</TableHead>
                <TableHead className="text-right">الحالة</TableHead>
                <TableHead className="text-right">ملاحظات</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {records.map((r) => (
                <TableRow key={r.id}>
                  <TableCell className="whitespace-nowrap">{fmtDate(r.performed_at ?? r.appointment?.scheduled_at)}</TableCell>
                  <TableCell>{r.treatment?.name ?? "—"}</TableCell>
                  <TableCell>{r.sub_treatment?.name ?? "—"}</TableCell>
                  {showTooth && <TableCell className="font-mono">{r.tooth_number ?? "—"}</TableCell>}
                  <TableCell className="text-xs">{r.executed_steps?.length ? r.executed_steps.join("، ") : "—"}</TableCell>
                  <TableCell>{r.appointment?.doctor?.full_name ?? "—"}</TableCell>
                  <TableCell>
                    <span className={`rounded px-2 py-0.5 text-xs ${r.is_completed ? "bg-green-100 text-green-800" : "bg-amber-100 text-amber-800"}`}>
                      {r.is_completed ? "مكتمل" : "غير مكتمل"}
                    </span>
                  </TableCell>
                  <TableCell className="max-w-xs whitespace-pre-wrap text-xs text-muted-foreground">{r.treatment_notes || "—"}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  );
}
