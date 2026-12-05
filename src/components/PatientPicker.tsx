import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Check, ChevronsUpDown, Loader2, Phone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { patientsApi, type PatientLite } from "@/api/clinic";

export function useDebounced<T>(value: T, ms = 250) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

/**
 * Server-side patient search (name in any spelling/word order, phone, file
 * number), debounced. Nothing is fetched until something is typed.
 */
export function usePatientSearch(query: string, enabled = true) {
  const debounced = useDebounced(query.trim(), 250);
  const result = useQuery({
    queryKey: ["patient-search", debounced],
    queryFn: () => patientsApi.search(debounced),
    enabled: enabled && debounced.length > 0,
    staleTime: 30_000,
  });
  return { ...result, debounced, results: debounced ? result.data ?? [] : [] };
}

/** One search result: name, father's name, file number and phone, so namesakes can be told apart. */
export function PatientResultRow({ patient, extra }: { patient: PatientLite; extra?: React.ReactNode }) {
  return (
    <div className="flex min-w-0 flex-1 items-center gap-2">
      <div className="min-w-0 flex-1">
        <div className="truncate font-medium">{patient.full_name}</div>
        <div className="flex flex-wrap gap-x-3 text-xs text-muted-foreground">
          {patient.father_name && <span>الأب: {patient.father_name}</span>}
          {patient.file_number != null && <span className="font-mono">#{patient.file_number}</span>}
          {extra}
        </div>
      </div>
      {patient.phone_number && (
        <span className="flex shrink-0 items-center gap-1 text-xs text-muted-foreground" dir="ltr">
          <Phone className="h-3 w-3" />
          {patient.phone_number}
        </span>
      )}
    </div>
  );
}

/** Status line under the search box: hint, loading, or nothing. */
export function PatientSearchStatus({ debounced, isFetching, count }: { debounced: string; isFetching: boolean; count: number }) {
  if (!debounced) {
    return <div className="py-6 text-center text-sm text-muted-foreground">اكتب اسم المريض أو رقم هاتفه أو رقم إضبارته</div>;
  }
  if (isFetching && count === 0) {
    return (
      <div className="flex items-center justify-center gap-2 py-6 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" /> جارٍ البحث…
      </div>
    );
  }
  return null;
}

/** Combobox to choose one patient among thousands. */
export function PatientPicker({
  value,
  label,
  onChange,
  placeholder = "ابحث عن مريض...",
  className,
}: {
  value: string | null | undefined;
  /** name shown on the button for the chosen patient */
  label?: string | null;
  onChange: (patient: PatientLite) => void;
  placeholder?: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const { results, debounced, isFetching } = usePatientSearch(query, open);

  useEffect(() => {
    if (!open) setQuery("");
  }, [open]);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button type="button" variant="outline" role="combobox" aria-expanded={open} className={cn("w-full justify-between font-normal", className)}>
          <span className={cn("truncate", !value && "text-muted-foreground")}>{value ? label || "مريض محدد" : placeholder}</span>
          <ChevronsUpDown className="mr-2 h-4 w-4 shrink-0 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="z-50 w-[min(32rem,calc(100vw-2rem))] min-w-[--radix-popover-trigger-width] p-0" align="start" dir="rtl">
        {/* the server filters and ranks; cmdk's own filter is off */}
        <Command shouldFilter={false} dir="rtl">
          <CommandInput placeholder={placeholder} className="h-10" value={query} onValueChange={setQuery} autoFocus />
          <CommandList className="max-h-80 overflow-auto">
            <PatientSearchStatus debounced={debounced} isFetching={isFetching} count={results.length} />
            {debounced && !(isFetching && results.length === 0) && <CommandEmpty>لا يوجد مرضى مطابقون</CommandEmpty>}
            {results.length > 0 && (
              <CommandGroup>
                {results.map((p) => (
                  <CommandItem
                    key={p.id}
                    value={p.id}
                    onSelect={() => {
                      onChange(p);
                      setOpen(false);
                    }}
                    className="cursor-pointer gap-2"
                  >
                    <Check className={cn("h-4 w-4 shrink-0", value === p.id ? "opacity-100" : "opacity-0")} />
                    <PatientResultRow patient={p} />
                  </CommandItem>
                ))}
              </CommandGroup>
            )}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
