from datetime import date
from math import sqrt

from fastapi.testclient import TestClient
import pytest

from app.spk.topsis import (
    TicketCriteria,
    map_score_to_priority,
    rank_tickets_detailed,
)
from app.spk.workdays import (
    count_workdays_to_deadline,
    is_workday,
    validate_deadline_date,
)
from tests.conftest import auth_headers


def test_workdays_calculation_with_weekends_and_national_holidays() -> None:
    holidays = {date(2026, 8, 17)}  # Senin, HUT RI

    # Senin 10 Agt -> Selasa 11 Agt = 1 hari kerja
    assert count_workdays_to_deadline(date(2026, 8, 10), date(2026, 8, 11), holidays) == 1
    # Jumat 14 Agt -> Selasa 18 Agt (Sabtu 15, Minggu 16, Libur Senin 17 dilewati) = 1 hari kerja
    assert count_workdays_to_deadline(date(2026, 8, 14), date(2026, 8, 18), holidays) == 1
    # Jumat 14 Agt -> Jumat 21 Agt (Sel 18, Rab 19, Kam 20, Jum 21) = 4 hari kerja
    assert count_workdays_to_deadline(date(2026, 8, 14), date(2026, 8, 21), holidays) == 4
    # Hari-H atau sudah lewat = 0 hari kerja
    assert count_workdays_to_deadline(date(2026, 8, 18), date(2026, 8, 18), holidays) == 0
    assert count_workdays_to_deadline(date(2026, 8, 19), date(2026, 8, 18), holidays) == 0

    assert is_workday(date(2026, 8, 14), holidays) is True
    assert is_workday(date(2026, 8, 15), holidays) is False  # Sabtu
    assert is_workday(date(2026, 8, 17), holidays) is False  # Libur nasional

    assert validate_deadline_date(date(2026, 8, 15), holidays)[0] is False
    assert validate_deadline_date(date(2026, 8, 17), holidays)[0] is False
    assert validate_deadline_date(date(2026, 8, 18), holidays)[0] is True


def test_topsis_matches_step_by_step_manual_calculation() -> None:
    """Bandingkan langsung hasil fungsi TOPSIS dengan hitungan rumus manual (D39, D72).

    Skenario 3 tiket dengan bobot w = (0.50, 0.30, 0.20):
    - T1: urgency=4 (benefit), workdays_to_deadline=1 (cost), max_estimated_days=5 (benefit)
    - T2: urgency=3 (benefit), workdays_to_deadline=3 (cost), max_estimated_days=3 (benefit)
    - T3: urgency=1 (benefit), workdays_to_deadline=6 (cost), max_estimated_days=1 (benefit)
    """
    tickets = {
        "T1": TicketCriteria(urgency=4, workdays_to_deadline=1, max_estimated_days=5),
        "T2": TicketCriteria(urgency=3, workdays_to_deadline=3, max_estimated_days=3),
        "T3": TicketCriteria(urgency=1, workdays_to_deadline=6, max_estimated_days=1),
    }
    weights = {
        "urgency": 0.50,
        "workdays_to_deadline": 0.30,
        "max_estimated_days": 0.20,
    }

    # --- Hitungan manual independen ---
    d_u = sqrt(4**2 + 3**2 + 1**2)  # sqrt(26)
    d_d = sqrt(1**2 + 3**2 + 6**2)  # sqrt(46)
    d_e = sqrt(5**2 + 3**2 + 1**2)  # sqrt(35)

    y_t1 = (0.50 * 4 / d_u, 0.30 * 1 / d_d, 0.20 * 5 / d_e)
    y_t2 = (0.50 * 3 / d_u, 0.30 * 3 / d_d, 0.20 * 3 / d_e)
    y_t3 = (0.50 * 1 / d_u, 0.30 * 6 / d_d, 0.20 * 1 / d_e)

    # A+ = (max U, min D, max E), A- = (min U, max D, min E)
    a_plus = (y_t1[0], y_t1[1], y_t1[2])
    a_minus = (y_t3[0], y_t3[1], y_t3[2])

    d2_plus = sqrt(sum((y_t2[k] - a_plus[k]) ** 2 for k in range(3)))
    d2_minus = sqrt(sum((y_t2[k] - a_minus[k]) ** 2 for k in range(3)))
    v_t2_manual = d2_minus / (d2_plus + d2_minus)

    res = rank_tickets_detailed(
        tickets, weights, threshold_medium=0.40, threshold_high=0.70
    )

    assert res.denominators["urgency"] == pytest.approx(d_u, rel=1e-9)
    assert res.denominators["workdays_to_deadline"] == pytest.approx(d_d, rel=1e-9)
    assert res.denominators["max_estimated_days"] == pytest.approx(d_e, rel=1e-9)

    assert [item.ticket_id for item in res.items] == ["T1", "T2", "T3"]
    assert res.items[0].score == pytest.approx(1.0, rel=1e-9)
    assert res.items[0].recommended_priority == "high"
    assert res.items[1].distance_best == pytest.approx(d2_plus, rel=1e-9)
    assert res.items[1].distance_worst == pytest.approx(d2_minus, rel=1e-9)
    assert res.items[1].score == pytest.approx(v_t2_manual, rel=1e-9)
    assert res.items[1].recommended_priority == map_score_to_priority(
        v_t2_manual, threshold_medium=0.40, threshold_high=0.70
    )
    assert res.items[2].score == pytest.approx(0.0, rel=1e-9)
    assert res.items[2].recommended_priority == "low"


def test_topsis_weight_sensitivity_thresholds_and_extreme_cases() -> None:
    """Uji sensitivitas bobot, batas ambang, estimasi > sisa hari kerja, & nilai ekstrem (D72)."""
    # A: urgensi sangat tinggi (4), deadline longgar (8 hari), durasi kecil (1)
    # B: urgensi sedang (2), deadline mepet (1 hari), durasi jauh lebih lama dari deadline (10)
    tickets = {
        "A": TicketCriteria(urgency=4, workdays_to_deadline=8, max_estimated_days=1),
        "B": TicketCriteria(urgency=2, workdays_to_deadline=1, max_estimated_days=10),
    }

    # Jika bobot dominan urgensi -> A ranking 1
    res_urgency = rank_tickets_detailed(
        tickets,
        {"urgency": 0.8, "workdays_to_deadline": 0.1, "max_estimated_days": 0.1},
    )
    assert res_urgency.items[0].ticket_id == "A"

    # Jika bobot dominan deadline + durasi -> B ranking 1
    res_deadline = rank_tickets_detailed(
        tickets,
        {"urgency": 0.1, "workdays_to_deadline": 0.5, "max_estimated_days": 0.4},
    )
    assert res_deadline.items[0].ticket_id == "B"

    # Nilai ekstrem: semua tiket workdays_to_deadline = 0 (hari-H / overdue) -> tidak ZeroDivisionError
    zero_deadline_tickets = {
        "Z1": TicketCriteria(urgency=4, workdays_to_deadline=0, max_estimated_days=5),
        "Z2": TicketCriteria(urgency=1, workdays_to_deadline=0, max_estimated_days=1),
    }
    res_zero = rank_tickets_detailed(
        zero_deadline_tickets,
        {"urgency": 1, "workdays_to_deadline": 1, "max_estimated_days": 1},
    )
    assert res_zero.denominators["workdays_to_deadline"] == 0.0
    assert [i.ticket_id for i in res_zero.items] == ["Z1", "Z2"]
    assert res_zero.items[0].score == pytest.approx(1.0)
    assert res_zero.items[1].score == pytest.approx(0.0)

    # Uji batas ambang tepat
    assert map_score_to_priority(0.3999, threshold_medium=0.40, threshold_high=0.70) == "low"
    assert map_score_to_priority(0.40, threshold_medium=0.40, threshold_high=0.70) == "medium"
    assert map_score_to_priority(0.6999, threshold_medium=0.40, threshold_high=0.70) == "medium"
    assert map_score_to_priority(0.70, threshold_medium=0.40, threshold_high=0.70) == "high"


def test_spk_finalize_snapshot_locking_ranking_and_simulate_api(
    client: TestClient,
    seeded_pm,
) -> None:
    pm_h = auth_headers(client, "pm@axioma.local", "AxiomaPM123!")

    # Buat user Requester A, Requester B, dan Resolver
    req_a = client.post(
        "/api/v1/users",
        headers=pm_h,
        json={"email": "spk_req_a@axioma.local", "full_name": "Req A", "password": "UserPass123!"},
    ).json()
    req_b = client.post(
        "/api/v1/users",
        headers=pm_h,
        json={"email": "spk_req_b@axioma.local", "full_name": "Req B", "password": "UserPass123!"},
    ).json()
    res_u = client.post(
        "/api/v1/users",
        headers=pm_h,
        json={"email": "spk_res@axioma.local", "full_name": "Res 1", "password": "UserPass123!"},
    ).json()

    proj = client.post(
        "/api/v1/projects",
        headers=pm_h,
        json={"code": "SPK", "name": "SPK Test Project", "description": "Uji TOPSIS"},
    ).json()
    pid = proj["id"]

    for uid, role in [
        (req_a["id"], "requester"),
        (req_b["id"], "requester"),
        (res_u["id"], "resolver"),
    ]:
        client.post(
            f"/api/v1/projects/{pid}/members",
            headers=pm_h,
            json={"user_id": uid, "role": role},
        )

    # Set bobot SPK kustom (0.50 / 0.30 / 0.20) & ambang (0.40 / 0.70)
    client.put(
        f"/api/v1/projects/{pid}/spk-config",
        headers=pm_h,
        json={
            "weight_urgency": 0.50,
            "weight_workdays_to_deadline": 0.30,
            "weight_max_estimated_days": 0.20,
            "threshold_medium": 0.40,
            "threshold_high": 0.70,
        },
    )

    # Tambah hari libur nasional Senin 2026-08-17
    client.post(
        "/api/v1/holidays",
        headers=pm_h,
        json={"holiday_date": "2026-08-17", "name": "HUT RI"},
    )

    req_a_h = auth_headers(client, "spk_req_a@axioma.local", "UserPass123!")
    req_b_h = auth_headers(client, "spk_req_b@axioma.local", "UserPass123!")
    res_h = auth_headers(client, "spk_res@axioma.local", "UserPass123!")

    def make_ticket(title: str) -> dict:
        r = client.post(
            f"/api/v1/projects/{pid}/tickets",
            headers=req_a_h,
            json={
                "title": title,
                "description": "Deskripsi gangguan teknis untuk uji SPK TOPSIS.",
                "impacted_people": "Tim Operasional",
                "impacted_component_text": "Sensor Utama",
            },
        )
        assert r.status_code == 201
        return r.json()

    t1 = make_ticket("Tiket Kritis Mepet")
    t2 = make_ticket("Tiket Menengah")
    t3 = make_ticket("Tiket Rendah Longgar")
    t_incomplete = make_ticket("Tiket Belum Direview")

    # Tolak deadline jatuh di hari libur nasional (2026-08-17) -> 422 (D43)
    bad_hol = client.post(
        f"/api/v1/projects/{pid}/spk/tickets/{t1['id']}/finalize",
        headers=pm_h,
        json={
            "verified_urgency": 4,
            "final_deadline": "2026-08-17",
            "estimated_days_max": 5.0,
            "reference_date": "2026-08-14",
        },
    )
    assert bad_hol.status_code == 422

    # Tolak override tanpa alasan -> 422 (D21)
    bad_override = client.post(
        f"/api/v1/projects/{pid}/spk/tickets/{t1['id']}/finalize",
        headers=pm_h,
        json={
            "verified_urgency": 4,
            "final_deadline": "2026-08-18",
            "estimated_days_max": 5.0,
            "reference_date": "2026-08-14",
            "final_priority_override": "high",
        },
    )
    assert bad_override.status_code == 422

    # Finalisasi T1 (ref Jumat 2026-08-14 -> Selasa 2026-08-18 = 1 hari kerja karena 17 Agt libur)
    fin1 = client.post(
        f"/api/v1/projects/{pid}/spk/tickets/{t1['id']}/finalize",
        headers=pm_h,
        json={
            "verified_urgency": 4,
            "final_deadline": "2026-08-18",
            "estimated_days_min": 3.0,
            "estimated_days_max": 5.0,
            "reference_date": "2026-08-14",
            "final_priority_override": "high",
            "override_reason": "Tiket pertama di antrean namun berdampak kritis di produksi",
        },
    )
    assert fin1.status_code == 201
    fin1_data = fin1.json()
    assert fin1_data["workdays_to_deadline"] == 1
    assert fin1_data["queue_size"] == 1
    assert fin1_data["topsis_score"] == pytest.approx(0.5)
    assert fin1_data["recommended_priority"] == "medium"
    assert fin1_data["final_priority"] == "high"

    # D24 & D29: Finalisasi ulang ditolak 409, ubah urgensi/deadline ditolak 409
    assert (
        client.post(
            f"/api/v1/projects/{pid}/spk/tickets/{t1['id']}/finalize",
            headers=pm_h,
            json={
                "verified_urgency": 2,
                "final_deadline": "2026-08-20",
                "estimated_days_max": 2.0,
                "reference_date": "2026-08-14",
            },
        ).status_code
        == 409
    )
    assert (
        client.patch(
            f"/api/v1/projects/{pid}/tickets/{t1['id']}",
            headers=pm_h,
            json={"verified_urgency": 1},
        ).status_code
        == 409
    )

    # Finalisasi T2 (ref 14 Agt -> Kamis 20 Agt = 3 hari kerja: 18, 19, 20)
    fin2 = client.post(
        f"/api/v1/projects/{pid}/spk/tickets/{t2['id']}/finalize",
        headers=res_h,
        json={
            "verified_urgency": 3,
            "final_deadline": "2026-08-20",
            "estimated_days_min": 2.0,
            "estimated_days_max": 3.0,
            "reference_date": "2026-08-14",
        },
    )
    assert fin2.status_code == 201
    assert fin2.json()["workdays_to_deadline"] == 3
    assert fin2.json()["queue_size"] == 2

    # Finalisasi T3 (ref 14 Agt -> Selasa 25 Agt = 6 hari kerja: 18,19,20,21,24,25)
    fin3 = client.post(
        f"/api/v1/projects/{pid}/spk/tickets/{t3['id']}/finalize",
        headers=pm_h,
        json={
            "verified_urgency": 1,
            "final_deadline": "2026-08-25",
            "estimated_days_max": 1.0,
            "reference_date": "2026-08-14",
        },
    )
    assert fin3.status_code == 201
    assert fin3.json()["workdays_to_deadline"] == 6
    assert fin3.json()["queue_size"] == 3
    assert fin3.json()["recommended_priority"] == "low"

    # Cek visibilitas snapshot decision: Requester A boleh lihat miliknya, Requester B ditolak 403
    assert (
        client.get(
            f"/api/v1/projects/{pid}/spk/tickets/{t1['id']}/decision",
            headers=req_a_h,
        ).status_code
        == 200
    )
    assert (
        client.get(
            f"/api/v1/projects/{pid}/spk/tickets/{t1['id']}/decision",
            headers=req_b_h,
        ).status_code
        == 403
    )

    # GET /spk/ranking?as_of_date=2026-08-14 harus cocok 100% dengan hitungan manual 3 tiket di atas!
    rank_res = client.get(
        f"/api/v1/projects/{pid}/spk/ranking?as_of_date=2026-08-14",
        headers=res_h,
    )
    assert rank_res.status_code == 200
    rank_data = rank_res.json()
    assert rank_data["ranked_count"] == 3
    assert rank_data["skipped_incomplete_ticket_codes"] == [t_incomplete["ticket_code"]]
    assert [i["ticket_code"] for i in rank_data["items"]] == [
        t1["ticket_code"],
        t2["ticket_code"],
        t3["ticket_code"],
    ]
    assert rank_data["items"][0]["score"] == pytest.approx(1.0)
    assert rank_data["items"][2]["score"] == pytest.approx(0.0)

    # Requester tidak boleh akses ranking seluruh antrean project (D09)
    assert (
        client.get(f"/api/v1/projects/{pid}/spk/ranking", headers=req_a_h).status_code
        == 403
    )

    # POST /spk/simulate harus menghasilkan skor yang identik dengan /spk/ranking!
    sim_res = client.post(
        f"/api/v1/projects/{pid}/spk/simulate",
        headers=pm_h,
        json={
            "reference_date": "2026-08-14",
            "tickets": [
                {"ticket_code": "SIM-1", "urgency": 4, "final_deadline": "2026-08-18", "max_estimated_days": 5},
                {"ticket_code": "SIM-2", "urgency": 3, "final_deadline": "2026-08-20", "max_estimated_days": 3},
                {"ticket_code": "SIM-3", "urgency": 1, "final_deadline": "2026-08-25", "max_estimated_days": 1},
            ],
        },
    )
    assert sim_res.status_code == 200
    sim_data = sim_res.json()
    assert [i["score"] for i in sim_data["items"]] == pytest.approx(
        [i["score"] for i in rank_data["items"]], rel=1e-9
    )
