import { ChartColumn, Check, LogOut, Pencil, Plus, ShieldCheck, Trash2, Type, X } from "lucide-react";
import { useState, type FormEvent } from "react";
import type { Conversation, Profile } from "../lib/types";

interface Props {
  conversations: Conversation[] | null;
  currentId: string | null;
  view: "chat" | "penggunaan" | "admin";
  profile: Profile | null;
  largeText: boolean;
  onLargeText: (on: boolean) => void;
  onNew: () => void;
  onOpen: (id: string) => void;
  onRename: (id: string, title: string) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onSignOut: () => void;
}

function Item({ c, active, onOpen, onRename, onDelete }: {
  c: Conversation;
  active: boolean;
  onOpen: () => void;
  onRename: (title: string) => Promise<void>;
  onDelete: () => Promise<void>;
}) {
  const [mode, setMode] = useState<"view" | "edit" | "confirm">("view");
  const [title, setTitle] = useState(c.title);

  async function save(e: FormEvent) {
    e.preventDefault();
    const t = title.trim();
    if (t && t !== c.title) await onRename(t.slice(0, 120));
    setMode("view");
  }

  const base = `group flex items-center gap-1 rounded-md pl-3 pr-1 text-[0.9375rem] ${active ? "bg-muted text-primary" : "hover:bg-muted/60"}`;

  if (mode === "edit")
    return (
      <li>
        <form onSubmit={save} className={`${base} py-1`}>
          <label className="sr-only" htmlFor={`judul-${c.id}`}>
            Judul percakapan
          </label>
          <input
            id={`judul-${c.id}`}
            autoFocus
            onFocus={(e) => e.currentTarget.select()}
            value={title}
            maxLength={120}
            onChange={(e) => setTitle(e.target.value)}
            onKeyDown={(e) => e.key === "Escape" && setMode("view")}
            className="min-w-0 flex-1 rounded-sm bg-surface px-2 py-1 text-ink outline-none focus:outline-2 focus:outline-primary"
          />
          <button type="submit" aria-label="Simpan judul" className="rounded-sm p-1.5 text-primary hover:bg-surface">
            <Check className="size-4" aria-hidden="true" />
          </button>
          <button type="button" aria-label="Batal" onClick={() => setMode("view")} className="rounded-sm p-1.5 text-primary hover:bg-surface">
            <X className="size-4" aria-hidden="true" />
          </button>
        </form>
      </li>
    );

  if (mode === "confirm")
    return (
      <li className="rounded-md bg-surface p-3 text-sm">
        <p className="font-medium text-ink">Hapus percakapan ini dari daftar?</p>
        <p className="mt-1 text-ink-soft">Isinya tetap tersimpan untuk analisis penelitian.</p>
        <div className="mt-3 flex gap-2">
          <button
            type="button"
            onClick={async () => {
              await onDelete();
              setMode("view");
            }}
            className="rounded-sm bg-danger px-3 py-1.5 font-semibold text-white hover:bg-danger/90"
          >
            Hapus
          </button>
          <button type="button" onClick={() => setMode("view")} className="rounded-sm px-3 py-1.5 font-semibold text-primary hover:bg-page">
            Batal
          </button>
        </div>
      </li>
    );

  return (
    <li className={base}>
      <button type="button" onClick={onOpen} aria-current={active ? "page" : undefined} className="min-w-0 flex-1 truncate py-2 text-left" title={c.title}>
        {c.title}
      </button>
      <span className={`flex shrink-0 ${active ? "" : "opacity-0 group-hover:opacity-100 group-focus-within:opacity-100"}`}>
        <button type="button" aria-label={`Ganti judul: ${c.title}`} onClick={() => setMode("edit")} className="rounded-sm p-1.5 text-primary hover:bg-surface">
          <Pencil className="size-4" aria-hidden="true" />
        </button>
        <button type="button" aria-label={`Hapus: ${c.title}`} onClick={() => setMode("confirm")} className="rounded-sm p-1.5 text-primary hover:bg-surface">
          <Trash2 className="size-4" aria-hidden="true" />
        </button>
      </span>
    </li>
  );
}

export function Sidebar({ conversations, currentId, view, profile, largeText, onLargeText, onNew, onOpen, onRename, onDelete, onSignOut }: Props) {
  return (
    <nav aria-label="Percakapan" className="flex h-full w-[17.5rem] flex-col bg-sidebar">
      <div className="px-4 pt-5 pb-4">
        <p className="text-[0.9375rem] font-semibold leading-snug text-primary text-balance">Fine Tuning LLM (Qwen 3.5 2B) RLHF</p>
        <button
          type="button"
          onClick={onNew}
          className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-md bg-primary px-3 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-primary-hover"
        >
          <Plus className="size-4" aria-hidden="true" />
          Percakapan baru
        </button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-3">
        {conversations === null ? (
          <div className="space-y-2 px-2 pt-1" aria-hidden="true">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="h-8 animate-pulse rounded-md bg-muted/50 motion-reduce:animate-none" />
            ))}
          </div>
        ) : conversations.length === 0 ? (
          <p className="px-3 pt-1 text-sm leading-relaxed text-ink-soft">Belum ada percakapan. Percakapan yang kamu mulai akan muncul di sini.</p>
        ) : (
          <ul className="space-y-0.5">
            {conversations.map((c) => (
              <Item
                key={c.id}
                c={c}
                active={c.id === currentId}
                onOpen={() => onOpen(c.id)}
                onRename={(t) => onRename(c.id, t)}
                onDelete={() => onDelete(c.id)}
              />
            ))}
          </ul>
        )}
      </div>

      <div className="space-y-1 border-t border-muted px-2 py-3 text-sm">
        {profile && (
          <p className="flex items-center gap-2 px-3 pb-1 font-medium text-ink">
            <span className="truncate">{profile.display_name}</span>
            {profile.role === "admin" && <span className="rounded-sm bg-accent px-1.5 py-0.5 text-xs font-semibold text-primary">Admin</span>}
          </p>
        )}
        {(
          [
            ["penggunaan", "Penggunaan", ChartColumn],
            ...(profile?.role === "admin" ? ([["admin", "Admin", ShieldCheck]] as const) : []),
          ] as const
        ).map(([key, label, Icon]) => (
          <a
            key={key}
            href={`#/${key}`}
            aria-current={view === key ? "page" : undefined}
            className={`flex items-center gap-2 rounded-md px-3 py-2 ${view === key ? "bg-muted font-semibold text-primary" : "text-ink hover:bg-muted/60"}`}
          >
            <Icon className="size-4 text-primary" aria-hidden="true" />
            {label}
          </a>
        ))}
        <label className="flex cursor-pointer items-center justify-between rounded-md px-3 py-2 hover:bg-muted/60">
          <span className="inline-flex items-center gap-2 text-ink">
            <Type className="size-4 text-primary" aria-hidden="true" />
            Teks besar
          </span>
          <input type="checkbox" role="switch" checked={largeText} onChange={(e) => onLargeText(e.target.checked)} className="size-4 accent-primary" />
        </label>
        <a href="#/privasi" className="block rounded-md px-3 py-2 text-ink hover:bg-muted/60">
          Kebijakan privasi
        </a>
        <button type="button" onClick={onSignOut} className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-ink hover:bg-muted/60">
          <LogOut className="size-4 text-primary" aria-hidden="true" />
          Keluar
        </button>
      </div>
    </nav>
  );
}
