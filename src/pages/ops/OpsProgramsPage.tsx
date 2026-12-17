import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useSearchParams } from "react-router-dom";
import { ChevronDown, Filter, SlidersHorizontal, X } from "lucide-react";
import { fetchAllPrograms } from "@/services/opsService";
import { OpsStatusPill } from "@/components/ops/OpsStatusBadge";
import { OpsLoading } from "@/components/ops/OpsLayout";
import { OpsEmptyState, OpsPageHeader, OpsSearchInput } from "@/components/ops/OpsPage";
import { formatLocation } from "@/components/ops/VerificationBlock";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { universityDisplayName } from "@/lib/universityName";
import { formatIntakeLabel } from "@/lib/operatingCycle";
import { formatTuitionAmount, isFeeConfirmed, type RichProgram } from "@/types/ops";

/** "March 2027" from "2027-03". */
function intakeOptionLabel(intake: string): string {
  const match = /^(\d{4})-(\d{2})$/.exec(intake);
  if (!match) return intake;
  const month = new Date(Number(match[1]), Number(match[2]) - 1, 1).toLocaleString("en-US", { month: "long" });
  return `${month} ${match[1]}`;
}

function cell(value: string | null | undefined) {
  return value?.trim() ? value : "—";
}

/** One line per intake: "March · 6,000 CNY/semester · fee to confirm". */
function IntakeLines({ program }: { program: RichProgram }) {
  const offers = program.offers ?? [];
  if (offers.length === 0) return <span className="text-amber-700">Not set</span>;
  return (
    <div className="space-y-1.5">
      {offers.map((o) => (
        <div key={o.id} className="leading-snug">
          <p className="font-medium text-foreground">{formatIntakeLabel(o.intake)}</p>
          <p className="text-foreground/80">
            {formatTuitionAmount(o.tuition, o.currency, o.tuition_period) ?? "Tuition not set"}
          </p>
          {!isFeeConfirmed(o) ? <p className="text-amber-700">Fee to confirm</p> : null}
        </div>
      ))}
    </div>
  );
}

type FilterKey = "degree" | "intake" | "language" | "fee" | "city" | "status" | "sort";

const FILTER_DEFAULTS: Record<FilterKey, string> = {
  degree: "all",
  intake: "all",
  language: "all",
  fee: "all",
  city: "all",
  status: "active",
  sort: "university",
};

type Option = { value: string; label: string };

const FEE_OPTIONS: Option[] = [
  { value: "all", label: "All fees" },
  { value: "confirmed", label: "Fee confirmed" },
  { value: "to_confirm", label: "Fee to confirm" },
  { value: "not_set", label: "Tuition not set" },
];

const STATUS_OPTIONS: Option[] = [
  { value: "active", label: "Active" },
  { value: "inactive", label: "Inactive" },
  { value: "all", label: "All statuses" },
];

const SORT_OPTIONS: Option[] = [
  { value: "university", label: "University A–Z" },
  { value: "tuition", label: "Tuition low → high" },
  { value: "deadline", label: "Deadline soonest" },
];

function uniqueSorted(values: (string | null | undefined)[]): string[] {
  return [...new Set(values.map((v) => v?.trim()).filter((v): v is string => Boolean(v)))].sort((a, b) =>
    a.localeCompare(b),
  );
}

/** Lowest tuition across a programme's intakes, or Infinity when none is set. */
function lowestTuition(p: RichProgram): number {
  const fees = (p.offers ?? []).map((o) => o.tuition).filter((t): t is number => t != null && t > 0);
  return fees.length ? Math.min(...fees) : Infinity;
}

/** Soonest deadline from today on, or "~" (sorts last) when none is coming up. */
function nextDeadline(p: RichProgram, today: string): string {
  const dates = (p.offers ?? [])
    .map((o) => o.deadline)
    .filter((d): d is string => Boolean(d) && (d as string) >= today)
    .sort();
  return dates[0] ?? "~";
}

function feeState(p: RichProgram): Set<string> {
  const states = new Set<string>();
  for (const o of p.offers ?? []) {
    if (o.tuition == null || !(o.tuition > 0)) states.add("not_set");
    else if (isFeeConfirmed(o)) states.add("confirmed");
    else states.add("to_confirm");
  }
  if (states.size === 0) states.add("not_set");
  return states;
}

function FilterSelect({
  value,
  onChange,
  options,
  fullWidth,
  className,
}: {
  value: string;
  onChange: (value: string) => void;
  options: Option[];
  fullWidth?: boolean;
  className?: string;
}) {
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger
        className={cn(
          "h-9 border border-gray-200 bg-white text-xs font-medium shadow-none",
          fullWidth ? "w-full" : "w-auto min-w-[140px]",
          className,
        )}
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent className="z-[110]">
        {options.map((o) => (
          <SelectItem key={o.value} value={o.value}>
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export default function OpsProgramsPage() {
  const [params, setParams] = useSearchParams();
  const [filtersOpen, setFiltersOpen] = useState(false);
  const search = params.get("q") ?? "";
  const filter = (key: FilterKey) => params.get(key) ?? FILTER_DEFAULTS[key];

  const setParam = (key: FilterKey | "q", value: string) => {
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        const fallback = key === "q" ? "" : FILTER_DEFAULTS[key];
        if (!value || value === fallback) next.delete(key);
        else next.set(key, value);
        return next;
      },
      { replace: true },
    );
  };

  const { data, isLoading, error } = useQuery({
    queryKey: ["ops-programs-all"],
    queryFn: () => fetchAllPrograms(),
  });

  const all = data ?? [];

  const options = useMemo(() => {
    const intakes = uniqueSorted(all.flatMap((p) => (p.offers ?? []).map((o) => o.intake)));
    return {
      degree: [
        { value: "all", label: "All degrees" },
        ...uniqueSorted(all.map((p) => p.degree_type)).map((d) => ({ value: d, label: d })),
      ],
      intake: [
        { value: "all", label: "All intakes" },
        ...intakes.map((i) => ({ value: i, label: intakeOptionLabel(i) })),
        { value: "none", label: "No intake yet" },
      ],
      language: [
        { value: "all", label: "All languages" },
        ...uniqueSorted(all.map((p) => p.teaching_language)).map((l) => ({ value: l, label: `${l}-taught` })),
      ],
      city: [
        { value: "all", label: "All cities" },
        ...uniqueSorted(all.map((p) => p.university?.city)).map((c) => ({ value: c, label: c })),
      ],
    };
  }, [all]);

  const degree = filter("degree");
  const intake = filter("intake");
  const language = filter("language");
  const fee = filter("fee");
  const city = filter("city");
  const status = filter("status");
  const sort = filter("sort");

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    const today = new Date().toISOString().slice(0, 10);
    const filtered = all.filter((p) => {
      if (status === "active" && !p.active) return false;
      if (status === "inactive" && p.active) return false;
      if (degree !== "all" && p.degree_type !== degree) return false;
      if (language !== "all" && p.teaching_language !== language) return false;
      if (city !== "all" && p.university?.city !== city) return false;
      const offers = p.offers ?? [];
      if (intake === "none" && offers.length > 0) return false;
      if (intake !== "all" && intake !== "none" && !offers.some((o) => o.intake === intake)) return false;
      if (fee !== "all" && !feeState(p).has(fee)) return false;
      if (q) {
        const haystack = [
          p.name,
          p.degree_type,
          p.university?.name,
          p.university?.short_name,
          p.university?.city,
          p.university?.province,
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });

    const byUniversity = (a: RichProgram, b: RichProgram) =>
      (a.university?.name ?? "").localeCompare(b.university?.name ?? "") || a.name.localeCompare(b.name);

    return filtered.sort((a, b) => {
      if (sort === "tuition") return lowestTuition(a) - lowestTuition(b) || byUniversity(a, b);
      if (sort === "deadline") return nextDeadline(a, today).localeCompare(nextDeadline(b, today)) || byUniversity(a, b);
      return byUniversity(a, b);
    });
  }, [all, search, degree, intake, language, fee, city, status, sort]);

  const activeCount = (["degree", "intake", "language", "fee", "city", "status"] as FilterKey[]).filter(
    (key) => filter(key) !== FILTER_DEFAULTS[key],
  ).length;

  const clearFilters = () => {
    setParams(
      (prev) => {
        const next = new URLSearchParams();
        const q = prev.get("q");
        if (q) next.set("q", q);
        const s = prev.get("sort");
        if (s) next.set("sort", s);
        return next;
      },
      { replace: true },
    );
  };

  const mainControls = (fullWidth?: boolean) => (
    <>
      <FilterSelect value={degree} onChange={(v) => setParam("degree", v)} options={options.degree} fullWidth={fullWidth} />
      <FilterSelect value={intake} onChange={(v) => setParam("intake", v)} options={options.intake} fullWidth={fullWidth} />
      <FilterSelect value={fee} onChange={(v) => setParam("fee", v)} options={FEE_OPTIONS} fullWidth={fullWidth} />
      <FilterSelect
        value={sort}
        onChange={(v) => setParam("sort", v)}
        options={SORT_OPTIONS}
        fullWidth={fullWidth}
        className="min-w-[160px]"
      />
    </>
  );

  const moreControls = (
    <>
      <FilterSelect value={language} onChange={(v) => setParam("language", v)} options={options.language} fullWidth />
      <FilterSelect value={city} onChange={(v) => setParam("city", v)} options={options.city} fullWidth />
      <FilterSelect value={status} onChange={(v) => setParam("status", v)} options={STATUS_OPTIONS} fullWidth />
    </>
  );

  const moreActiveCount = (["language", "city", "status"] as FilterKey[]).filter(
    (key) => filter(key) !== FILTER_DEFAULTS[key],
  ).length;

  return (
    <div className="space-y-6 animate-fade-in">
      <OpsPageHeader title="Programs" />

      <div className="flex flex-col gap-3">
        <div className="flex gap-2">
          <OpsSearchInput
            value={search}
            onChange={(v) => setParam("q", v)}
            placeholder="Search programme, university or city…"
            className="min-w-0 flex-1 md:max-w-md"
          />
          <Button
            type="button"
            variant="outline"
            className="h-10 gap-2 md:hidden"
            onClick={() => setFiltersOpen((open) => !open)}
          >
            <Filter className="h-4 w-4" />
            Filters
            {activeCount > 0 ? (
              <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-brand px-1.5 text-[11px] font-semibold text-white">
                {activeCount}
              </span>
            ) : null}
          </Button>
        </div>

        {filtersOpen ? (
          <div className="flex flex-col gap-2 rounded-2xl border border-black/[0.06] bg-white p-3 md:hidden">
            {mainControls(true)}
            {moreControls}
          </div>
        ) : null}

        <div className="hidden flex-wrap items-center gap-2 md:flex">
          {mainControls()}
          <Popover>
            <PopoverTrigger asChild>
              <Button
                type="button"
                variant="outline"
                className="h-9 gap-1.5 border-gray-200 bg-white px-3 text-xs font-medium shadow-none"
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                More filters
                {moreActiveCount > 0 ? (
                  <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-brand px-1 text-[10px] font-semibold text-white">
                    {moreActiveCount}
                  </span>
                ) : null}
                <ChevronDown className="h-3.5 w-3.5 opacity-60" />
              </Button>
            </PopoverTrigger>
            <PopoverContent align="start" className="w-64 space-y-2 rounded-xl p-3">
              {moreControls}
            </PopoverContent>
          </Popover>
        </div>

        {activeCount > 0 ? (
          <button
            type="button"
            onClick={clearFilters}
            className="inline-flex w-fit items-center gap-1 text-xs font-medium text-red-600 hover:text-red-700"
          >
            <X className="h-3.5 w-3.5" />
            Clear filters ({activeCount})
          </button>
        ) : null}
      </div>

      {error ? <p className="text-sm text-amber-800">Could not load.</p> : null}

      {isLoading ? (
        <OpsLoading />
      ) : rows.length === 0 ? (
        all.length > 0 ? (
          <OpsEmptyState
            title="No programme matches these filters"
            action={
              <Button variant="outline" onClick={clearFilters}>
                Clear filters
              </Button>
            }
          />
        ) : (
          <OpsEmptyState
            title="No programs"
            action={
              <Button asChild>
                <Link to="/ops/universities">Universities</Link>
              </Button>
            }
          />
        )
      ) : (
        <>
          <div className="hidden overflow-hidden rounded-2xl border border-black/[0.06] bg-white shadow-card md:block">
            <table className="w-full table-fixed text-left text-sm">
              <colgroup>
                <col className="w-[40%]" />
                <col className="w-[30%]" />
                <col className="w-[30%]" />
                <col className="w-24" />
                <col className="w-20" />
              </colgroup>
              <thead className="border-b border-black/[0.06] bg-black/[0.02] text-xs text-muted-foreground">
                <tr>
                  <th className="px-4 py-3 font-medium">Program</th>
                  <th className="px-4 py-3 font-medium">University</th>
                  <th className="px-4 py-3 font-medium">Intake & tuition</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 font-medium text-right"> </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((p) => (
                  <tr
                    key={p.id}
                    className="border-b border-black/[0.04] align-top transition hover:bg-black/[0.015]"
                  >
                    <td className="px-4 py-3.5">
                      <Link
                        to={`/ops/universities/${p.university_id}`}
                        className="font-medium leading-snug hover:text-brand"
                      >
                        {p.name}
                      </Link>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {[p.degree_type, p.teaching_language, p.duration].filter(Boolean).join(" · ") ||
                          "Details pending"}
                      </p>
                    </td>
                    <td className="px-4 py-3.5">
                      <Link
                        to={`/ops/universities/${p.university_id}`}
                        className="leading-snug text-foreground/80 hover:text-brand"
                      >
                        {p.university ? universityDisplayName(p.university.name, p.university.short_name) : "—"}
                      </Link>
                      {p.university ? (
                        <p className="mt-1 text-xs text-muted-foreground">
                          {formatLocation([p.university.city, p.university.province])}
                        </p>
                      ) : null}
                    </td>
                    <td className="px-4 py-3.5 text-xs text-muted-foreground">
                      <IntakeLines program={p} />
                    </td>
                    <td className="px-4 py-3.5">
                      <OpsStatusPill
                        label={p.active ? "Active" : "Inactive"}
                        tone={p.active ? "success" : "neutral"}
                      />
                    </td>
                    <td className="px-4 py-3.5 text-right">
                      <Button variant="ghost" size="sm" className="h-8" asChild>
                        <Link to={`/ops/universities/${p.university_id}`}>Open</Link>
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="space-y-3 md:hidden">
            {rows.map((p) => (
              <Link
                key={p.id}
                to={`/ops/universities/${p.university_id}`}
                className={cn(
                  "block rounded-2xl border border-black/[0.06] bg-white p-4 shadow-sm transition hover:shadow-card",
                )}
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="font-semibold">{p.name}</p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {p.university ? universityDisplayName(p.university.name, p.university.short_name) : "—"}
                      {p.university
                        ? ` · ${formatLocation([p.university.city, p.university.province, p.university.country])}`
                        : null}
                    </p>
                  </div>
                  <OpsStatusPill
                    label={p.active ? "Active" : "Inactive"}
                    tone={p.active ? "success" : "neutral"}
                  />
                </div>
                <dl className="mt-3 grid grid-cols-3 gap-2 text-xs">
                  <div>
                    <dt className="text-muted-foreground">Degree</dt>
                    <dd className="mt-0.5 font-medium">{cell(p.degree_type)}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Language</dt>
                    <dd className="mt-0.5 font-medium">{cell(p.teaching_language)}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Duration</dt>
                    <dd className="mt-0.5 font-medium">{cell(p.duration)}</dd>
                  </div>
                </dl>
                <div className="mt-3 text-xs text-muted-foreground">
                  <IntakeLines program={p} />
                </div>
              </Link>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
