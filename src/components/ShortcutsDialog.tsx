import { ArrowLeft, ArrowRight, Keyboard, Search } from "lucide-react";
import { Dialog, Kbd } from "./ui";

const DISPOSITIONS = [
  ["1", "No answer"],
  ["2", "Left voicemail"],
  ["3", "Callback scheduled"],
  ["4", "Interested"],
  ["5", "Not interested"],
  ["6", "Wrong number"],
  ["9", "Do not call"],
];

export function ShortcutsDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Keyboard shortcuts"
      description="Built for calling without leaving the keyboard. Shortcuts pause while you type in a field."
      size="md"
    >
      <div className="grid gap-7 sm:grid-cols-2">
        <div>
          <h3 className="mb-3 flex items-center gap-2 text-[13px] font-semibold">
            <Keyboard className="h-4 w-4 text-muted-foreground" /> Navigation
          </h3>
          <div className="space-y-1">
            <Row keys={["Space"]} label="Skip to next lead" alt={<ArrowRight className="h-3 w-3" />} />
            <Row keys={["→"]} label="Next lead" />
            <Row keys={["←"]} label="Previous lead" alt={<ArrowLeft className="h-3 w-3" />} />
            <Row keys={["/"]} label="Focus queue search" alt={<Search className="h-3 w-3" />} />
            <Row keys={["D"]} label="Open the dialpad" />
            <Row keys={["?"]} label="This cheatsheet" />
            <Row keys={["Esc"]} label="Close dialog" />
          </div>
        </div>
        <div>
          <h3 className="mb-3 text-[13px] font-semibold">
            Log a disposition
          </h3>
          <div className="space-y-1">
            {DISPOSITIONS.map(([key, label]) => (
              <Row key={key} keys={[key]} label={label} />
            ))}
          </div>
        </div>
      </div>
      <div className="mt-7 rounded-lg bg-muted/40 px-4 py-3.5 text-xs leading-relaxed text-muted-foreground">
        Dispositions stamp the time, increment attempts, save the outcome to the lead's history and advance the queue.
        Scheduling a callback with <Kbd>3</Kbd> opens a date picker; <Kbd>9</Kbd> asks for confirmation before the lead
        is permanently excluded. The dialpad dials any number through your phone app, even one that isn't in your list.
      </div>
    </Dialog>
  );
}

function Row({ keys, label, alt }: { keys: string[]; label: string; alt?: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 rounded px-1 py-1.5 text-[13px]">
      <span className="text-muted-foreground">{label}</span>
      <span className="flex items-center gap-1">
        {keys.map((key) => (
          <Kbd key={key}>{key}</Kbd>
        ))}
        {alt}
      </span>
    </div>
  );
}
