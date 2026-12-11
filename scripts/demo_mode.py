"""Mode demo: jaga satu container A100 tetap menyala (min_containers=1) selama sidang.

    python scripts/demo_mode.py on       # nyalakan (container mulai dalam ~30 detik, ditagih ~$2,29/jam)
    python scripts/demo_mode.py off      # matikan (container mati ~2 menit setelah menganggur)
    python scripts/demo_mode.py status

PENTING:
- `modal deploy` mengembalikan pengaturan ke statis (mode demo mati). Jangan deploy saat sidang.
- Lupa mematikan = sekitar $55 per hari. Cron `nightly_guard` mematikannya otomatis tiap 23.00 WITA.
- Pastikan profil Modal yang aktif adalah workspace aplikasi (`modal profile current`).
"""

import sys

import modal

APP, CLS = "qwen-akademik", "ChatModel"
# shortcut: update_autoscaler() deprecated di modal versi baru (pengganti: .autoscaler.update()) tetapi klien
# 1.6.4 belum punya API baru itu; ganti keduanya (di sini dan nightly_guard) saat modal di-upgrade.


def main() -> None:
    cmd = sys.argv[1] if len(sys.argv) > 1 else "status"
    model = modal.Cls.from_name(APP, CLS)()
    if cmd == "on":
        s = model.update_autoscaler(min_containers=1)
        print("Mode demo MENYALA. Container mulai dalam ~30 detik; ditagih ~$2,29/jam sampai dimatikan.")
    elif cmd == "off":
        s = model.update_autoscaler(min_containers=0)
        print("Mode demo MATI. Container mati sekitar 2 menit setelah menganggur.")
    elif cmd == "status":
        s = model.update_autoscaler()
    else:
        sys.exit(__doc__)
    print(f"min_containers={s.min_containers}, max_containers={s.max_containers}, scaledown_window={s.scaledown_window}")


if __name__ == "__main__":
    main()
