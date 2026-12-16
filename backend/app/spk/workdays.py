from collections.abc import Collection
from datetime import date, timedelta


def is_workday(target_date: date, holidays: Collection[date] = ()) -> bool:
    """Hari kerja adalah Senin-Jumat kecuali tanggal libur nasional (D28, D43)."""
    if target_date.weekday() >= 5:
        return False
    holiday_set = holidays if isinstance(holidays, (set, frozenset)) else set(holidays)
    return target_date not in holiday_set


def validate_deadline_date(
    deadline: date,
    holidays: Collection[date] = (),
) -> tuple[bool, str | None]:
    """Periksa apakah tanggal deadline diizinkan (bukan akhir pekan/libur nasional, D43)."""
    if deadline.weekday() >= 5:
        return False, "Deadline tidak boleh jatuh pada akhir pekan (Sabtu/Minggu)"
    holiday_set = holidays if isinstance(holidays, (set, frozenset)) else set(holidays)
    if deadline in holiday_set:
        return False, "Deadline tidak boleh jatuh pada hari libur nasional"
    return True, None


def count_workdays_to_deadline(
    reference_date: date,
    deadline: date,
    holidays: Collection[date] = (),
) -> int:
    """Hitung sisa HARI KERJA pada rentang (reference_date, deadline] (D28, D43).

    Aturan deterministik untuk verifikasi manual (O04):
    - Jika `deadline <= reference_date`, hasilnya `0` (hari-H atau sudah lewat).
    - Jika `deadline > reference_date`, hitung setiap tanggal `d` mulai
      `reference_date + 1 hari` sampai dengan `deadline` (inklusif) yang jatuh pada
      Senin-Jumat dan tidak termasuk dalam `holidays`.

    Contoh:
    - Senin -> Selasa (tanpa libur) = 1 hari kerja.
    - Jumat -> Senin berikutnya (tanpa libur) = 1 hari kerja.
    - Jumat -> Selasa berikutnya (Senin libur) = 1 hari kerja.
    """
    if deadline <= reference_date:
        return 0

    holiday_set = holidays if isinstance(holidays, (set, frozenset)) else set(holidays)
    workdays = 0
    cursor = reference_date + timedelta(days=1)
    while cursor <= deadline:
        if cursor.weekday() < 5 and cursor not in holiday_set:
            workdays += 1
        cursor += timedelta(days=1)
    return workdays
