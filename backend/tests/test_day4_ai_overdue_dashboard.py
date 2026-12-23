from typing import Any

from fastapi.testclient import TestClient

from app.services.ai_adapter import (
    AiProviderCallError,
    BaseAiProvider,
    redact_sensitive_text,
    register_ai_provider,
)
from tests.conftest import auth_headers


class _FailingTimeoutProvider(BaseAiProvider):
    @property
    def name(self) -> str:
        return "mock_timeout_ai"

    def analyze(self, payload: dict[str, Any]) -> dict[str, Any]:
        raise AiProviderCallError("Simulated AI timeout")


class _ValidMockProvider(BaseAiProvider):
    def __init__(self) -> None:
        self.last_payload: dict[str, Any] | None = None

    @property
    def name(self) -> str:
        return "mock_local_ai"

    def analyze(self, payload: dict[str, Any]) -> dict[str, Any]:
        self.last_payload = payload
        return {
            "suggested_category_name": "Kelistrikan Khusus",  # Tidak ada di project -> fallback Lainnya (D15)
            "suggested_component_name": "Sensor GPS",
            "summary": "Data sensor GPS tidak terkirim setelah perangkat restart.",
            "clarification_questions": [
                "Apakah indikator LED modem menyala hijau?",
                "Apakah log gateway mencatat timeout?",
            ],
            "suggested_urgency": 3,
            "estimated_days_min": 1.0,
            "estimated_days_max": 3.0,
            "estimation_rationale": "Perlu pemeriksaan jalur daya dan komunikasi serial.",
            "estimation_uncertainty": "Log perangkat belum dilampirkan.",
        }


def test_ai_redaction_fallback_validation_review_and_no_auto_category(
    client: TestClient,
    seeded_pm,
) -> None:
    # D40: Uji redaksi kredensial
    sanitized = redact_sensitive_text(
        "Gagal login dengan password=Rahasia123 dan Authorization: Bearer abc.def.ghi serta api_key: secret99"
    )
    assert "Rahasia123" not in sanitized
    assert "abc.def.ghi" not in sanitized
    assert "secret99" not in sanitized
    assert "[REDACTED]" in sanitized
    assert "[REDACTED_TOKEN]" in sanitized

    pm_h = auth_headers(client, "pm@axioma.local", "AxiomaPM123!")

    req_a = client.post(
        "/api/v1/users",
        headers=pm_h,
        json={"email": "d4_req_a@axioma.local", "full_name": "Req A", "password": "UserPass123!"},
    ).json()
    req_b = client.post(
        "/api/v1/users",
        headers=pm_h,
        json={"email": "d4_req_b@axioma.local", "full_name": "Req B", "password": "UserPass123!"},
    ).json()

    proj = client.post(
        "/api/v1/projects",
        headers=pm_h,
        json={
            "code": "AI-PRJ",
            "name": "AI Integration Project",
            "description": "Proyek uji integrasi AI",
            "ai_context": "Perangkat GPS dan gateway MQTT.",
        },
    ).json()
    pid = proj["id"]
    initial_cat_count = len(proj["categories"])

    comp = client.post(
        f"/api/v1/projects/{pid}/components",
        headers=pm_h,
        json={"name": "Sensor GPS", "description": "Modul lokasi"},
    ).json()

    client.post(f"/api/v1/projects/{pid}/members", headers=pm_h, json={"user_id": req_a["id"], "role": "requester"})
    client.post(f"/api/v1/projects/{pid}/members", headers=pm_h, json={"user_id": req_b["id"], "role": "requester"})

    req_a_h = auth_headers(client, "d4_req_a@axioma.local", "UserPass123!")
    req_b_h = auth_headers(client, "d4_req_b@axioma.local", "UserPass123!")

    # Buat tiket dengan teks yang mengandung token sensitif -> tiket tetap berhasil dibuat
    ticket = client.post(
        f"/api/v1/projects/{pid}/tickets",
        headers=req_a_h,
        json={
            "title": "Sensor GPS mati setelah restart",
            "description": "Log menunjukkan error koneksi memakai api_key=SUPERSECRET999 pada perangkat.",
            "impacted_people": "Tim Armada",
            "impacted_component_text": "Sensor GPS",
        },
    ).json()
    tid = ticket["id"]

    # 1. Default saat AI belum aktif -> fallback `unavailable` tanpa error HTTP
    res_unavail = client.post(
        f"/api/v1/projects/{pid}/tickets/{tid}/ai-analysis/run",
        headers=req_a_h,
    )
    assert res_unavail.status_code == 201
    assert res_unavail.json()["status"] == "unavailable"
    assert res_unavail.json()["attempt_number"] == 1

    # 2. Simulasi timeout AI -> fallback `failed`, attempt_number naik, tiket tidak ganda
    register_ai_provider(_FailingTimeoutProvider())
    try:
        res_timeout = client.post(
            f"/api/v1/projects/{pid}/tickets/{tid}/ai-analysis/run",
            headers=req_a_h,
        )
        assert res_timeout.status_code == 201
        assert res_timeout.json()["status"] == "failed"
        assert res_timeout.json()["attempt_number"] == 2
        assert "timeout" in res_timeout.json()["error_message"].lower()

        # 3. Simulasi output JSON tidak valid lewat /ingest -> ditolak validator & dicatat `failed`
        res_invalid = client.post(
            f"/api/v1/projects/{pid}/tickets/{tid}/ai-analysis/ingest",
            headers=pm_h,
            json={
                "provider_name": "qa_invalid_json",
                "output": {
                    "suggested_category_name": "Software",
                    "summary": "Ringkasan uji",
                    "suggested_urgency": 99,  # Invalid! harus 1..4
                    "estimated_days_min": 5.0,
                    "estimated_days_max": 2.0,  # Invalid! min > max
                    "estimation_rationale": "Uji error",
                },
            },
        )
        assert res_invalid.status_code == 201
        assert res_invalid.json()["status"] == "failed"
        assert res_invalid.json()["attempt_number"] == 3

        # 4. Simulasi provider AI sukses dengan kategori belum dikenal -> fallback ke 'Lainnya' (D15)
        mock_ok = _ValidMockProvider()
        register_ai_provider(mock_ok)
        res_ok = client.post(
            f"/api/v1/projects/{pid}/tickets/{tid}/ai-analysis/run",
            headers=req_a_h,
        )
        assert res_ok.status_code == 201
        ok_data = res_ok.json()
        assert ok_data["status"] == "success"
        assert ok_data["attempt_number"] == 4
        assert ok_data["suggested_category_name"] == "Lainnya"
        assert ok_data["suggested_new_category"] == "Kelistrikan Khusus"
        assert ok_data["suggested_component_id"] == comp["id"]
        assert ok_data["suggested_urgency"] == 3
        assert len(ok_data["clarification_questions"]) == 2

        # Pastikan payload yang dikirim ke AI menyamarkan api_key & tidak menyertakan gambar
        assert mock_ok.last_payload is not None
        assert "SUPERSECRET999" not in mock_ok.last_payload["ticket"]["description"]
        assert mock_ok.last_payload["constraints"]["attachments_included"] is False

        # Pastikan kategori project TIDAK bertambah otomatis (D15)
        cats_after = client.get(f"/api/v1/projects/{pid}/categories", headers=pm_h).json()
        assert len(cats_after) == initial_cat_count

        # Verifikasi oleh PM
        reviewed = client.post(
            f"/api/v1/projects/{pid}/tickets/{tid}/ai-analysis/{ok_data['id']}/review",
            headers=pm_h,
            json={"review_note": "Rekomendasi urgensi & durasi sudah sesuai"},
        )
        assert reviewed.status_code == 200
        assert reviewed.json()["is_reviewed"] is True
        assert reviewed.json()["reviewed_at"] is not None

        # Visibilitas: Requester A bisa lihat histori (4 percobaan), Requester B ditolak 403
        hist_a = client.get(
            f"/api/v1/projects/{pid}/tickets/{tid}/ai-analysis",
            headers=req_a_h,
        )
        assert hist_a.status_code == 200
        assert hist_a.json()["ai_available"] is True
        assert len(hist_a.json()["history"]) == 4

        assert (
            client.get(
                f"/api/v1/projects/{pid}/tickets/{tid}/ai-analysis",
                headers=req_b_h,
            ).status_code
            == 403
        )
    finally:
        register_ai_provider(None)


def test_overdue_notifications_and_role_scoped_dashboard(
    client: TestClient,
    seeded_pm,
) -> None:
    pm_h = auth_headers(client, "pm@axioma.local", "AxiomaPM123!")

    req_a = client.post(
        "/api/v1/users",
        headers=pm_h,
        json={"email": "dash_req_a@axioma.local", "full_name": "Dash Req A", "password": "UserPass123!"},
    ).json()
    req_b = client.post(
        "/api/v1/users",
        headers=pm_h,
        json={"email": "dash_req_b@axioma.local", "full_name": "Dash Req B", "password": "UserPass123!"},
    ).json()
    res_u = client.post(
        "/api/v1/users",
        headers=pm_h,
        json={"email": "dash_res@axioma.local", "full_name": "Dash Res", "password": "UserPass123!"},
    ).json()

    proj1 = client.post(
        "/api/v1/projects",
        headers=pm_h,
        json={"code": "DSH-1", "name": "Dashboard Project 1"},
    ).json()
    proj2 = client.post(
        "/api/v1/projects",
        headers=pm_h,
        json={"code": "DSH-2", "name": "Dashboard Project 2"},
    ).json()
    p1 = proj1["id"]
    p2 = proj2["id"]
    cat_hw = proj1["categories"][0]["id"]
    cat_sw = proj1["categories"][1]["id"]

    client.post(f"/api/v1/projects/{p1}/members", headers=pm_h, json={"user_id": req_a["id"], "role": "requester"})
    client.post(f"/api/v1/projects/{p1}/members", headers=pm_h, json={"user_id": req_b["id"], "role": "requester"})
    client.post(f"/api/v1/projects/{p1}/members", headers=pm_h, json={"user_id": res_u["id"], "role": "resolver"})

    req_a_h = auth_headers(client, "dash_req_a@axioma.local", "UserPass123!")
    req_b_h = auth_headers(client, "dash_req_b@axioma.local", "UserPass123!")
    res_h = auth_headers(client, "dash_res@axioma.local", "UserPass123!")

    # Tiket 1 (Proj 1, Req A): final_deadline 2026-08-18, priority medium, tetap In Progress (akan overdue tgl 19)
    t1 = client.post(
        f"/api/v1/projects/{p1}/tickets",
        headers=req_a_h,
        json={
            "title": "Tiket Overdue Uji",
            "description": "Tiket ini akan melewati deadline pada 19 Agustus.",
            "impacted_people": "Tim A",
            "impacted_component_text": "Sensor A",
            "category_id": cat_hw,
        },
    ).json()
    client.post(f"/api/v1/projects/{p1}/tickets/{t1['id']}/assign", headers=pm_h, json={"resolver_id": res_u["id"]})
    client.patch(
        f"/api/v1/projects/{p1}/tickets/{t1['id']}",
        headers=pm_h,
        json={"final_deadline": "2026-08-18", "final_priority": "medium"},
    )
    client.post(
        f"/api/v1/projects/{p1}/tickets/{t1['id']}/status",
        headers=res_h,
        json={"to_status": "in_progress"},
    )

    # Tiket 2 (Proj 1, Req B): final_deadline 2026-08-18, tetapi sudah Resolved -> TIDAK overdue
    t2 = client.post(
        f"/api/v1/projects/{p1}/tickets",
        headers=req_b_h,
        json={
            "title": "Tiket Selesai Tepat Waktu",
            "description": "Sudah diselesaikan sebelum deadline berakhir.",
            "impacted_people": "Tim B",
            "impacted_component_text": "API B",
            "category_id": cat_sw,
        },
    ).json()
    client.post(f"/api/v1/projects/{p1}/tickets/{t2['id']}/assign", headers=pm_h, json={"resolver_id": res_u["id"]})
    client.patch(
        f"/api/v1/projects/{p1}/tickets/{t2['id']}",
        headers=pm_h,
        json={"final_deadline": "2026-08-18", "final_priority": "high"},
    )
    client.post(f"/api/v1/projects/{p1}/tickets/{t2['id']}/status", headers=res_h, json={"to_status": "in_progress"})
    client.post(
        f"/api/v1/projects/{p1}/tickets/{t2['id']}/status",
        headers=res_h,
        json={"to_status": "resolved", "resolution_note": "Bug API diperbaiki"},
    )

    # Tiket 3 (Proj 2, oleh PM): untuk verifikasi isolasi dashboard lintas project
    client.post(
        f"/api/v1/projects/{p2}/tickets",
        headers=pm_h,
        json={
            "title": "Tiket Project Kedua",
            "description": "Tidak boleh terlihat oleh Resolver Project 1.",
            "impacted_people": "Tim P2",
            "impacted_component_text": "Modul P2",
        },
    )

    # 1. Evaluasi pada hari-H (2026-08-18, sebelum 23:59) -> belum overdue
    ev_same_day = client.post(
        f"/api/v1/projects/{p1}/overdue/evaluate?as_of_date=2026-08-18",
        headers=pm_h,
    ).json()
    assert ev_same_day["total_active_overdue_tickets"] == 0
    assert ev_same_day["notifications_created"] == 0

    # 2. Evaluasi sehari setelah deadline (2026-08-19) -> T1 overdue, prioritas TETAP medium (D32), notif PM dibuat
    ev_next_day = client.post(
        f"/api/v1/projects/{p1}/overdue/evaluate?as_of_date=2026-08-19",
        headers=pm_h,
    ).json()
    assert ev_next_day["newly_marked_overdue_ticket_codes"] == [t1["ticket_code"]]
    assert ev_next_day["total_active_overdue_tickets"] == 1
    assert ev_next_day["notifications_created"] == 1

    # Pastikan prioritas T1 tidak berubah otomatis (D32)
    t1_after = client.get(f"/api/v1/projects/{p1}/tickets/{t1['id']}", headers=pm_h).json()
    assert t1_after["is_overdue"] is True
    assert t1_after["final_priority"] == "medium"

    # Evaluasi ulang -> idempotent, tidak menggandakan notifikasi
    ev_repeat = client.post(
        f"/api/v1/projects/{p1}/overdue/evaluate?as_of_date=2026-08-20",
        headers=pm_h,
    ).json()
    assert ev_repeat["newly_marked_overdue_ticket_codes"] == []
    assert ev_repeat["notifications_created"] == 0

    # Cek daftar notifikasi PM & tandai dibaca
    notifs = client.get("/api/v1/notifications?unread_only=true", headers=pm_h).json()
    assert len(notifs) == 1
    assert notifs[0]["ticket_code"] == t1["ticket_code"]
    assert notifs[0]["is_read"] is False

    read_res = client.post(f"/api/v1/notifications/{notifs[0]['id']}/read", headers=pm_h)
    assert read_res.status_code == 200
    assert read_res.json()["is_read"] is True
    assert read_res.json()["read_at"] is not None
    assert client.get("/api/v1/notifications?unread_only=true", headers=pm_h).json() == []

    # 3. Dashboard sesuai scope role (D33, D34)
    # PM Global: melihat total 3 tiket (2 di P1 + 1 di P2)
    pm_dash = client.get("/api/v1/dashboard/summary?as_of_date=2026-08-19", headers=pm_h).json()
    assert pm_dash["total_tickets"] == 3
    assert pm_dash["overdue_tickets"] == 1
    assert pm_dash["by_status"]["in_progress"] == 1
    assert pm_dash["by_status"]["resolved"] == 1
    assert pm_dash["by_status"]["open"] == 1
    assert pm_dash["by_priority"]["medium"] == 1
    assert pm_dash["by_priority"]["high"] == 1
    assert pm_dash["by_priority"]["unassigned"] == 1
    assert pm_dash["resolution_metrics"]["resolved_count"] == 1
    assert pm_dash["resolution_metrics"]["average_resolution_hours"] is not None

    # Resolver (anggota P1 saja): melihat 2 tiket di P1, TIDAK melihat tiket P2
    res_dash = client.get("/api/v1/dashboard/summary?as_of_date=2026-08-19", headers=res_h).json()
    assert res_dash["total_tickets"] == 2
    assert res_dash["overdue_tickets"] == 1

    # Requester A: hanya melihat 1 tiket miliknya sendiri (bukan tiket Req B!)
    req_a_dash = client.get(
        f"/api/v1/projects/{p1}/dashboard?as_of_date=2026-08-19",
        headers=req_a_h,
    ).json()
    assert req_a_dash["scope"] == "my_tickets"
    assert req_a_dash["total_tickets"] == 1
    assert req_a_dash["overdue_tickets"] == 1

    req_b_dash = client.get(
        f"/api/v1/projects/{p1}/dashboard?as_of_date=2026-08-19",
        headers=req_b_h,
    ).json()
    assert req_b_dash["scope"] == "my_tickets"
    assert req_b_dash["total_tickets"] == 1
    assert req_b_dash["overdue_tickets"] == 0
    assert req_b_dash["resolution_metrics"]["resolved_count"] == 1
