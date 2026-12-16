from pathlib import Path

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app import config as app_config
from app.models.ticket import Ticket
from tests.conftest import auth_headers


VALID_PNG_BYTES = (
    b"\x89PNG\r\n\x1a\n"
    b"\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01\x08\x02\x00\x00\x00\x90wS\xde"
    b"\x00\x00\x00\x0cIDATx\x9cc`\x00\x00\x00\x02\x00\x01H\xaf\xa4q"
    b"\x00\x00\x00\x00IEND\xaeB`\x82"
)


def _setup_project_team(client: TestClient) -> dict[str, object]:
    pm_headers = auth_headers(client, "pm@axioma.local", "AxiomaPM123!")

    def make_user(email: str, name: str) -> dict:
        res = client.post(
            "/api/v1/users",
            headers=pm_headers,
            json={"email": email, "full_name": name, "password": "UserPass123!"},
        )
        assert res.status_code == 201
        return res.json()

    req_a = make_user("req_a@axioma.local", "Requester A")
    req_b = make_user("req_b@axioma.local", "Requester B")
    lead = make_user("lead@axioma.local", "Lead Resolver")
    res_1 = make_user("res1@axioma.local", "Resolver 1")
    res_2 = make_user("res2@axioma.local", "Resolver 2")

    proj = client.post(
        "/api/v1/projects",
        headers=pm_headers,
        json={
            "code": "IOT",
            "name": "IoT Telemetry",
            "description": "Proyek sensor industri",
            "ai_context": "Sensor suhu dan dashboard web.",
        },
    ).json()
    pid = proj["id"]

    # Tambah komponen
    comp = client.post(
        f"/api/v1/projects/{pid}/components",
        headers=pm_headers,
        json={"name": "Sensor Suhu", "description": "Node lapangan"},
    ).json()

    # Tambah anggota project
    for uid, role, is_lead in [
        (req_a["id"], "requester", False),
        (req_b["id"], "requester", False),
        (lead["id"], "resolver", True),
        (res_1["id"], "resolver", False),
        (res_2["id"], "resolver", False),
    ]:
        r = client.post(
            f"/api/v1/projects/{pid}/members",
            headers=pm_headers,
            json={"user_id": uid, "role": role, "is_lead_resolver": is_lead},
        )
        assert r.status_code == 201

    # Daftarkan 1 hari libur nasional (Senin 2026-08-17)
    client.post(
        "/api/v1/holidays",
        headers=pm_headers,
        json={"holiday_date": "2026-08-17", "name": "HUT RI"},
    )

    return {
        "project": proj,
        "component": comp,
        "pm_headers": pm_headers,
        "req_a": req_a,
        "req_a_headers": auth_headers(client, "req_a@axioma.local", "UserPass123!"),
        "req_b": req_b,
        "req_b_headers": auth_headers(client, "req_b@axioma.local", "UserPass123!"),
        "lead": lead,
        "lead_headers": auth_headers(client, "lead@axioma.local", "UserPass123!"),
        "res_1": res_1,
        "res_1_headers": auth_headers(client, "res1@axioma.local", "UserPass123!"),
        "res_2": res_2,
        "res_2_headers": auth_headers(client, "res2@axioma.local", "UserPass123!"),
    }


def test_ticket_creation_visibility_and_filtering(
    client: TestClient,
    seeded_pm,
) -> None:
    ctx = _setup_project_team(client)
    pid = ctx["project"]["id"]
    cat_id = ctx["project"]["categories"][0]["id"]
    comp_id = ctx["component"]["id"]

    # Requester A membuat tiket
    create_res = client.post(
        f"/api/v1/projects/{pid}/tickets",
        headers=ctx["req_a_headers"],
        json={
            "title": "Sensor suhu tidak mengirim data ke dashboard",
            "description": "Sejak pagi nilai suhu berhenti di 25C dan grafik tidak berubah.",
            "impacted_people": "Tim Monitoring Gudang (4 orang)",
            "impacted_component_text": "Sensor Suhu Node-02 & Dashboard",
            "steps_tried": "Sudah restart gateway sekali",
            "proposed_deadline": "2026-08-20",
            "category_id": cat_id,
            "component_id": comp_id,
        },
    )
    assert create_res.status_code == 201
    ticket = create_res.json()
    assert ticket["ticket_code"] == "IOT-0001"
    assert ticket["status"] == "open"
    assert len(ticket["status_histories"]) == 1
    assert ticket["status_histories"][0]["to_status"] == "open"

    # D09: Requester B tidak melihat tiket Requester A & ditolak 403 saat akses detail
    assert client.get(f"/api/v1/projects/{pid}/tickets", headers=ctx["req_b_headers"]).json() == []
    assert (
        client.get(
            f"/api/v1/projects/{pid}/tickets/{ticket['id']}",
            headers=ctx["req_b_headers"],
        ).status_code
        == 403
    )

    # D08: Resolver & PM melihat semua tiket project
    res_list = client.get(
        f"/api/v1/projects/{pid}/tickets?search=IOT-0001&status=open",
        headers=ctx["res_1_headers"],
    )
    assert res_list.status_code == 200
    assert len(res_list.json()) == 1
    assert res_list.json()[0]["ticket_code"] == "IOT-0001"


def test_assignment_deadline_validation_and_full_status_lifecycle(
    client: TestClient,
    db_session: Session,
    seeded_pm,
) -> None:
    ctx = _setup_project_team(client)
    pid = ctx["project"]["id"]

    ticket = client.post(
        f"/api/v1/projects/{pid}/tickets",
        headers=ctx["req_a_headers"],
        json={
            "title": "Data GPS terlambat 15 menit",
            "description": "Koordinat kendaraan terlambat muncul di peta live.",
            "impacted_people": "Tim Logistik",
            "impacted_component_text": "Modul GPS & API Ingest",
        },
    ).json()
    tid = ticket["id"]

    # Resolver biasa tidak boleh assign (D02, D07)
    assert (
        client.post(
            f"/api/v1/projects/{pid}/tickets/{tid}/assign",
            headers=ctx["res_1_headers"],
            json={"resolver_id": ctx["res_1"]["id"]},
        ).status_code
        == 403
    )

    # Lead Resolver tidak boleh assign ke Requester
    assert (
        client.post(
            f"/api/v1/projects/{pid}/tickets/{tid}/assign",
            headers=ctx["lead_headers"],
            json={"resolver_id": ctx["req_a"]["id"]},
        ).status_code
        == 400
    )

    # Lead Resolver menugaskan Resolver 1, lalu reassign ke Resolver 2 (D10: 1 aktif)
    assign1 = client.post(
        f"/api/v1/projects/{pid}/tickets/{tid}/assign",
        headers=ctx["lead_headers"],
        json={"resolver_id": ctx["res_1"]["id"], "note": "Penugasan awal"},
    )
    assert assign1.status_code == 200
    assert assign1.json()["assigned_resolver"]["id"] == ctx["res_1"]["id"]

    assign2 = client.post(
        f"/api/v1/projects/{pid}/tickets/{tid}/assign",
        headers=ctx["lead_headers"],
        json={"resolver_id": ctx["res_2"]["id"], "note": "Dialihkan ke Resolver 2"},
    )
    assert assign2.status_code == 200
    assignments = assign2.json()["assignments"]
    assert len(assignments) == 2
    assert assignments[0]["is_active"] is False
    assert assignments[1]["is_active"] is True

    # D20: Tidak boleh masuk In Progress sebelum final_deadline ditetapkan
    no_deadline = client.post(
        f"/api/v1/projects/{pid}/tickets/{tid}/status",
        headers=ctx["res_2_headers"],
        json={"to_status": "in_progress"},
    )
    assert no_deadline.status_code == 400

    # D43: Tolak final_deadline di akhir pekan (Sabtu 2026-08-15) & hari libur (2026-08-17)
    assert (
        client.patch(
            f"/api/v1/projects/{pid}/tickets/{tid}",
            headers=ctx["pm_headers"],
            json={"final_deadline": "2026-08-15"},
        ).status_code
        == 422
    )
    assert (
        client.patch(
            f"/api/v1/projects/{pid}/tickets/{tid}",
            headers=ctx["pm_headers"],
            json={"final_deadline": "2026-08-17"},
        ).status_code
        == 422
    )

    # Set final_deadline hari kerja valid (Selasa 2026-08-18) + urgensi + estimasi
    rev = client.patch(
        f"/api/v1/projects/{pid}/tickets/{tid}",
        headers=ctx["pm_headers"],
        json={
            "verified_urgency": 3,
            "estimated_days_min": 1.0,
            "estimated_days_max": 3.0,
            "final_deadline": "2026-08-18",
            "final_priority": "high",
        },
    )
    assert rev.status_code == 200

    # D08: Resolver 1 (bukan yang ditugaskan) tidak boleh ubah status
    assert (
        client.post(
            f"/api/v1/projects/{pid}/tickets/{tid}/status",
            headers=ctx["res_1_headers"],
            json={"to_status": "in_progress"},
        ).status_code
        == 403
    )

    # Resolver 2 memulai penanganan -> Pending -> In Progress -> Resolved
    assert (
        client.post(
            f"/api/v1/projects/{pid}/tickets/{tid}/status",
            headers=ctx["res_2_headers"],
            json={"to_status": "in_progress", "note": "Mulai investigasi log"},
        ).status_code
        == 200
    )
    # Pending wajib note
    assert (
        client.post(
            f"/api/v1/projects/{pid}/tickets/{tid}/status",
            headers=ctx["res_2_headers"],
            json={"to_status": "pending"},
        ).status_code
        == 400
    )
    assert (
        client.post(
            f"/api/v1/projects/{pid}/tickets/{tid}/status",
            headers=ctx["res_2_headers"],
            json={"to_status": "pending", "note": "Menunggu akses server GPS"},
        ).status_code
        == 200
    )
    assert (
        client.post(
            f"/api/v1/projects/{pid}/tickets/{tid}/status",
            headers=ctx["res_2_headers"],
            json={"to_status": "in_progress", "note": "Akses diperoleh"},
        ).status_code
        == 200
    )
    # Resolved wajib resolution_note
    assert (
        client.post(
            f"/api/v1/projects/{pid}/tickets/{tid}/status",
            headers=ctx["res_2_headers"],
            json={"to_status": "resolved"},
        ).status_code
        == 400
    )
    assert (
        client.post(
            f"/api/v1/projects/{pid}/tickets/{tid}/status",
            headers=ctx["res_2_headers"],
            json={
                "to_status": "resolved",
                "resolution_note": "Queue broker dibersihkan dan worker ditambah",
            },
        ).status_code
        == 200
    )

    # D11: Resolver tidak boleh menutup tiket sendiri
    assert (
        client.post(
            f"/api/v1/projects/{pid}/tickets/{tid}/status",
            headers=ctx["res_2_headers"],
            json={"to_status": "closed"},
        ).status_code
        == 403
    )

    # PM reopen -> Resolver resolve ulang -> PM close
    assert (
        client.post(
            f"/api/v1/projects/{pid}/tickets/{tid}/status",
            headers=ctx["pm_headers"],
            json={"to_status": "in_progress", "note": "Delay masih terjadi di cabang B"},
        ).status_code
        == 200
    )
    assert (
        client.post(
            f"/api/v1/projects/{pid}/tickets/{tid}/status",
            headers=ctx["res_2_headers"],
            json={
                "to_status": "resolved",
                "resolution_note": "Konfigurasi retry cabang B diperbaiki",
            },
        ).status_code
        == 200
    )

    # Uji D29: jika is_locked=True, urgensi & deadline final terkunci (409)
    db_ticket = db_session.get(Ticket, tid)
    assert db_ticket is not None
    db_ticket.is_locked = True
    db_session.commit()

    assert (
        client.patch(
            f"/api/v1/projects/{pid}/tickets/{tid}",
            headers=ctx["pm_headers"],
            json={"verified_urgency": 1},
        ).status_code
        == 409
    )
    assert (
        client.patch(
            f"/api/v1/projects/{pid}/tickets/{tid}",
            headers=ctx["pm_headers"],
            json={"final_deadline": "2026-08-19"},
        ).status_code
        == 409
    )

    closed = client.post(
        f"/api/v1/projects/{pid}/tickets/{tid}/status",
        headers=ctx["pm_headers"],
        json={"to_status": "closed", "note": "Terverifikasi lancar"},
    )
    assert closed.status_code == 200
    closed_data = closed.json()
    assert closed_data["status"] == "closed"
    assert closed_data["closed_at"] is not None
    assert len(closed_data["status_histories"]) == 8


def test_comments_and_secure_image_attachments(
    client: TestClient,
    seeded_pm,
    tmp_path: Path,
) -> None:
    original_uploads_dir = app_config.settings.uploads_dir
    app_config.settings.uploads_dir = str(tmp_path / "uploads")
    try:
        ctx = _setup_project_team(client)
        pid = ctx["project"]["id"]

        ticket = client.post(
            f"/api/v1/projects/{pid}/tickets",
            headers=ctx["req_a_headers"],
            json={
                "title": "Layar HMI blank putih setelah update",
                "description": "Setelah restart perangkat, layar HMI hanya menampilkan putih.",
                "impacted_people": "Operator Lini 1",
                "impacted_component_text": "Panel HMI",
            },
        ).json()
        tid = ticket["id"]

        # Kolaborasi komentar: Resolver lain di project boleh komentar (D10)
        c1 = client.post(
            f"/api/v1/projects/{pid}/tickets/{tid}/comments",
            headers=ctx["res_1_headers"],
            json={"body": "Coba cek kabel HDMI dan log boot di SD card."},
        )
        assert c1.status_code == 201
        assert len(
            client.get(
                f"/api/v1/projects/{pid}/tickets/{tid}/comments",
                headers=ctx["req_a_headers"],
            ).json()
        ) == 1

        # Upload file bukan gambar ditolak (415)
        bad_mime = client.post(
            f"/api/v1/projects/{pid}/tickets/{tid}/attachments",
            headers=ctx["req_a_headers"],
            files={"file": ("notes.txt", b"hello world", "text/plain")},
        )
        assert bad_mime.status_code == 415

        # Upload PNG palsu (magic bytes salah) ditolak (400)
        fake_png = client.post(
            f"/api/v1/projects/{pid}/tickets/{tid}/attachments",
            headers=ctx["req_a_headers"],
            files={"file": ("fake.png", b"not-really-png", "image/png")},
        )
        assert fake_png.status_code == 400

        # Upload PNG valid berhasil (201)
        good_png = client.post(
            f"/api/v1/projects/{pid}/tickets/{tid}/attachments",
            headers=ctx["req_a_headers"],
            files={"file": ("bukti_hmi.png", VALID_PNG_BYTES, "image/png")},
        )
        assert good_png.status_code == 201
        att = good_png.json()
        assert att["original_filename"] == "bukti_hmi.png"

        # Resolver dapat mengunduh lampiran (200), Requester B ditolak (403)
        dl_ok = client.get(att["download_url"], headers=ctx["res_1_headers"])
        assert dl_ok.status_code == 200
        assert dl_ok.content == VALID_PNG_BYTES
        assert dl_ok.headers["content-type"].startswith("image/png")

        dl_forbidden = client.get(att["download_url"], headers=ctx["req_b_headers"])
        assert dl_forbidden.status_code == 403
    finally:
        app_config.settings.uploads_dir = original_uploads_dir


def test_cancellation_immediate_and_pm_approval_flow(
    client: TestClient,
    seeded_pm,
) -> None:
    ctx = _setup_project_team(client)
    pid = ctx["project"]["id"]

    # 1. Tiket Open dibatalkan langsung oleh Requester pemilik (D06)
    t_open = client.post(
        f"/api/v1/projects/{pid}/tickets",
        headers=ctx["req_a_headers"],
        json={
            "title": "Salah input laporan duplikat",
            "description": "Laporan ini dibuat dua kali karena koneksi putus.",
            "impacted_people": "Tim Admin",
            "impacted_component_text": "Web Form",
        },
    ).json()

    cancel_now = client.post(
        f"/api/v1/projects/{pid}/tickets/{t_open['id']}/cancel",
        headers=ctx["req_a_headers"],
        json={"reason": "Tiket duplikat, sudah ada tiket sebelumnya"},
    )
    assert cancel_now.status_code == 200
    assert cancel_now.json()["action"] == "cancelled_immediately"
    assert cancel_now.json()["ticket_status"] == "cancelled"

    # 2. Tiket In Progress -> permintaan pembatalan aktif tanpa ubah status (D12)
    t_prog = client.post(
        f"/api/v1/projects/{pid}/tickets",
        headers=ctx["req_a_headers"],
        json={
            "title": "Printer barcode macet di gudang",
            "description": "Label tidak tercetak saat scan barang masuk.",
            "impacted_people": "Tim Gudang",
            "impacted_component_text": "Printer Zebra",
        },
    ).json()
    tid = t_prog["id"]

    client.post(
        f"/api/v1/projects/{pid}/tickets/{tid}/assign",
        headers=ctx["lead_headers"],
        json={"resolver_id": ctx["res_1"]["id"]},
    )
    client.patch(
        f"/api/v1/projects/{pid}/tickets/{tid}",
        headers=ctx["pm_headers"],
        json={"final_deadline": "2026-08-19"},
    )
    client.post(
        f"/api/v1/projects/{pid}/tickets/{tid}/status",
        headers=ctx["res_1_headers"],
        json={"to_status": "in_progress"},
    )

    # Ajukan pembatalan pertama -> status tetap in_progress, flag aktif
    req1 = client.post(
        f"/api/v1/projects/{pid}/tickets/{tid}/cancel",
        headers=ctx["req_a_headers"],
        json={"reason": "Printer ternyata hanya kehabisan kertas"},
    )
    assert req1.status_code == 200
    assert req1.json()["action"] == "cancellation_requested"
    assert req1.json()["ticket_status"] == "in_progress"
    assert req1.json()["has_pending_cancellation"] is True
    req1_id = req1.json()["cancellation_request"]["id"]

    # Non-PM tidak boleh review pembatalan
    assert (
        client.post(
            f"/api/v1/projects/{pid}/tickets/{tid}/cancellation-requests/{req1_id}/review",
            headers=ctx["lead_headers"],
            json={"decision": "approved"},
        ).status_code
        == 403
    )

    # PM menolak pembatalan -> tiket tetap in_progress, flag mati
    rej = client.post(
        f"/api/v1/projects/{pid}/tickets/{tid}/cancellation-requests/{req1_id}/review",
        headers=ctx["pm_headers"],
        json={"decision": "rejected", "review_note": "Tetap cek roller printer dulu"},
    )
    assert rej.status_code == 200
    assert rej.json()["status"] == "in_progress"
    assert rej.json()["has_pending_cancellation"] is False

    # Ajukan ulang -> PM setujui -> tiket menjadi cancelled
    req2 = client.post(
        f"/api/v1/projects/{pid}/tickets/{tid}/cancel",
        headers=ctx["req_a_headers"],
        json={"reason": "Printer cadangan sudah dipakai dan unit lama dipensiunkan"},
    ).json()
    req2_id = req2["cancellation_request"]["id"]

    app_res = client.post(
        f"/api/v1/projects/{pid}/tickets/{tid}/cancellation-requests/{req2_id}/review",
        headers=ctx["pm_headers"],
        json={"decision": "approved", "review_note": "Disetujui PM"},
    )
    assert app_res.status_code == 200
    assert app_res.json()["status"] == "cancelled"
    assert app_res.json()["has_pending_cancellation"] is False
