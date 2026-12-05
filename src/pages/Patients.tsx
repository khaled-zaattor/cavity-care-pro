import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Search, Plus, Calendar, FileText, Edit, Trash2, FileDown, Upload, ChevronLeft, ChevronRight, ScanLine } from "lucide-react";
import { MedicalRecordDialog } from "@/components/MedicalRecordDialog";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { patientsApi, apiErrorMessage, type PatientInput } from "@/api/clinic";
import { DuplicatePatientsCleanup } from "@/components/DuplicatePatientsCleanup";
import { useUserRole } from "@/hooks/useUserRole";
import { useToast } from "@/hooks/use-toast";
import { useNavigate } from "react-router-dom";
import * as XLSX from 'xlsx';
import { saveAs } from 'file-saver';
import { format, isValid, parseISO } from "date-fns";

const formatDateSafe = (dateString: string | null | undefined): string => {
  if (!dateString) return "-";
  try {
    const date = parseISO(dateString);
    if (!isValid(date)) return "-";
    return format(date, 'dd/MM/yyyy');
  } catch {
    return "-";
  }
};
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";

/** form state -> API body (empty strings become null) */
const toPatientInput = (p: {
  full_name: string;
  father_name?: string | null;
  mother_name?: string | null;
  husband_info?: string | null;
  date_of_birth?: string | null;
  phone_number?: string | null;
  contact?: string | null;
  medical_notes?: string | null;
  address?: string | null;
  job?: string | null;
}): PatientInput => ({
  full_name: p.full_name.trim(),
  father_name: p.father_name?.trim() || null,
  mother_name: p.mother_name?.trim() || null,
  husband_info: p.husband_info?.trim() || null,
  date_of_birth: p.date_of_birth || null,
  phone_number: p.phone_number || null,
  contact: p.contact || null,
  medical_notes: p.medical_notes || null,
  address: p.address || null,
  job: p.job || null,
});

interface Patient {
  id: string;
  file_number?: number | null;
  full_name: string;
  father_name?: string | null;
  mother_name?: string | null;
  husband_info?: string | null;
  date_of_birth: string;
  phone_number: string;
  contact: string | null;
  medical_notes: string | null;
  address: string | null;
  job: string | null;
  appointments_count?: number;
}

export default function Patients() {
  const [searchTerm, setSearchTerm] = useState("");
  const [isAddDialogOpen, setIsAddDialogOpen] = useState(false);
  const [isEditDialogOpen, setIsEditDialogOpen] = useState(false);
  const [editingPatient, setEditingPatient] = useState<Patient | null>(null);
  const [recordPatient, setRecordPatient] = useState<{ id: string; name: string; fileNumber?: number | null } | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [filterMode, setFilterMode] = useState<"all" | "duplicates" | "no_appointments">("all");
  const { isSuperAdmin } = useUserRole();
  const itemsPerPage = 20;
  const [newPatient, setNewPatient] = useState({
    full_name: "",
    father_name: "",
    mother_name: "",
    husband_info: "",
    date_of_birth: "",
    phone_number: "",
    contact: "",
    medical_notes: "",
    address: "",
    job: "",
  });
  const [importingFile, setImportingFile] = useState(false);
  
  const exportToExcel = async () => {
    try {
      const allPatients = await patientsApi.all({ search: searchTerm || undefined });

      if (!allPatients || allPatients.length === 0) {
        toast({ title: "لا توجد بيانات", description: "لا يوجد مرضى للتصدير" });
        return;
      }
      
      // تحويل البيانات إلى تنسيق مناسب للإكسل
      const dataForExcel = allPatients.map((patient) => ({
        'رقم الإضبارة': patient.file_number ?? '-',
        'الاسم': patient.full_name,
        'اسم الأب': patient.father_name || '-',
        'اسم الأم': patient.mother_name || '-',
        'معلومات الزوج': patient.husband_info || '-',
        'تاريخ الميلاد': formatDateSafe(patient.date_of_birth),
        'الهاتف': patient.phone_number,
        'العنوان': patient.address || '-',
        'المهنة': patient.job || '-',
        'جهة الاتصال': patient.contact || '-',
        'الملاحظات الطبية': patient.medical_notes || '-',
      }));
      
      // إنشاء ورقة عمل
      const worksheet = XLSX.utils.json_to_sheet(dataForExcel, { header: ['رقم الإضبارة', 'الاسم', 'اسم الأب', 'اسم الأم', 'تاريخ الميلاد', 'الهاتف', 'العنوان', 'المهنة', 'جهة الاتصال', 'الملاحظات الطبية'] });
      
      // تعديل اتجاه النص للغة العربية
      const range = XLSX.utils.decode_range(worksheet['!ref'] || 'A1');
      for (let R = range.s.r; R <= range.e.r; ++R) {
        for (let C = range.s.c; C <= range.e.c; ++C) {
          const cell = worksheet[XLSX.utils.encode_cell({ r: R, c: C })];
          if (!cell) continue;
          cell.s = { alignment: { horizontal: 'right', vertical: 'center' } };
        }
      }
      
      // إنشاء مصنف عمل
      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook, worksheet, 'المرضى');
      
      // تحويل المصنف إلى ملف
      const excelBuffer = XLSX.write(workbook, { bookType: 'xlsx', type: 'array' });
      const fileData = new Blob([excelBuffer], { type: 'application/octet-stream' });
      
      // حفظ الملف
      saveAs(fileData, `قائمة_المرضى_${format(new Date(), 'dd-MM-yyyy')}.xlsx`);
      
      toast({
        title: "تم التصدير بنجاح",
        description: `تم تصدير ${allPatients.length} مريضًا إلى ملف إكسل`,
      });
    } catch (error) {
      console.error('Error exporting patients:', error);
      toast({
        title: "خطأ في التصدير",
        description: "حدث خطأ أثناء تصدير قائمة المرضى",
        variant: "destructive",
      });
    }
  };

  const importFromExcel = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    setImportingFile(true);
    const reader = new FileReader();
    
    reader.onload = async (e) => {
      try {
        const data = new Uint8Array(e.target?.result as ArrayBuffer);
        const workbook = XLSX.read(data, { type: 'array' });
        const sheetName = workbook.SheetNames[0];
        const worksheet = workbook.Sheets[sheetName];
        const jsonData = XLSX.utils.sheet_to_json(worksheet, { header: 1 });
        
        // تخطي الصف الأول (العناوين)
        const rows = jsonData.slice(1) as (string | number | null | undefined)[][];
        const validPatients = [];
        
        for (const row of rows) {
          if (!row[0] || !row[1] || !row[2]) continue; // تأكد من وجود الاسم وتاريخ الميلاد والهاتف
          
          // تحويل التاريخ من صيغة dd/mm/yyyy إلى yyyy-mm-dd
          let dateOfBirth = '';
          if (row[1]) {
            const dateValue = row[1].toString().trim();
            // التحقق إذا كان التاريخ بصيغة dd/mm/yyyy أو dd-mm-yyyy
            const dateMatch = dateValue.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
            if (dateMatch) {
              const day = dateMatch[1].padStart(2, '0');
              const month = dateMatch[2].padStart(2, '0');
              const year = dateMatch[3];
              dateOfBirth = `${year}-${month}-${day}`;
            } else {
              // محاولة تحويل من Excel serial number أو صيغ أخرى
              try {
                const date = new Date(dateValue);
                if (!isNaN(date.getTime())) {
                  dateOfBirth = date.toISOString().split('T')[0];
                }
              } catch {
                dateOfBirth = '';
              }
            }
          }
          
          const patientData = {
            full_name: row[0]?.toString().trim() || '',
            date_of_birth: dateOfBirth,
            phone_number: row[2]?.toString().trim() || '',
            address: row[3]?.toString() === '-' ? '' : row[3]?.toString() || '',
            job: row[4]?.toString() === '-' ? '' : row[4]?.toString() || '',
            contact: row[5]?.toString() === '-' ? '' : row[5]?.toString() || '',
            medical_notes: row[6]?.toString() === '-' ? '' : row[6]?.toString() || '',
          };
          
          if (patientData.full_name && patientData.date_of_birth && patientData.phone_number) {
            validPatients.push(patientData);
          }
        }
        
        if (validPatients.length === 0) {
          toast({
            title: "خطأ في الاستيراد",
            description: "لا توجد بيانات صالحة في الملف",
            variant: "destructive",
          });
          setImportingFile(false);
          return;
        }
        
        // الخادم يتخطى الأسماء الموجودة مسبقاً والمكررة داخل الملف
        let result: { inserted: number; skipped: number };
        try {
          result = await patientsApi.import(validPatients.map(toPatientInput));
        } catch (err) {
          toast({
            title: "خطأ في الاستيراد",
            description: apiErrorMessage(err),
            variant: "destructive",
          });
          return;
        }

        queryClient.invalidateQueries({ queryKey: ["patients"] });
        if (result.inserted === 0) {
          toast({
            title: "تنبيه",
            description: `تم تخطي ${result.skipped} مريض لأنهم موجودون مسبقاً (نفس الاسم)`,
          });
        } else {
          const message = result.skipped > 0
            ? `تم استيراد ${result.inserted} مريض، وتم تخطي ${result.skipped} مريض مكرر`
            : `تم استيراد ${result.inserted} مريض بنجاح`;
          toast({
            title: "نجح الاستيراد",
            description: message,
          });
        }
      } catch (error) {
        toast({
          title: "خطأ في قراءة الملف",
          description: "تأكد من أن الملف بتنسيق إكسل صحيح",
          variant: "destructive",
        });
      } finally {
        setImportingFile(false);
        event.target.value = ''; // إعادة تعيين قيمة المدخل
      }
    };
    
    reader.readAsArrayBuffer(file);
  };

  const { toast } = useToast();
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  // ترقيم الصفحات والفلاتر (المكررين / بدون مواعيد) تتم على الخادم
  const { data: patientsPage, isLoading, error } = useQuery({
    queryKey: ["patients", searchTerm, filterMode, currentPage],
    queryFn: () =>
      patientsApi.list({
        search: searchTerm || undefined,
        filter: filterMode === "all" ? undefined : filterMode,
        page: currentPage,
        per_page: itemsPerPage,
      }),
    retry: 1,
    staleTime: 0,
    placeholderData: (prev) => prev,
  });

  const patients = patientsPage?.data as Patient[] | undefined;

  // في فلتر المكررين: تمييز المرضى الذين ليس لديهم مواعيد (العدد يأتي مع القائمة)
  const noAppointmentIds = new Set((patients ?? []).filter((p) => p.appointments_count === 0).map((p) => p.id));

  // toast في effect وليس أثناء الرسم، وإلا تحدث حلقة إعادة رسم لا نهائية
  useEffect(() => {
    if (error) {
      toast({
        title: "خطأ",
        description: "فشل في تحميل قائمة المرضى",
        variant: "destructive",
      });
    }
  }, [error, toast]);

  const createPatientMutation = useMutation({
    mutationFn: async (patient: typeof newPatient) => {
      return patientsApi.create(toPatientInput(patient));
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["patients"] });
      setIsAddDialogOpen(false);
      setNewPatient({
        full_name: "",
        father_name: "",
        mother_name: "",
    husband_info: "",
        date_of_birth: "",
        phone_number: "",
        contact: "",
        medical_notes: "",
        address: "",
        job: "",
      });
      toast({
        title: "نجح",
        description: "تم إضافة المريض بنجاح",
      });
    },
    onError: (error) => {
      toast({
        title: "خطأ",
        description: apiErrorMessage(error),
        variant: "destructive",
      });
    },
  });

  const updatePatientMutation = useMutation({
    mutationFn: async (patient: Patient) => {
      return patientsApi.update(patient.id, toPatientInput(patient));
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["patients"] });
      setIsEditDialogOpen(false);
      setEditingPatient(null);
      toast({
        title: "نجح",
        description: "تم تحديث بيانات المريض بنجاح",
      });
    },
    onError: (error) => {
      toast({
        title: "خطأ",
        description: apiErrorMessage(error),
        variant: "destructive",
      });
    },
  });

  const deletePatientMutation = useMutation({
    mutationFn: async (patientId: string) => {
      await patientsApi.remove(patientId);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["patients"] });
      toast({
        title: "نجح",
        description: "تم حذف المريض بنجاح",
      });
    },
    onError: (error) => {
      toast({
        title: "خطأ",
        description: apiErrorMessage(error),
        variant: "destructive",
      });
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    
    // الخادم يرفض الأسماء المكررة (422) برسالة عربية
    createPatientMutation.mutate(newPatient);
  };

  const handleEditSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (editingPatient) {
      updatePatientMutation.mutate(editingPatient);
    }
  };

  const openEditDialog = (patient: Patient) => {
    setEditingPatient(patient);
    setIsEditDialogOpen(true);
  };

  const viewPatientProfile = (patientId: string) => {
    navigate(`/patient-profile/${patientId}`);
  };

  // Pagination calculations
  const totalPatients = patientsPage?.total ?? 0;
  const totalPages = patientsPage?.last_page ?? 0;
  const startIndex = (currentPage - 1) * itemsPerPage;
  const paginatedPatients = patients;

  // Reset page when search or filter changes
  const handleSearchChange = (value: string) => {
    setSearchTerm(value);
    setCurrentPage(1);
  };

  const handleFilterChange = (mode: "all" | "duplicates" | "no_appointments") => {
    setFilterMode(mode);
    setCurrentPage(1);
  };

  return (
    <div className="space-y-4 lg:space-y-6">
      

      
         
       

      <Card>
        <CardHeader className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <CardTitle>  <div className="relative">
            <Search className="absolute right-3 top-3 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="البحث عن المرضى بالاسم..."
              value={searchTerm}
              onChange={(e) => handleSearchChange(e.target.value)}
              className="pr-10"
            />
          </div></CardTitle>
          <div className="flex flex-col sm:flex-row gap-2 w-full sm:w-auto flex-wrap">
            {/* فلاتر المرضى */}
            <div className="flex gap-1">
              <Button 
                variant={filterMode === "all" ? "default" : "outline"} 
                size="sm"
                onClick={() => handleFilterChange("all")}
              >
                الكل
              </Button>
              <Button 
                variant={filterMode === "duplicates" ? "default" : "outline"} 
                size="sm"
                onClick={() => handleFilterChange("duplicates")}
              >
                المكررين
              </Button>
              <Button 
                variant={filterMode === "no_appointments" ? "default" : "outline"} 
                size="sm"
                onClick={() => handleFilterChange("no_appointments")}
              >
                بدون مواعيد
              </Button>
            </div>
            {isSuperAdmin && <DuplicatePatientsCleanup />}
            <div className="relative">
              <input
                type="file"
                accept=".xlsx,.xls"
                onChange={importFromExcel}
                className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                disabled={importingFile}
              />
              <Button 
                variant="outline" 
                size="sm"
                disabled={importingFile}
                className="w-full sm:w-auto"
              >
                <Upload className="ml-2 h-4 w-4" />
                {importingFile ? "جاري الاستيراد..." : "استيراد "}
              </Button>
            </div>
            <Button 
              size="sm" 
              onClick={exportToExcel}
              disabled={totalPatients === 0}
              className="w-full sm:w-auto bg-primary hover:bg-primary/90"
            >
              <FileDown className="ml-2 h-4 w-4" />
           تصدير
            </Button>
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
       
        <Dialog open={isAddDialogOpen} onOpenChange={setIsAddDialogOpen}>
          <DialogTrigger asChild>
            <Button className="w-full sm:w-auto">
              <Plus className="ml-2 h-4 w-4" />
              إضافة مريض
            </Button>
          </DialogTrigger>
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle>إضافة مريض جديد</DialogTitle>
            </DialogHeader>
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <Label htmlFor="full_name">الاسم الكامل</Label>
                <Input
                  id="full_name"
                  value={newPatient.full_name}
                  onChange={(e) => setNewPatient({ ...newPatient, full_name: e.target.value })}
                  required
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label htmlFor="father_name">اسم الأب <span className="text-xs text-muted-foreground">(اختياري)</span></Label>
                  <Input
                    id="father_name"
                    value={newPatient.father_name}
                    onChange={(e) => setNewPatient({ ...newPatient, father_name: e.target.value })}
                  />
                </div>
                <div>
                  <Label htmlFor="mother_name">اسم الأم <span className="text-xs text-muted-foreground">(اختياري)</span></Label>
                  <Input
                    id="mother_name"
                    value={newPatient.mother_name}
                    onChange={(e) => setNewPatient({ ...newPatient, mother_name: e.target.value })}
                  />
                </div>
              </div>
              <div>
                <Label htmlFor="husband_info">معلومات الزوج <span className="text-xs text-muted-foreground">(اختياري)</span></Label>
                <Textarea
                  id="husband_info"
                  rows={2}
                  value={newPatient.husband_info}
                  onChange={(e) => setNewPatient({ ...newPatient, husband_info: e.target.value })}
                  placeholder="الاسم، الهاتف، العمر، زمرة الدم…"
                />
              </div>
              <div>
                <Label htmlFor="date_of_birth">تاريخ الميلاد</Label>
                <Input
                  id="date_of_birth"
                  type="date"
                  value={newPatient.date_of_birth}
                  onChange={(e) => setNewPatient({ ...newPatient, date_of_birth: e.target.value })}
                  required
                />
              </div>
              <div>
                <Label htmlFor="phone_number">رقم الهاتف</Label>
                <Input
                  id="phone_number"
                  value={newPatient.phone_number}
                  onChange={(e) => setNewPatient({ ...newPatient, phone_number: e.target.value })}
                  required
                />
              </div>
              <div>
                <Label htmlFor="contact">جهة اتصال إضافية</Label>
                <Input
                  id="contact"
                  value={newPatient.contact}
                  onChange={(e) => setNewPatient({ ...newPatient, contact: e.target.value })}
                />
              </div>
              <div>
                <Label htmlFor="address">العنوان</Label>
                <Input
                  id="address"
                  value={newPatient.address}
                  onChange={(e) => setNewPatient({ ...newPatient, address: e.target.value })}
                />
              </div>
              <div>
                <Label htmlFor="job">المهنة</Label>
                <Input
                  id="job"
                  value={newPatient.job}
                  onChange={(e) => setNewPatient({ ...newPatient, job: e.target.value })}
                />
              </div>
              <div>
                <Label htmlFor="medical_notes">الملاحظات الطبية</Label>
                <Textarea
                  id="medical_notes"
                  value={newPatient.medical_notes}
                  onChange={(e) => setNewPatient({ ...newPatient, medical_notes: e.target.value })}
                />
              </div>
              <Button type="submit" disabled={createPatientMutation.isPending}>
                {createPatientMutation.isPending ? "جاري الإضافة..." : "إضافة مريض"}
              </Button>
            </form>
          </DialogContent>
        </Dialog>
      </div>
          </div>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="text-center py-8">جاري تحميل المرضى...</div>
          ) : (
            <>
              {/* Desktop Table */}
              <div className="hidden md:block">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="text-right w-20">رقم الإضبارة</TableHead>
                      <TableHead className="text-right">الاسم</TableHead>
                      <TableHead className="text-right">تاريخ الميلاد</TableHead>
                      <TableHead className="text-right">الهاتف</TableHead>
                      <TableHead className="text-right">العنوان</TableHead>
                      <TableHead className="text-right">المهنة</TableHead>
                      <TableHead className="text-right">جهة الاتصال</TableHead>
                      <TableHead className="text-right">الإجراءات</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {paginatedPatients?.map((patient) => {
                      const hasNoAppointments = filterMode === "duplicates" && !!noAppointmentIds?.has(patient.id);
                      return (
                      <TableRow 
                        key={patient.id}
                        className={`cursor-pointer hover:bg-muted/50 ${hasNoAppointments ? "bg-destructive/10 hover:bg-destructive/20" : ""}`}
                        onClick={() => viewPatientProfile(patient.id)}
                      >
                        <TableCell className="font-mono font-semibold text-primary">{patient.file_number ?? "-"}</TableCell>
                        <TableCell className="font-medium">
                          {patient.full_name}
                          {patient.father_name && <span className="block text-xs font-normal text-muted-foreground">اسم الأب: {patient.father_name}</span>}
                        </TableCell>
                        <TableCell>{formatDateSafe(patient.date_of_birth)}</TableCell>
                        <TableCell>{patient.phone_number}</TableCell>
                        <TableCell>{patient.address || "-"}</TableCell>
                        <TableCell>{patient.job || "-"}</TableCell>
                        <TableCell>{patient.contact || "-"}</TableCell>
                        <TableCell onClick={(e) => e.stopPropagation()}>
                          <div className="flex space-x-2">
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => openEditDialog(patient)}
                            >
                              <Edit className="h-4 w-4 ml-1" />
                              تعديل
                            </Button>
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => viewPatientProfile(patient.id)}
                            >
                              <FileText className="h-4 w-4 ml-1" />
                              الملف الشخصي
                            </Button>
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => setRecordPatient({ id: patient.id, name: patient.full_name, fileNumber: patient.file_number })}
                            >
                              <ScanLine className="h-4 w-4 ml-1" />
                              السجل الطبي
                            </Button>
                            <AlertDialog>
                              <AlertDialogTrigger asChild>
                                <Button variant="outline" size="sm">
                                  <Trash2 className="h-4 w-4 ml-1" />
                                  حذف
                                </Button>
                              </AlertDialogTrigger>
                              <AlertDialogContent>
                                <AlertDialogHeader>
                                  <AlertDialogTitle>تأكيد الحذف</AlertDialogTitle>
                                  <AlertDialogDescription>
                                    هل أنت متأكد من حذف المريض {patient.full_name}؟ لا يمكن التراجع عن هذا الإجراء.
                                  </AlertDialogDescription>
                                </AlertDialogHeader>
                                <AlertDialogFooter>
                                  <AlertDialogCancel>إلغاء</AlertDialogCancel>
                                  <AlertDialogAction
                                    onClick={() => deletePatientMutation.mutate(patient.id)}
                                    className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                                  >
                                    حذف
                                  </AlertDialogAction>
                                </AlertDialogFooter>
                              </AlertDialogContent>
                            </AlertDialog>
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                    })}
                  </TableBody>
                </Table>
              </div>

              {/* Mobile Cards */}
              <div className="md:hidden space-y-4">
                {paginatedPatients?.map((patient) => {
                  const hasNoAppointments = filterMode === "duplicates" && !!noAppointmentIds?.has(patient.id);
                  return (
                  <Card 
                    key={patient.id} 
                    className={`p-4 cursor-pointer hover:bg-muted/50 ${hasNoAppointments ? "bg-destructive/10 hover:bg-destructive/20 border-destructive/30" : ""}`}
                    onClick={() => viewPatientProfile(patient.id)}
                  >
                    <div className="space-y-3">
                       <div className="flex justify-between items-start">
                         <div className="min-w-0">
                           <h3 className="font-semibold text-lg">{patient.full_name}</h3>
                           {patient.file_number != null && (
                             <span className="mt-1 inline-block whitespace-nowrap rounded-md bg-primary/10 px-2 py-0.5 text-xs text-primary">
                               رقم الإضبارة: <span className="font-mono font-semibold">{patient.file_number}</span>
                             </span>
                           )}
                         </div>
                         <div className="flex gap-2" onClick={(e) => e.stopPropagation()}>
                           <Button
                             variant="outline"
                             size="sm"
                             onClick={() => openEditDialog(patient)}
                           >
                             <Edit className="h-4 w-4" />
                           </Button>
                           <Button
                             variant="outline"
                             size="sm"
                             onClick={() => viewPatientProfile(patient.id)}
                           >
                             <FileText className="h-4 w-4" />
                           </Button>
                           <Button
                             variant="outline"
                             size="sm"
                             title="السجل الطبي"
                             onClick={() => setRecordPatient({ id: patient.id, name: patient.full_name, fileNumber: patient.file_number })}
                           >
                             <ScanLine className="h-4 w-4" />
                           </Button>
                           <AlertDialog>
                             <AlertDialogTrigger asChild>
                               <Button variant="outline" size="sm">
                                 <Trash2 className="h-4 w-4" />
                               </Button>
                             </AlertDialogTrigger>
                             <AlertDialogContent>
                               <AlertDialogHeader>
                                 <AlertDialogTitle>تأكيد الحذف</AlertDialogTitle>
                                 <AlertDialogDescription>
                                   هل أنت متأكد من حذف المريض {patient.full_name}؟
                                 </AlertDialogDescription>
                               </AlertDialogHeader>
                               <AlertDialogFooter>
                                 <AlertDialogCancel>إلغاء</AlertDialogCancel>
                                 <AlertDialogAction
                                   onClick={() => deletePatientMutation.mutate(patient.id)}
                                   className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                                 >
                                   حذف
                                 </AlertDialogAction>
                               </AlertDialogFooter>
                             </AlertDialogContent>
                           </AlertDialog>
                         </div>
                       </div>
                      
                      <div className="grid grid-cols-1 gap-2 text-sm">
                        <div className="flex justify-between">
                          <span className="text-muted-foreground">تاريخ الميلاد:</span>
                          <span>{formatDateSafe(patient.date_of_birth)}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-muted-foreground">الهاتف:</span>
                          <span>{patient.phone_number}</span>
                        </div>
                        {patient.address && (
                          <div className="flex justify-between">
                            <span className="text-muted-foreground">العنوان:</span>
                            <span className="text-right">{patient.address}</span>
                          </div>
                        )}
                        {patient.job && (
                          <div className="flex justify-between">
                            <span className="text-muted-foreground">المهنة:</span>
                            <span>{patient.job}</span>
                          </div>
                        )}
                        {patient.contact && (
                          <div className="flex justify-between">
                            <span className="text-muted-foreground">جهة الاتصال:</span>
                            <span className="text-right">{patient.contact}</span>
                          </div>
                        )}
                      </div>
                    </div>
                  </Card>
                );
                })}
              </div>

              {/* Pagination */}
              {totalPages > 1 && (
                <div className="flex flex-col sm:flex-row items-center justify-between gap-2 mt-4 pt-4 border-t">
                  <div className="text-sm text-muted-foreground">
                    عرض {startIndex + 1} - {Math.min(startIndex + itemsPerPage, totalPatients)} من {totalPatients} مريض
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                      disabled={currentPage === 1}
                    >
                      <ChevronRight className="h-4 w-4" />
                      <span className="hidden sm:inline">السابق</span>
                    </Button>
                    <div className="flex items-center gap-1">
                      {Array.from({ length: Math.min(5, totalPages) }, (_, i) => {
                        let pageNum;
                        if (totalPages <= 5) {
                          pageNum = i + 1;
                        } else if (currentPage <= 3) {
                          pageNum = i + 1;
                        } else if (currentPage >= totalPages - 2) {
                          pageNum = totalPages - 4 + i;
                        } else {
                          pageNum = currentPage - 2 + i;
                        }
                        return (
                          <Button
                            key={pageNum}
                            variant={currentPage === pageNum ? "default" : "outline"}
                            size="sm"
                            onClick={() => setCurrentPage(pageNum)}
                            className="w-8 h-8 p-0"
                          >
                            {pageNum}
                          </Button>
                        );
                      })}
                    </div>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
                      disabled={currentPage === totalPages}
                    >
                      <span className="hidden sm:inline">التالي</span>
                      <ChevronLeft className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              )}
            </>
          )}
        </CardContent>
      </Card>

      <Dialog open={isEditDialogOpen} onOpenChange={setIsEditDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>تعديل بيانات المريض</DialogTitle>
          </DialogHeader>
          {editingPatient && (
            <form onSubmit={handleEditSubmit} className="space-y-4">
              <div>
                <Label htmlFor="edit_full_name">الاسم الكامل</Label>
                <Input
                  id="edit_full_name"
                  value={editingPatient.full_name}
                  onChange={(e) => setEditingPatient({ ...editingPatient, full_name: e.target.value })}
                  required
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label htmlFor="edit_father_name">اسم الأب <span className="text-xs text-muted-foreground">(اختياري)</span></Label>
                  <Input
                    id="edit_father_name"
                    value={editingPatient.father_name || ""}
                    onChange={(e) => setEditingPatient({ ...editingPatient, father_name: e.target.value })}
                  />
                </div>
                <div>
                  <Label htmlFor="edit_mother_name">اسم الأم <span className="text-xs text-muted-foreground">(اختياري)</span></Label>
                  <Input
                    id="edit_mother_name"
                    value={editingPatient.mother_name || ""}
                    onChange={(e) => setEditingPatient({ ...editingPatient, mother_name: e.target.value })}
                  />
                </div>
              </div>
              <div>
                <Label htmlFor="edit_husband_info">معلومات الزوج <span className="text-xs text-muted-foreground">(اختياري)</span></Label>
                <Textarea
                  id="edit_husband_info"
                  rows={2}
                  value={editingPatient.husband_info || ""}
                  onChange={(e) => setEditingPatient({ ...editingPatient, husband_info: e.target.value })}
                  placeholder="الاسم، الهاتف، العمر، زمرة الدم…"
                />
              </div>
              <div>
                <Label htmlFor="edit_date_of_birth">تاريخ الميلاد</Label>
                <Input
                  id="edit_date_of_birth"
                  type="date"
                  value={editingPatient.date_of_birth}
                  onChange={(e) => setEditingPatient({ ...editingPatient, date_of_birth: e.target.value })}
                  required
                />
              </div>
              <div>
                <Label htmlFor="edit_phone_number">رقم الهاتف</Label>
                <Input
                  id="edit_phone_number"
                  value={editingPatient.phone_number}
                  onChange={(e) => setEditingPatient({ ...editingPatient, phone_number: e.target.value })}
                  required
                />
              </div>
              <div>
                <Label htmlFor="edit_contact">جهة اتصال إضافية</Label>
                <Input
                  id="edit_contact"
                  value={editingPatient.contact || ""}
                  onChange={(e) => setEditingPatient({ ...editingPatient, contact: e.target.value })}
                />
              </div>
              <div>
                <Label htmlFor="edit_address">العنوان</Label>
                <Input
                  id="edit_address"
                  value={editingPatient.address || ""}
                  onChange={(e) => setEditingPatient({ ...editingPatient, address: e.target.value })}
                />
              </div>
              <div>
                <Label htmlFor="edit_job">المهنة</Label>
                <Input
                  id="edit_job"
                  value={editingPatient.job || ""}
                  onChange={(e) => setEditingPatient({ ...editingPatient, job: e.target.value })}
                />
              </div>
              <div>
                <Label htmlFor="edit_medical_notes">الملاحظات الطبية</Label>
                <Textarea
                  id="edit_medical_notes"
                  value={editingPatient.medical_notes || ""}
                  onChange={(e) => setEditingPatient({ ...editingPatient, medical_notes: e.target.value })}
                />
              </div>
              <Button type="submit" disabled={updatePatientMutation.isPending}>
                {updatePatientMutation.isPending ? "جاري التحديث..." : "تحديث البيانات"}
              </Button>
            </form>
          )}
        </DialogContent>
      </Dialog>
      <MedicalRecordDialog
        patientId={recordPatient?.id}
        patientName={recordPatient?.name}
        fileNumber={recordPatient?.fileNumber}
        open={!!recordPatient}
        onOpenChange={(open) => !open && setRecordPatient(null)}
      />
    </div>
  );
}