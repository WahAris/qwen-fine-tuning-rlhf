"""Riwayat yang dikirim ke model: hanya giliran model yang sama, dipotong ke batas token."""

KEEP_STATUSES = {"selesai", "terpotong", "dihentikan"}
# shortcut: token penanda chat template per pasangan diperkirakan, bukan dihitung persis;
# cukup untuk batas 1.500 token. Hitung lewat apply_chat_template bila batas perlu presisi.
PAIR_OVERHEAD_TOKENS = 10


def user_content(prompt: str, context: str, template: str) -> str:
    """Isi pesan pengguna untuk giliran ini; konteks (bila ada) disisipkan lewat template."""
    return template.format(context=context, prompt=prompt) if context else prompt


def select_history(pairs, variant: str, count_tokens, limit: int) -> tuple[list[dict], int, int]:
    """pairs: objek dengan atribut model_variant, user, assistant, status (urutan lama ke baru).
    Mengembalikan (messages, jumlah_pasangan, perkiraan_token). Pasangan tidak pernah dipotong di tengah;
    yang terbaru dipertahankan, dan berhenti di pasangan pertama yang melewati batas."""
    chosen, total = [], 0
    for p in reversed(pairs):
        if p.model_variant != variant or p.status not in KEEP_STATUSES or not p.assistant.strip():
            continue
        cost = count_tokens(p.user) + count_tokens(p.assistant) + PAIR_OVERHEAD_TOKENS
        if total + cost > limit:
            break
        chosen.append(p)
        total += cost
    chosen.reverse()
    messages = [m for p in chosen for m in ({"role": "user", "content": p.user},
                                            {"role": "assistant", "content": p.assistant})]
    return messages, len(chosen), total
