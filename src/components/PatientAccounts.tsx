import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Pencil, Plus, Trash2, Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { apiErrorMessage, moneyApi, patientsApi, type Balance } from "@/api/clinic";

const GENERAL = "general";

/** Named balances of a patient (أرصدة المريض). */
export function usePatientAccounts(patientId: string | undefined) {
  return useQuery({
    queryKey: ["patient-accounts", patientId],
    queryFn: () => patientsApi.accounts(patientId!),
    enabled: !!patientId,
  });
}

const fmt = (n: number) => Math.round(Math.abs(n)).toLocaleString("en-US");

/** One amount, red when the patient owes, green when they have credit. */
function Amount({ value, unit }: { value: number; unit: "SYP" | "USD" }) {
  const owes = value > 0;
  return (
    <span className={owes ? "text-red-600" : value < 0 ? "text-green-600" : "text-muted-foreground"}>
      {unit === "USD" ? `$${fmt(value)}` : `${fmt(value)} ل.س`}
    </span>
  );
}

/**
 * Each time `open` turns true, preselects the patient's newest named balance
 * (or the general balance when there is none) — the default for a new payment.
 */
export function useLatestAccountDefault(patientId: string | undefined, open: boolean, setAccountId: (id: string | null) => void) {
  const { data: accounts } = usePatientAccounts(open ? patientId : undefined);
  const appliedFor = useRef<string | null>(null);
  useEffect(() => {
    if (!open) {
      appliedFor.current = null;
      return;
    }
    if (!accounts || appliedFor.current === patientId) return;
    appliedFor.current = patientId ?? null;
    // the list comes oldest first
    setAccountId(accounts.length > 0 ? accounts[accounts.length - 1].id : null);
  }, [open, accounts, patientId, setAccountId]);
}

/**
 * Picks the named balance a treatment or payment goes to. Without
 * `alwaysShow` it renders nothing while the patient has only the general
 * balance; `showAmounts` adds each balance's current amount to its option.
 */
export function AccountSelect({
  patientId,
  value,
  onChange,
  label = "الرصيد",
  className,
  alwaysShow = false,
  showAmounts = false,
}: {
  patientId: string | undefined;
  value: string | null;
  onChange: (accountId: string | null) => void;
  label?: string | false;
  className?: string;
  alwaysShow?: boolean;
  showAmounts?: boolean;
}) {
  const { data: accounts } = usePatientAccounts(patientId);
  const { data: balance } = useQuery({
    queryKey: ["patient-balance", patientId],
    queryFn: () => patientsApi.balance(patientId!),
    enabled: !!patientId && showAmounts,
  });
  if (!accounts || (accounts.length === 0 && !alwaysShow)) return null;
  const amountOf = (id: string | null) => {
    const row = balance?.by_account?.find((a) => a.account_id === id);
    if (!showAmounts || !row) return null;
    return (
      <span className="text-xs text-muted-foreground mr-2">
        (<Amount value={row.syp} unit="SYP" /> / <Amount value={row.usd} unit="USD" />)
      </span>
    );
  };
  return (
    <div className={className}>
      {label && <Label>{label}</Label>}
      <Select value={value ?? GENERAL} onValueChange={(v) => onChange(v === GENERAL ? null : v)}>
        <SelectTrigger className="h-9">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={GENERAL}>
            الرصيد العام{amountOf(null)}
          </SelectItem>
          {accounts.map((a) => (
            <SelectItem key={a.id} value={a.id}>
              {a.name}
              {amountOf(a.id)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {alwaysShow && accounts.length === 0 && (
        <p className="text-xs text-muted-foreground mt-1">لا توجد أرصدة مسماة لهذا المريض؛ يمكن إضافتها من ملف المريض ← إدارة الأرصدة.</p>
      )}
    </div>
  );
}

/** Per-balance breakdown + total, for the patient profile balance card. */
export function BalanceBreakdown({ balance }: { balance: Balance | undefined }) {
  const rows = balance?.by_account ?? [];
  // Only the general balance and nothing named: the totals above say it all.
  if (rows.length <= 1) return null;
  return (
    <div className="border-t pt-2 space-y-1 text-xs">
      <div className="font-medium">الأرصدة</div>
      {rows.map((a) => (
        <div key={a.account_id ?? "general"} className="flex justify-between gap-2">
          <span className="text-muted-foreground truncate" title={a.name}>{a.name}</span>
          <span className="whitespace-nowrap">
            <Amount value={a.syp} unit="SYP" /> / <Amount value={a.usd} unit="USD" />
          </span>
        </div>
      ))}
      <div className="flex justify-between gap-2 border-t pt-1 font-semibold">
        <span>الرصيد الإجمالي</span>
        <span className="whitespace-nowrap">
          <Amount value={balance?.syp ?? 0} unit="SYP" /> / <Amount value={balance?.usd ?? 0} unit="USD" />
        </span>
      </div>
    </div>
  );
}

/** Add / rename / delete the patient's named balances. */
export function ManageAccountsDialog({ patientId, balance }: { patientId: string; balance: Balance | undefined }) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [editing, setEditing] = useState<{ id: string; name: string } | null>(null);
  const { data: accounts } = usePatientAccounts(patientId);

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ["patient-accounts", patientId] });
    queryClient.invalidateQueries({ queryKey: ["patient-balance", patientId] });
    queryClient.invalidateQueries({ queryKey: ["all-payments", patientId] });
    queryClient.invalidateQueries({ queryKey: ["all-treatment-records", patientId] });
  };
  const onError = (e: unknown) => toast({ title: "خطأ", description: apiErrorMessage(e), variant: "destructive" });

  const create = useMutation({
    mutationFn: () => patientsApi.createAccount(patientId, { name: newName.trim() }),
    onSuccess: () => {
      setNewName("");
      refresh();
    },
    onError,
  });
  const rename = useMutation({
    mutationFn: (a: { id: string; name: string }) => patientsApi.updateAccount(a.id, { name: a.name.trim() }),
    onSuccess: () => {
      setEditing(null);
      refresh();
    },
    onError,
  });
  const remove = useMutation({
    mutationFn: (id: string) => patientsApi.removeAccount(id),
    onSuccess: refresh,
    onError,
  });

  const amountsOf = (id: string) => balance?.by_account?.find((a) => a.account_id === id);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm" className="w-full">
          <Wallet className="h-4 w-4 ml-1" />
          إدارة الأرصدة
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>أرصدة المريض</DialogTitle>
        </DialogHeader>
        <p className="text-sm text-muted-foreground">
          أنشئ رصيداً منفصلاً لكل طبيب أو علاج (مثلاً: «تقويم» أو «د. سامر»)، ثم اختره عند تسجيل العلاج أو الدفعة.
          ما لا يُنسب لرصيد محدد يبقى في الرصيد العام.
        </p>
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (newName.trim()) create.mutate();
          }}
        >
          <Input placeholder="اسم الرصيد الجديد" value={newName} onChange={(e) => setNewName(e.target.value)} />
          <Button type="submit" disabled={!newName.trim() || create.isPending}>
            <Plus className="h-4 w-4 ml-1" />
            إضافة
          </Button>
        </form>
        <div className="space-y-2">
          {(accounts ?? []).length === 0 && <p className="text-sm text-muted-foreground text-center py-2">لا توجد أرصدة مسماة بعد</p>}
          {accounts?.map((a) => {
            const amounts = amountsOf(a.id);
            return (
              <div key={a.id} className="flex items-center gap-2 rounded-lg border p-2">
                {editing?.id === a.id ? (
                  <form
                    className="flex flex-1 gap-2"
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (editing.name.trim()) rename.mutate(editing);
                    }}
                  >
                    <Input autoFocus className="h-8" value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} />
                    <Button type="submit" size="sm" disabled={rename.isPending}>حفظ</Button>
                    <Button type="button" size="sm" variant="ghost" onClick={() => setEditing(null)}>إلغاء</Button>
                  </form>
                ) : (
                  <>
                    <div className="flex-1 min-w-0">
                      <div className="font-medium truncate">{a.name}</div>
                      {amounts && (
                        <div className="text-xs">
                          <Amount value={amounts.syp} unit="SYP" /> / <Amount value={amounts.usd} unit="USD" />
                        </div>
                      )}
                    </div>
                    <Button size="icon" variant="ghost" className="h-8 w-8" title="تعديل الاسم" onClick={() => setEditing({ id: a.id, name: a.name })}>
                      <Pencil className="h-4 w-4" />
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      className="h-8 w-8 text-destructive hover:text-destructive"
                      title="حذف الرصيد"
                      onClick={() => {
                        if (confirm(`حذف الرصيد «${a.name}»؟ تنتقل علاجاته ودفعاته إلى الرصيد العام.`)) remove.mutate(a.id);
                      }}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </>
                )}
              </div>
            );
          })}
        </div>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Table cell control that moves a payment or treatment record to another
 * named balance. Shows the balance name read-only when the user can't edit.
 */
export function MoveToAccount({
  patientId,
  kind,
  itemId,
  accountId,
  canEdit = true,
}: {
  patientId: string;
  kind: "payment" | "record";
  itemId: string;
  accountId: string | null | undefined;
  canEdit?: boolean;
}) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const { data: accounts } = usePatientAccounts(patientId);
  const move = useMutation({
    mutationFn: async (to: string | null): Promise<void> => {
      if (kind === "payment") await moneyApi.movePayment(itemId, to);
      else await moneyApi.updateRecord(itemId, { patient_account_id: to });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["patient-balance", patientId] });
      queryClient.invalidateQueries({ queryKey: ["all-payments", patientId] });
      queryClient.invalidateQueries({ queryKey: ["all-treatment-records", patientId] });
    },
    onError: (e) => toast({ title: "خطأ", description: apiErrorMessage(e), variant: "destructive" }),
  });
  if (!accounts || accounts.length === 0) return null;
  if (!canEdit) return <span className="text-xs">{accounts.find((a) => a.id === accountId)?.name ?? "الرصيد العام"}</span>;
  return (
    <AccountSelect
      patientId={patientId}
      value={accountId ?? null}
      onChange={(v) => move.mutate(v)}
      label={false}
      className="min-w-[130px]"
    />
  );
}
