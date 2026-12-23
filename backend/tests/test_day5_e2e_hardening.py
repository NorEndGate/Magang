from pathlib import Path

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app import config as app_config
from app.scripts.seed_demo import DEMO_PASSWORD, seed_demo_data
from tests.conftest import auth_headers


VALID_PNG_BYTES = (
    b"\x89PNG\r\n\x1a\n"
    b"\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01\x08\x02\x00\x00\x00\x90wS\xde"
    b"\x00\x00\x00\x0cIDATx\x9cc`\x00\x00\x00\x02\x00\x01H\xaf\xa4q"
    b"\x00\x00\x00\x00IEND\xaeB`\x82"
)


def test_standardized_error_responses(client: TestClient, seeded_pm) -> None:
    # 401 UNAUTHORIZED
    unauth = client.get("/api/v1/projects")
    assert unauth.status_code == 401
    assert unauth.json()["error_code"] == "UNAUTHORIZED"
    assert "detail" in unauth.json()

    pm_h = auth_headers(client, "pm@axioma.local", "AxiomaPM123!")

    # 404 NOT_FOUND
    not_found = client.get("/api/v1/projects/99999", headers=pm_h)
    assert not_found.status_code == 404
    assert not_found.json()["error_code"] == "NOT_FOUND"
    assert "detail" in not_found.json()

    # 422 VALIDATION_ERROR dengan list `errors`
    invalid = client.post(
        "/api/v1/projects",
        headers=pm_h,
        json={"code": "!", "name": "A"},
    )
    assert invalid.status_code == 422
    body = invalid.json()
    assert body["error_code"] == "VALIDATION_ERROR"
    assert isinstance(body["errors"], list) and len(body["errors"]) >= 1
    assert "field" in body["errors"][0] and "message" in body["errors"][0]


def test_seed_demo_idempotency_and_multiproject_access(
    client: TestClient,
    db_session: Session,
) -> None:
    # Jalankan seeder 2x -> harus idempotent tanpa duplikasi (D37)
    res1 = seed_demo_data(db_session)
    res2 = seed_demo_data(db_session)
    assert res1 == res2

    pm_h = auth_headers(client, "pm@axioma.local", "AxiomaPM123!")
    lead_iot_h = auth_headers(client, "lead.iot@axioma.local", DEMO_PASSWORD)
    req_a_h = auth_headers(client, "requester.a@axioma.local", DEMO_PASSWORD)
    req_b_h = auth_headers(client, "requester.b@axioma.local", DEMO_PASSWORD)

    projects = client.get("/api/v1/projects", headers=pm_h).json()
    assert len(projects) == 3
    by_code = {p["code"]: p for p in projects}
    assert set(by_code) == {"IOT-MON", "CCTV-AI", "ERP-WH"}

    iot_id = by_code["IOT-MON"]["id"]
    cctv_id = by_code["CCTV-AI"]["id"]
    erp_id = by_code["ERP-WH"]["id"]

    # Verifikasi isolasi project: req_a hanya anggota IOT-MON & CCTV-AI, ditolak di ERP-WH
    assert client.get(f"/api/v1/projects/{erp_id}", headers=req_a_h).status_code == 403
    assert client.get(f"/api/v1/projects/{erp_id}", headers=req_a_h).json()["error_code"] == "FORBIDDEN"

    # Verifikasi isolasi Requester di IOT-MON: req_a hanya melihat 2 tiketnya, req_b hanya 1 tiketnya
    req_a_iot_tickets = client.get(f"/api/v1/projects/{iot_id}/tickets", headers=req_a_h).json()
    req_b_iot_tickets = client.get(f"/api/v1/projects/{iot_id}/tickets", headers=req_b_h).json()
    assert len(req_a_iot_tickets) == 2
    assert len(req_b_iot_tickets) == 1

    # Verifikasi TOPSIS ranking aktif di IOT-MON (2 tiket aktif: in_progress & pending)
    ranking = client.get(
        f"/api/v1/projects/{iot_id}/spk/ranking?as_of_date=2026-08-14",
        headers=lead_iot_h,
    )
    assert ranking.status_code == 200
    assert ranking.json()["ranked_count"] == 2
    assert ranking.json()["items"][0]["ticket_code"] == "IOT-MON-0001"

    # Verifikasi konteks AI terisolasi per project
    ai_ctx = client.get(f"/api/v1/projects/{cctv_id}/ai-context", headers=lead_iot_h)
    assert ai_ctx.status_code == 200
    assert ai_ctx.json()["project_code"] == "CCTV-AI"
    assert any(c["name"] == "Kamera IP RTSP" for c in ai_ctx.json()["components"])

    # Verifikasi dashboard global PM mencakup seluruh 5 tiket demo
    pm_dash = client.get("/api/v1/dashboard/summary?as_of_date=2026-08-14", headers=pm_h).json()
    assert pm_dash["total_tickets"] == 5
    assert pm_dash["by_status"]["in_progress"] == 2
    assert pm_dash["by_status"]["pending"] == 1
    assert pm_dash["by_status"]["resolved"] == 1
    assert pm_dash["by_status"]["closed"] == 1


def test_full_end_to_end_critical_workflow_d70(
    client: TestClient,
    db_session: Session,
    tmp_path: Path,
) -> None:
    """Skenario kritis end-to-end lintas aktor: Create -> Upload -> AI -> SPK -> Assign -> Resolve -> Close -> Dashboard."""
    original_uploads_dir = app_config.settings.uploads_dir
    app_config.settings.uploads_dir = str(tmp_path / "uploads_e2e")
    try:
        seed_demo_data(db_session)

        pm_h = auth_headers(client, "pm@axioma.local", "AxiomaPM123!")
        lead_h = auth_headers(client, "lead.iot@axioma.local", DEMO_PASSWORD)
        res_a_h = auth_headers(client, "resolver.a@axioma.local", DEMO_PASSWORD)
        req_a_h = auth_headers(client, "requester.a@axioma.local", DEMO_PASSWORD)

        projects = {p["code"]: p for p in client.get("/api/v1/projects", headers=pm_h).json()}
        iot_id = projects["IOT-MON"]["id"]
        iot_detail = client.get(f"/api/v1/projects/{iot_id}", headers=pm_h).json()
        res_a_id = next(
            m["user_id"]
            for m in client.get(f"/api/v1/projects/{iot_id}/members", headers=pm_h).json()
            if m["user_email"] == "resolver.a@axioma.local"
        )

        # 1. Requester buat tiket baru + unggah bukti gambar PNG
        t_res = client.post(
            f"/api/v1/projects/{iot_id}/tickets",
            headers=req_a_h,
            json={
                "title": "Dashboard gagal menampilkan alarm suhu tinggi",
                "description": "Saat suhu > 8C, bunyi alarm di web tidak aktif padahal nilai berubah merah.",
                "impacted_people": "Operator Shift Malam",
                "impacted_component_text": "Dashboard Web",
                "proposed_deadline": "2026-08-19",
            },
        )
        assert t_res.status_code == 201
        tid = t_res.json()["id"]

        att_res = client.post(
            f"/api/v1/projects/{iot_id}/tickets/{tid}/attachments",
            headers=req_a_h,
            files={"file": ("alarm_ui.png", VALID_PNG_BYTES, "image/png")},
        )
        assert att_res.status_code == 201

        # 2. AI fallback unavailable saat belum aktif -> lalu ingest output AI valid -> diverifikasi Resolver
        ai_fallback = client.post(
            f"/api/v1/projects/{iot_id}/tickets/{tid}/ai-analysis/run",
            headers=req_a_h,
        )
        assert ai_fallback.status_code == 201
        assert ai_fallback.json()["status"] == "unavailable"

        ai_ing = client.post(
            f"/api/v1/projects/{iot_id}/tickets/{tid}/ai-analysis/ingest",
            headers=pm_h,
            json={
                "provider_name": "e2e_ai",
                "output": {
                    "suggested_category_name": "Software",
                    "suggested_component_name": "Dashboard Web",
                    "summary": "Notifikasi audio alarm suhu tinggi tidak aktif di Dashboard Web.",
                    "clarification_questions": ["Browser apa yang digunakan operator?"],
                    "suggested_urgency": 4,
                    "estimated_days_min": 1.0,
                    "estimated_days_max": 2.0,
                    "estimation_rationale": "Bug frontend/websocket handler alarm.",
                    "estimation_uncertainty": "Perlu cek izin autoplay audio browser.",
                },
            },
        )
        assert ai_ing.status_code == 201
        assert ai_ing.json()["status"] == "success"
        aid = ai_ing.json()["id"]

        rev_ai = client.post(
            f"/api/v1/projects/{iot_id}/tickets/{tid}/ai-analysis/{aid}/review",
            headers=lead_h,
            json={"review_note": "Rekomendasi AI akurat"},
        )
        assert rev_ai.status_code == 200
        assert rev_ai.json()["is_reviewed"] is True

        # 3. PM finalisasi SPK TOPSIS (mengunci urgensi & deadline final)
        sw_cat_id = next(c["id"] for c in iot_detail["categories"] if c["name"] == "Software")
        fin = client.post(
            f"/api/v1/projects/{iot_id}/spk/tickets/{tid}/finalize",
            headers=pm_h,
            json={
                "verified_urgency": 4,
                "final_deadline": "2026-08-19",
                "estimated_days_min": 1.0,
                "estimated_days_max": 2.0,
                "category_id": sw_cat_id,
                "reference_date": "2026-08-14",
            },
        )
        assert fin.status_code == 201
        assert fin.json()["workdays_to_deadline"] == 2  # 18 & 19 Agt (17 Agt libur)

        # 4. Lead Resolver assign ke Resolver A
        assign = client.post(
            f"/api/v1/projects/{iot_id}/tickets/{tid}/assign",
            headers=lead_h,
            json={"resolver_id": res_a_id, "note": "Prioritas tinggi shift malam"},
        )
        assert assign.status_code == 200

        # 5. Resolver A kerjakan -> komentar -> pending -> lanjut -> resolved
        assert (
            client.post(
                f"/api/v1/projects/{iot_id}/tickets/{tid}/status",
                headers=res_a_h,
                json={"to_status": "in_progress", "note": "Cek event audio dashboard"},
            ).status_code
            == 200
        )
        assert (
            client.post(
                f"/api/v1/projects/{iot_id}/tickets/{tid}/comments",
                headers=lead_h,
                json={"body": "Cek juga WebSocket reconnect setelah idle."},
            ).status_code
            == 201
        )
        assert (
            client.post(
                f"/api/v1/projects/{iot_id}/tickets/{tid}/status",
                headers=res_a_h,
                json={"to_status": "pending", "note": "Menunggu konfirmasi browser operator"},
            ).status_code
            == 200
        )
        assert (
            client.post(
                f"/api/v1/projects/{iot_id}/tickets/{tid}/status",
                headers=res_a_h,
                json={"to_status": "in_progress", "note": "Operator konfirmasi Chrome 128"},
            ).status_code
            == 200
        )
        assert (
            client.post(
                f"/api/v1/projects/{iot_id}/tickets/{tid}/status",
                headers=res_a_h,
                json={
                    "to_status": "resolved",
                    "resolution_note": "Menambahkan fallback visual banner + audio unlock gesture.",
                },
            ).status_code
            == 200
        )

        # 6. PM verifikasi & tutup tiket
        closed = client.post(
            f"/api/v1/projects/{iot_id}/tickets/{tid}/status",
            headers=pm_h,
            json={"to_status": "closed", "note": "Sudah diuji bersama operator"},
        )
        assert closed.status_code == 200
        assert closed.json()["status"] == "closed"
        assert closed.json()["is_locked"] is True
        assert len(closed.json()["status_histories"]) == 6

        # 7. Dashboard konsisten dengan database
        dash = client.get(
            f"/api/v1/projects/{iot_id}/dashboard?as_of_date=2026-08-14",
            headers=pm_h,
        ).json()
        assert dash["total_tickets"] == 4
        assert dash["by_status"]["closed"] == 1
        assert dash["resolution_metrics"]["resolved_count"] == 2
    finally:
        app_config.settings.uploads_dir = original_uploads_dir
