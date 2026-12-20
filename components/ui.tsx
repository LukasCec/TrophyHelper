"use client";

import * as React from "react";
import clsx from "clsx";
import * as Progress from "@radix-ui/react-progress";
import * as Checkbox from "@radix-ui/react-checkbox";
import * as Dialog from "@radix-ui/react-dialog";
import * as AlertDialog from "@radix-ui/react-alert-dialog";
import * as Dropdown from "@radix-ui/react-dropdown-menu";
import * as Tooltip from "@radix-ui/react-tooltip";
import { Check, ChevronDown, Languages } from "lucide-react";
import { LANGS, useI18n, type Lang } from "@/lib/i18n";

/* ---------- Button ---------- */
type BtnProps = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "ghost" | "danger";
  size?: "sm" | "md";
};
export const Button = React.forwardRef<HTMLButtonElement, BtnProps>(function Button(
  { variant = "secondary", size = "md", className, ...p },
  ref
) {
  return (
    <button
      ref={ref}
      {...p}
      className={clsx(
        "inline-flex items-center justify-center gap-2 rounded-md font-medium whitespace-nowrap transition-colors disabled:opacity-50 disabled:pointer-events-none",
        size === "md" ? "h-9 px-3.5" : "h-8 px-3 text-[13px]",
        variant === "primary" && "bg-foreground text-background hover:opacity-90",
        variant === "secondary" && "border border-border-strong bg-surface hover:bg-hover",
        variant === "ghost" && "text-subtle hover:bg-hover hover:text-foreground",
        variant === "danger" && "text-subtle hover:bg-danger/10 hover:text-danger",
        className
      )}
    />
  );
});

/* ---------- Input ---------- */
export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(function Input(
  { className, ...p },
  ref
) {
  return (
    <input
      ref={ref}
      {...p}
      className={clsx(
        "h-9 w-full rounded-md border border-border-strong bg-surface px-3 text-foreground placeholder:text-subtle/70 focus-visible:border-accent focus-visible:outline-none",
        className
      )}
    />
  );
});

/* ---------- Progress ---------- */
export function Bar({ value, className }: { value: number; className?: string }) {
  return (
    <Progress.Root value={value} className={clsx("h-1 w-full overflow-hidden rounded-full bg-border", className)}>
      <Progress.Indicator
        className={clsx("h-full rounded-full transition-all", value >= 100 ? "bg-success" : "bg-accent")}
        style={{ width: `${value}%` }}
      />
    </Progress.Root>
  );
}

/* ---------- Checkbox ---------- */
export function Check2({
  checked, onCheckedChange, label,
}: { checked: boolean; onCheckedChange: (v: boolean) => void; label: string }) {
  return (
    <Checkbox.Root
      checked={checked}
      onCheckedChange={(v) => onCheckedChange(v === true)}
      aria-label={label}
      title={label}
      className="grid size-5 shrink-0 place-items-center rounded-md border border-border-strong bg-surface transition-colors hover:border-success data-[state=checked]:border-success data-[state=checked]:bg-success"
    >
      <Checkbox.Indicator>
        <Check className="size-3.5 text-background" strokeWidth={3} />
      </Checkbox.Indicator>
    </Checkbox.Root>
  );
}

/* ---------- Tooltip ---------- */
export function Tip({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <Tooltip.Provider delayDuration={250}>
      <Tooltip.Root>
        <Tooltip.Trigger asChild>{children}</Tooltip.Trigger>
        <Tooltip.Portal>
          <Tooltip.Content
            sideOffset={6}
            className="pop z-50 rounded-md border border-border-strong bg-surface px-2 py-1 text-xs shadow-lg"
          >
            {label}
          </Tooltip.Content>
        </Tooltip.Portal>
      </Tooltip.Root>
    </Tooltip.Provider>
  );
}

/* ---------- Menu ---------- */
const menuContent =
  "pop z-50 min-w-48 rounded-lg border border-border-strong bg-surface p-1 shadow-xl";
const menuItem =
  "flex cursor-pointer items-center gap-2 rounded-md px-2.5 py-1.5 text-[13px] outline-none data-[highlighted]:bg-hover";

export function Menu({
  trigger, children, align = "end",
}: { trigger: React.ReactNode; children: React.ReactNode; align?: "start" | "end" }) {
  return (
    <Dropdown.Root>
      <Dropdown.Trigger asChild>{trigger}</Dropdown.Trigger>
      <Dropdown.Portal>
        <Dropdown.Content align={align} sideOffset={6} className={menuContent}>
          {children}
        </Dropdown.Content>
      </Dropdown.Portal>
    </Dropdown.Root>
  );
}
export function MenuLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Dropdown.Item asChild className={menuItem}>
      <a href={href} target="_blank" rel="noreferrer">{children}</a>
    </Dropdown.Item>
  );
}

export function LangMenu() {
  const { lang, setLang, t } = useI18n();
  return (
    <Menu
      trigger={
        <Button variant="ghost" size="sm" aria-label={t("language")}>
          <Languages className="size-4" /> {LANGS[lang].label} <ChevronDown className="size-3.5 opacity-60" />
        </Button>
      }
    >
      <Dropdown.RadioGroup value={lang} onValueChange={(v) => setLang(v as Lang)}>
        {(Object.keys(LANGS) as Lang[]).map((l) => (
          <Dropdown.RadioItem key={l} value={l} className={clsx(menuItem, "justify-between")}>
            <span>{LANGS[l].label}</span>
            <Dropdown.ItemIndicator><Check className="size-3.5" /></Dropdown.ItemIndicator>
          </Dropdown.RadioItem>
        ))}
      </Dropdown.RadioGroup>
    </Menu>
  );
}

/* ---------- Dialogs ---------- */
export const overlay = "fixed inset-0 z-40 bg-black/60";
export const dialogBox =
  "pop fixed left-1/2 top-1/2 z-50 w-[min(92vw,26rem)] -translate-x-1/2 -translate-y-1/2 rounded-xl border border-border-strong bg-surface p-5 shadow-2xl";

export function ConfirmDialog({
  trigger, title, confirmLabel, cancelLabel, onConfirm,
}: {
  trigger: React.ReactNode; title: string; confirmLabel: string; cancelLabel: string; onConfirm: () => void;
}) {
  return (
    <AlertDialog.Root>
      <AlertDialog.Trigger asChild>{trigger}</AlertDialog.Trigger>
      <AlertDialog.Portal>
        <AlertDialog.Overlay className={overlay} />
        <AlertDialog.Content className={dialogBox}>
          <AlertDialog.Title className="text-base font-semibold leading-snug">{title}</AlertDialog.Title>
          <div className="mt-5 flex justify-end gap-2">
            <AlertDialog.Cancel asChild><Button>{cancelLabel}</Button></AlertDialog.Cancel>
            <AlertDialog.Action asChild>
              <Button variant="primary" onClick={onConfirm}>{confirmLabel}</Button>
            </AlertDialog.Action>
          </div>
        </AlertDialog.Content>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}

export function KeyDialog({
  trigger, title, placeholder, saveLabel, initial, valid, onSave,
}: {
  trigger: React.ReactNode; title: string; placeholder: string; saveLabel: string; initial: string;
  valid: (v: string) => boolean; onSave: (v: string) => void;
}) {
  const [open, setOpen] = React.useState(false);
  const [v, setV] = React.useState(initial);
  return (
    <Dialog.Root open={open} onOpenChange={(o) => { setOpen(o); if (o) setV(initial); }}>
      <Dialog.Trigger asChild>{trigger}</Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className={overlay} />
        <Dialog.Content className={dialogBox}>
          <Dialog.Title className="text-base font-semibold">{title}</Dialog.Title>
          <Dialog.Description className="sr-only">{title}</Dialog.Description>
          <form
            className="mt-4 flex flex-col gap-4"
            onSubmit={(e) => { e.preventDefault(); if (valid(v.trim())) { onSave(v.trim()); setOpen(false); } }}
          >
            <Input type="password" autoComplete="off" value={v} onChange={(e) => setV(e.target.value)} placeholder={placeholder} />
            <div className="flex justify-end">
              <Button variant="primary" disabled={!valid(v.trim())}>{saveLabel}</Button>
            </div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

/* ---------- Radio menu ---------- */
export function MenuRadioGroup({
  value, onValueChange, children,
}: { value: string; onValueChange: (v: string) => void; children: React.ReactNode }) {
  return <Dropdown.RadioGroup value={value} onValueChange={onValueChange}>{children}</Dropdown.RadioGroup>;
}
export function MenuRadioItem({ value, children }: { value: string; children: React.ReactNode }) {
  return (
    <Dropdown.RadioItem value={value} className={clsx(menuItem, "justify-between gap-6")}>
      <span>{children}</span>
      <Dropdown.ItemIndicator><Check className="size-3.5" /></Dropdown.ItemIndicator>
    </Dropdown.RadioItem>
  );
}

/* ---------- Poznámka k achievementu ---------- */
export function normalizeUrl(raw: string): string | null {
  const v = raw.trim();
  if (!v) return "";
  try {
    const u = new URL(/^https?:\/\//i.test(v) ? v : `https://${v}`);
    return u.protocol === "http:" || u.protocol === "https:" ? u.toString() : null;
  } catch {
    return null;
  }
}

export function NoteDialog({
  trigger, title, subtitle, initial, labels, onSave,
}: {
  trigger: React.ReactNode;
  title: string;
  subtitle: string;
  initial: { text: string; url: string } | undefined;
  labels: { text: string; placeholder: string; url: string; save: string; cancel: string; del: string; invalidUrl: string };
  onSave: (note: { text: string; url: string } | null) => void;
}) {
  const [open, setOpen] = React.useState(false);
  const [text, setText] = React.useState("");
  const [url, setUrl] = React.useState("");
  const urlOk = normalizeUrl(url) !== null;

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (o) { setText(initial?.text ?? ""); setUrl(initial?.url ?? ""); }
      }}
    >
      <Dialog.Trigger asChild>{trigger}</Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className={overlay} />
        <Dialog.Content className={dialogBox}>
          <Dialog.Title className="text-base font-semibold">{title}</Dialog.Title>
          <Dialog.Description className="mt-0.5 truncate text-[13px] text-subtle">{subtitle}</Dialog.Description>
          <form
            className="mt-4 flex flex-col gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              const u = normalizeUrl(url);
              if (u === null) return;
              onSave(text.trim() || u ? { text: text.trim(), url: u } : null);
              setOpen(false);
            }}
          >
            <label className="flex flex-col gap-1.5 text-[13px] text-subtle">
              {labels.text}
              <textarea
                autoFocus
                rows={3}
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder={labels.placeholder}
                className="resize-none rounded-md border border-border-strong bg-surface px-3 py-2 text-[14px] text-foreground placeholder:text-subtle/70 focus-visible:border-accent focus-visible:outline-none"
              />
            </label>
            <label className="flex flex-col gap-1.5 text-[13px] text-subtle">
              {labels.url}
              <Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://youtube.com/…" />
              {!urlOk && <span className="text-danger">{labels.invalidUrl}</span>}
            </label>
            <div className="mt-1 flex items-center gap-2">
              {initial && (
                <Button type="button" variant="danger" onClick={() => { onSave(null); setOpen(false); }}>{labels.del}</Button>
              )}
              <div className="ml-auto flex gap-2">
                <Dialog.Close asChild><Button type="button">{labels.cancel}</Button></Dialog.Close>
                <Button variant="primary" disabled={!urlOk}>{labels.save}</Button>
              </div>
            </div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

/* ---------- Checkbox menu item (menu ostane otvorené) ---------- */
export function MenuCheckboxItem({
  checked, onCheckedChange, children,
}: { checked: boolean; onCheckedChange: (v: boolean) => void; children: React.ReactNode }) {
  return (
    <Dropdown.CheckboxItem
      checked={checked}
      onCheckedChange={onCheckedChange}
      onSelect={(e) => e.preventDefault()}
      className={clsx(menuItem, "justify-between gap-6")}
    >
      <span>{children}</span>
      <Dropdown.ItemIndicator><Check className="size-3.5" /></Dropdown.ItemIndicator>
    </Dropdown.CheckboxItem>
  );
}
