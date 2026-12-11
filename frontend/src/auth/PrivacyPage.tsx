export function PrivacyPage() {
  return (
    <div className="px-4 py-10 sm:py-16">
      <article className="mx-auto max-w-[40rem] rounded-lg bg-surface p-6 leading-relaxed sm:p-10">
        <a href="#/" className="text-sm font-medium text-primary underline underline-offset-3">
          Kembali
        </a>
        <h1 className="mt-6 text-2xl font-semibold text-primary">Kebijakan privasi</h1>
        <p className="mt-3 text-ink-soft">
          Aplikasi ini adalah demo penelitian yang hanya dijalankan di laptop pemiliknya. Berikut ringkasan data yang
          disimpan dan cara pemakaiannya.
        </p>

        <h2 className="mt-8 text-lg font-semibold">Data yang disimpan</h2>
        <ul className="mt-2 list-disc space-y-1.5 pl-5">
          <li>Akun: nama tampilan, email, dan waktu persetujuan.</li>
          <li>Isi percakapan: pertanyaan dan jawaban model, beserta model yang menjawab.</li>
          <li>Metrik teknis setiap jawaban: jumlah token, waktu respons, jenis GPU, dan estimasi biaya.</li>
        </ul>

        <h2 className="mt-8 text-lg font-semibold">Untuk apa</h2>
        <p className="mt-2">
          Membandingkan gaya jawaban Baseline, SFT, dan RLHF sebagai bahan analisis penelitian. Untuk analisis, identitas
          pengguna diganti dengan kode acak sehingga nama dan email tidak ikut diekspor. Hindari menulis data pribadi
          seperti NIM, nomor telepon, atau alamat di dalam pertanyaan, karena isi pertanyaan ikut dianalisis.
        </p>

        <h2 className="mt-8 text-lg font-semibold">Siapa yang bisa melihat</h2>
        <p className="mt-2">
          Kamu hanya bisa melihat percakapanmu sendiri. Pemilik penelitian (admin) dapat melihat ringkasan dan mengekspor
          data untuk analisis.
        </p>

        <h2 className="mt-8 text-lg font-semibold">Menghapus percakapan</h2>
        <p className="mt-2">
          Percakapan yang kamu hapus hilang dari daftarmu, tetapi tetap tersimpan untuk analisis penelitian dan perhitungan
          biaya. Bila ingin seluruh data akunmu dihapus, sampaikan langsung kepada pemilik aplikasi.
        </p>
      </article>
    </div>
  );
}
