import { useState, type FormEvent } from "react";
import { VARIANTS, ModelGlyph, MODELS } from "../components/ModelGlyph";
import { navigate } from "../lib/route";
import { supabase } from "../lib/supabase";

const ERRORS: [RegExp, string][] = [
  [/email not confirmed/i, "Email belum dikonfirmasi. Minta admin mematikan Confirm email di Supabase dan mengonfirmasi akun ini."],
  [/already registered|already exists/i, "Email ini sudah terdaftar. Silakan masuk."],
  [/password should be at least/i, "Kata sandi minimal 6 karakter."],
  [/invalid login credentials/i, "Email atau kata sandi salah."],
  [/unable to validate email|invalid email/i, "Format email tidak valid."],
  [/database error saving new user/i, "Pendaftaran ditolak. Pastikan nama diisi dan persetujuan dicentang."],
  [/rate limit/i, "Terlalu banyak percobaan. Tunggu sebentar lalu coba lagi."],
  [/failed to fetch|network/i, "Tidak bisa menghubungi server akun. Periksa koneksi internet."],
];

const toMessage = (raw: string) => ERRORS.find(([re]) => re.test(raw))?.[1] ?? `Terjadi kesalahan (${raw}). Coba lagi.`;

const field =
  "block w-full rounded-md border border-muted bg-surface px-3 py-2.5 text-base text-ink placeholder:text-ink-soft/80 " +
  "focus:border-primary focus:outline-2 focus:outline-offset-0 focus:outline-primary";

export function AuthPage({ mode }: { mode: "masuk" | "daftar" }) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const daftar = mode === "daftar";

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (daftar && !name.trim()) return setError("Nama wajib diisi.");
    if (daftar && !consent) return setError("Centang persetujuan penyimpanan data untuk mendaftar.");
    setBusy(true);
    const { error } = daftar
      ? await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: { data: { display_name: name.trim(), consent: true, consent_version: "v1" } },
        })
      : await supabase.auth.signInWithPassword({ email: email.trim(), password });
    setBusy(false);
    if (error) setError(toMessage(error.message));
    else navigate("/");
  }

  return (
    <div className="grid min-h-dvh place-items-center px-4 py-10">
      <div className="w-full max-w-[26rem]">
        <h1 className="text-xl font-semibold leading-snug text-primary text-balance">Fine Tuning LLM (Qwen 3.5 2B) RLHF</h1>
        <p className="mt-2 text-[0.9375rem] leading-relaxed text-ink-soft">
          Demo penelitian penyelarasan gaya respons akademik berbahasa Indonesia. Bandingkan jawaban tiga model:
        </p>
        <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[0.9375rem] font-medium text-primary">
          {VARIANTS.map((v) => (
            <li key={v} className="inline-flex items-center gap-1.5">
              <ModelGlyph variant={v} />
              {MODELS[v].label}
            </li>
          ))}
        </ul>

        <form onSubmit={submit} className="mt-8 rounded-lg bg-surface p-6 shadow-composer sm:p-7" noValidate>
          <div role="tablist" aria-label="Akun" className="mb-6 grid grid-cols-2 rounded-md bg-page p-1 text-sm font-medium">
            {(["masuk", "daftar"] as const).map((m) => (
              <a
                key={m}
                role="tab"
                aria-selected={mode === m}
                href={`#/${m}`}
                className={`rounded-sm py-2 text-center transition-colors ${
                  mode === m ? "bg-surface text-primary shadow-sm" : "text-ink-soft hover:text-primary"
                }`}
              >
                {m === "masuk" ? "Masuk" : "Daftar"}
              </a>
            ))}
          </div>

          <div className="space-y-4">
            {daftar && (
              <label className="block">
                <span className="mb-1.5 block text-sm font-medium">Nama</span>
                <input className={field} value={name} onChange={(e) => setName(e.target.value)} maxLength={80} autoComplete="name" required />
              </label>
            )}
            <label className="block">
              <span className="mb-1.5 block text-sm font-medium">Email</span>
              <input className={field} type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required />
            </label>
            <label className="block">
              <span className="mb-1.5 block text-sm font-medium">Kata sandi</span>
              <input
                className={field}
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete={daftar ? "new-password" : "current-password"}
                minLength={6}
                required
              />
              {daftar && <span className="mt-1.5 block text-sm text-ink-soft">Minimal 6 karakter.</span>}
            </label>

            {daftar && (
              <label className="flex items-start gap-3 rounded-md bg-page/60 p-3 text-sm leading-relaxed">
                <input
                  type="checkbox"
                  checked={consent}
                  onChange={(e) => setConsent(e.target.checked)}
                  className="mt-0.5 size-4 shrink-0 accent-primary"
                />
                <span>
                  Saya setuju percakapan saya disimpan dan dapat dianalisis secara anonim untuk penelitian.{" "}
                  <a href="#/privasi" className="font-medium text-primary underline underline-offset-3">
                    Kebijakan privasi
                  </a>
                </span>
              </label>
            )}
          </div>

          {error && (
            <p role="alert" className="mt-4 rounded-md bg-danger/10 px-3 py-2 text-sm font-medium text-danger">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={busy}
            className="mt-6 w-full rounded-md bg-primary px-4 py-2.5 text-base font-semibold text-white transition-colors hover:bg-primary-hover disabled:cursor-wait disabled:opacity-70"
          >
            {busy ? "Memproses..." : daftar ? "Daftar" : "Masuk"}
          </button>
        </form>
      </div>
    </div>
  );
}
