import { ChevronDown, Clock, FileSpreadsheet, Upload } from "lucide-react";
import { useState } from "react";
import { formatDateTime } from "../lib/format";
import type { ImportRecord } from "../lib/types";
import { cn } from "../lib/utils";
import { Badge, Button, Card } from "./ui";

interface SourceFilesProps {
  imports: ImportRecord[];
  leadCount: number;
  onImport: () => void;
}

/**
 * Shows which spreadsheet the workspace was loaded from, when, and what it
 * contributed. Every import lands in the same local pool, so the newest file
 * is the current one and older files stay listed for reference.
 */
export function SourceFiles({ imports, leadCount, onImport }: SourceFilesProps) {
  const [open, setOpen] = useState(false);
  const current = imports[0];
  const totalImported = imports.reduce((sum, record) => sum + record.imported, 0);

  return (
    <Card className="rounded-xl border-border/60 shadow-soft hover:shadow-soft">
      <div className="flex flex-wrap items-center gap-x-3.5 gap-y-3 px-4 py-3 sm:px-5">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
          <FileSpreadsheet className="h-4 w-4" />
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="eyebrow">Loaded file</span>
            {current && (
              <Badge variant="success" className="px-2 py-0.5 text-[10px]">
                Current
              </Badge>
            )}
          </div>
          <div className="mt-1 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
            <span className="max-w-full truncate text-[13.5px] font-medium leading-snug">
              {current ? current.fileName : leadCount ? "Earlier import" : "No file loaded yet"}
            </span>
            <span className="text-[11px] leading-snug text-muted-foreground">
              {current
                ? `${current.imported.toLocaleString()} leads · ${current.withPhone.toLocaleString()} with phone · imported ${formatDateTime(current.at)}`
                : leadCount
                  ? `${leadCount.toLocaleString()} leads in this browser · import a file to track its name`
                  : "Import a CSV or Excel export to get started"}
            </span>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {imports.length > 1 && (
            <Button variant="ghost" size="sm" onClick={() => setOpen((value) => !value)} aria-expanded={open}>
              <Clock />
              <span className="hidden sm:inline">{imports.length} files</span>
              <span className="sm:hidden">{imports.length}</span>
              <ChevronDown className={cn("!h-3.5 !w-3.5 opacity-60 transition-transform", open && "rotate-180")} />
            </Button>
          )}
          <Button variant="outline" size="sm" onClick={onImport}>
            <Upload />
            <span className="hidden sm:inline">Change file</span>
            <span className="sm:hidden">Import</span>
          </Button>
        </div>
      </div>

      {open && imports.length > 0 && (
        <div className="border-t border-border/60 bg-muted/20 px-4 py-3 sm:px-5">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <span className="eyebrow">Import history</span>
            <span className="text-[11px] text-muted-foreground">
              {imports.length} files · {totalImported.toLocaleString()} leads contributed
            </span>
          </div>
          <ul className="divide-y divide-border/50">
            {imports.map((record, index) => (
              <li key={record.id} className="flex items-center justify-between gap-3 py-2 text-xs">
                <div className="min-w-0">
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="truncate font-medium">{record.fileName}</span>
                    {index === 0 && (
                      <Badge variant="success" className="px-1.5 py-0.5 text-[10px]">
                        Viewing
                      </Badge>
                    )}
                  </div>
                  <div className="mt-0.5 text-[11px] leading-relaxed text-muted-foreground">
                    {formatDateTime(record.at)} · {record.imported.toLocaleString()} imported of{" "}
                    {record.totalRows.toLocaleString()} rows · {record.withPhone.toLocaleString()} with phone
                    {record.noPhone > 0 ? ` · ${record.noPhone.toLocaleString()} without` : ""}
                  </div>
                </div>
                {record.duplicates > 0 && (
                  <span className="shrink-0 text-[11px] text-muted-foreground">
                    {record.duplicates.toLocaleString()} dup
                  </span>
                )}
              </li>
            ))}
          </ul>
          <p className="mt-2.5 text-[11px] leading-relaxed text-muted-foreground/80">
            Imports add to the same workspace. The newest file is shown above; older files stay listed so you can see
            where the leads came from.
          </p>
        </div>
      )}
    </Card>
  );
}
