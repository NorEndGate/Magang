from pathlib import Path

from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.scripts.seed_pm import ensure_initial_pm
from tests.conftest import auth_headers


def test_seed_pm_is_idempotent(db_session: Session) -> None:
    user1, created1 = ensure_initial_pm(
        db_session,
        email="pm@axioma.local",
        full_name="PM Utama",
        password="Password123!",
    )
    user2, created2 = ensure_initial_pm(
        db_session,
        email="pm@axioma.local",
        full_name="PM Utama",
        password="Password123!",
    )
    assert created1 is True
    assert created2 is False
    assert user1.id == user2.id
    assert user2.is_pm_admin is True


def test_auth_login_me_change_password_and_no_self_register(
    client: TestClient,
    seeded_pm,
) -> None:
    # D48: tidak ada endpoint registrasi mandiri
    register_res = client.post(
        "/api/v1/auth/register",
        json={"email": "hacker@axioma.local", "password": "Password123!"},
    )
    assert register_res.status_code == 404

    # Password salah ditolak
    bad_login = client.post(
        "/api/v1/auth/login",
        json={"email": "pm@axioma.local", "password": "WrongPassword!"},
    )
    assert bad_login.status_code == 401

    # Login valid
    login_res = client.post(
        "/api/v1/auth/login",
        json={"email": "pm@axioma.local", "password": "AxiomaPM123!"},
    )
    assert login_res.status_code == 200
    body = login_res.json()
    assert body["token_type"] == "bearer"
    assert body["user"]["email"] == "pm@axioma.local"
    assert body["user"]["is_pm_admin"] is True

    headers = {"Authorization": f"Bearer {body['access_token']}"}
    me_res = client.get("/api/v1/auth/me", headers=headers)
    assert me_res.status_code == 200
    assert me_res.json()["email"] == "pm@axioma.local"

    # Ganti password
    chg_res = client.post(
        "/api/v1/auth/change-password",
        headers=headers,
        json={
            "current_password": "AxiomaPM123!",
            "new_password": "NewAxiomaPM456!",
        },
    )
    assert chg_res.status_code == 200
    assert chg_res.json()["must_change_password"] is False

    # Password lama ditolak, password baru berhasil
    assert (
        client.post(
            "/api/v1/auth/login",
            json={"email": "pm@axioma.local", "password": "AxiomaPM123!"},
        ).status_code
        == 401
    )
    assert (
        client.post(
            "/api/v1/auth/login",
            json={"email": "pm@axioma.local", "password": "NewAxiomaPM456!"},
        ).status_code
        == 200
    )


def test_user_management_by_pm_and_safeguards(
    client: TestClient,
    seeded_pm,
) -> None:
    pm_headers = auth_headers(client, "pm@axioma.local", "AxiomaPM123!")

    # PM membuat akun baru
    create_res = client.post(
        "/api/v1/users",
        headers=pm_headers,
        json={
            "email": "budi@axioma.local",
            "full_name": "Budi Teknisi",
            "password": "BudiPassword1!",
            "is_pm_admin": False,
        },
    )
    assert create_res.status_code == 201
    budi = create_res.json()
    assert budi["must_change_password"] is True

    # Duplikat email ditolak
    dup_res = client.post(
        "/api/v1/users",
        headers=pm_headers,
        json={
            "email": "budi@axioma.local",
            "full_name": "Budi Duplikat",
            "password": "BudiPassword1!",
        },
    )
    assert dup_res.status_code == 409

    # Non-PM tidak boleh akses manajemen user
    budi_headers = auth_headers(client, "budi@axioma.local", "BudiPassword1!")
    assert client.get("/api/v1/users", headers=budi_headers).status_code == 403

    # PM tidak boleh menonaktifkan dirinya sendiri atau menurunkan PM aktif terakhir
    self_deact = client.patch(
        f"/api/v1/users/{seeded_pm.id}",
        headers=pm_headers,
        json={"is_active": False},
    )
    assert self_deact.status_code == 400

    last_pm_demote = client.patch(
        f"/api/v1/users/{seeded_pm.id}",
        headers=pm_headers,
        json={"is_pm_admin": False},
    )
    assert last_pm_demote.status_code == 400

    # Nonaktifkan Budi -> login Budi ditolak
    deact_budi = client.patch(
        f"/api/v1/users/{budi['id']}",
        headers=pm_headers,
        json={"is_active": False},
    )
    assert deact_budi.status_code == 200
    assert (
        client.post(
            "/api/v1/auth/login",
            json={"email": "budi@axioma.local", "password": "BudiPassword1!"},
        ).status_code
        == 403
    )


def test_multiproject_rbac_roles_lead_resolver_and_isolation(
    client: TestClient,
    seeded_pm,
) -> None:
    pm_headers = auth_headers(client, "pm@axioma.local", "AxiomaPM123!")

    # Buat 2 user non-PM: Siti dan Andi
    siti = client.post(
        "/api/v1/users",
        headers=pm_headers,
        json={
            "email": "siti@axioma.local",
            "full_name": "Siti MultiRole",
            "password": "SitiPassword1!",
        },
    ).json()
    andi = client.post(
        "/api/v1/users",
        headers=pm_headers,
        json={
            "email": "andi@axioma.local",
            "full_name": "Andi ProjectA Only",
            "password": "AndiPassword1!",
        },
    ).json()

    # PM buat 2 project
    proj_a = client.post(
        "/api/v1/projects",
        headers=pm_headers,
        json={
            "code": "IOT-A",
            "name": "IoT Smart Parking",
            "description": "Sistem sensor parkir otomatis",
            "ai_context": "Gateway MQTT, sensor ultrasonik, dashboard web.",
        },
    )
    assert proj_a.status_code == 201
    proj_a_data = proj_a.json()
    # Default categories (4 termasuk Lainnya) & SPK config langsung terbentuk
    assert len(proj_a_data["categories"]) == 4
    assert any(c["name"] == "Lainnya" and c["is_fallback"] for c in proj_a_data["categories"])
    assert proj_a_data["spk_configuration"]["threshold_medium"] == 0.40
    assert proj_a_data["spk_configuration"]["threshold_high"] == 0.70

    proj_b = client.post(
        "/api/v1/projects",
        headers=pm_headers,
        json={
            "code": "ERP-B",
            "name": "Warehouse ERP",
            "description": "Aplikasi stok gudang",
            "ai_context": "Backend ERP dan scanner barcode.",
        },
    ).json()

    # D01 & D02/D07: Siti jadi requester di Project A, tetapi Lead Resolver di Project B
    add_siti_a = client.post(
        f"/api/v1/projects/{proj_a_data['id']}/members",
        headers=pm_headers,
        json={"user_id": siti["id"], "role": "requester", "is_lead_resolver": False},
    )
    assert add_siti_a.status_code == 201

    # Coba jadikan requester sebagai Lead Resolver -> harus ditolak 422
    bad_lead = client.post(
        f"/api/v1/projects/{proj_b['id']}/members",
        headers=pm_headers,
        json={"user_id": siti["id"], "role": "requester", "is_lead_resolver": True},
    )
    assert bad_lead.status_code == 422

    # Jadikan Siti Lead Resolver di Project B
    add_siti_b = client.post(
        f"/api/v1/projects/{proj_b['id']}/members",
        headers=pm_headers,
        json={"user_id": siti["id"], "role": "resolver", "is_lead_resolver": True},
    )
    assert add_siti_b.status_code == 201
    assert add_siti_b.json()["is_lead_resolver"] is True

    # Andi hanya anggota Project A
    client.post(
        f"/api/v1/projects/{proj_a_data['id']}/members",
        headers=pm_headers,
        json={"user_id": andi["id"], "role": "requester"},
    )

    siti_headers = auth_headers(client, "siti@axioma.local", "SitiPassword1!")
    andi_headers = auth_headers(client, "andi@axioma.local", "AndiPassword1!")

    # Siti melihat kedua project dengan role berbeda
    siti_projects = client.get("/api/v1/projects", headers=siti_headers).json()
    roles_map = {
        p["code"]: (p["my_role"], p["my_is_lead_resolver"]) for p in siti_projects
    }
    assert roles_map == {
        "IOT-A": ("requester", False),
        "ERP-B": ("resolver", True),
    }

    # Isolasi project: Andi hanya lihat Project A, akses ke Project B ditolak 403
    andi_projects = client.get("/api/v1/projects", headers=andi_headers).json()
    assert [p["code"] for p in andi_projects] == ["IOT-A"]
    assert (
        client.get(f"/api/v1/projects/{proj_b['id']}", headers=andi_headers).status_code
        == 403
    )
    assert (
        client.get(
            f"/api/v1/projects/{proj_b['id']}/ai-context", headers=andi_headers
        ).status_code
        == 403
    )

    # Lead Resolver tidak boleh ubah konfigurasi project / SPK (hanya PM)
    assert (
        client.put(
            f"/api/v1/projects/{proj_b['id']}/spk-config",
            headers=siti_headers,
            json={
                "weight_urgency": 2,
                "weight_workdays_to_deadline": 1,
                "weight_max_estimated_days": 1,
                "threshold_medium": 0.4,
                "threshold_high": 0.7,
            },
        ).status_code
        == 403
    )

    # Ubah Siti di Project B jadi requester -> is_lead_resolver otomatis jadi False
    demote_siti = client.patch(
        f"/api/v1/projects/{proj_b['id']}/members/{siti['id']}",
        headers=pm_headers,
        json={"role": "requester"},
    )
    assert demote_siti.status_code == 200
    assert demote_siti.json()["is_lead_resolver"] is False


def test_categories_components_spk_config_ai_context_and_holidays(
    client: TestClient,
    seeded_pm,
) -> None:
    pm_headers = auth_headers(client, "pm@axioma.local", "AxiomaPM123!")

    proj = client.post(
        "/api/v1/projects",
        headers=pm_headers,
        json={
            "code": "CAM-01",
            "name": "Smart CCTV",
            "description": "Monitoring kamera lapangan",
            "ai_context": "Kamera RTSP, edge NVR, dan dashboard alert.",
        },
    ).json()
    pid = proj["id"]

    # Tambah kategori kustom + komponen
    cat_res = client.post(
        f"/api/v1/projects/{pid}/categories",
        headers=pm_headers,
        json={
            "name": "Jaringan / Konektivitas",
            "description": "Gangguan router, 4G, atau VPN",
            "default_estimated_days": 2.5,
        },
    )
    assert cat_res.status_code == 201
    custom_cat = cat_res.json()

    comp1 = client.post(
        f"/api/v1/projects/{pid}/components",
        headers=pm_headers,
        json={"name": "Kamera IP", "description": "Kamera utama"},
    ).json()
    comp2 = client.post(
        f"/api/v1/projects/{pid}/components",
        headers=pm_headers,
        json={"name": "Modem Lama", "description": "Sudah tidak dipakai"},
    ).json()

    # Nonaktifkan comp2 -> tidak boleh muncul di ai-context
    client.patch(
        f"/api/v1/projects/{pid}/components/{comp2['id']}",
        headers=pm_headers,
        json={"is_active": False},
    )

    # D15: kategori fallback 'Lainnya' tidak boleh dinonaktifkan
    fallback_cat = next(c for c in proj["categories"] if c["is_fallback"])
    disable_fb = client.patch(
        f"/api/v1/projects/{pid}/categories/{fallback_cat['id']}",
        headers=pm_headers,
        json={"is_active": False},
    )
    assert disable_fb.status_code == 400

    # AI Context hanya memuat kategori & komponen aktif project ini
    ai_ctx = client.get(f"/api/v1/projects/{pid}/ai-context", headers=pm_headers).json()
    assert ai_ctx["project_code"] == "CAM-01"
    assert [c["name"] for c in ai_ctx["components"]] == [comp1["name"]]
    assert any(
        c["name"] == custom_cat["name"] and c["default_estimated_days"] == 2.5
        for c in ai_ctx["categories"]
    )

    # Konfigurasi SPK valid & validasi error
    bad_spk_weights = client.put(
        f"/api/v1/projects/{pid}/spk-config",
        headers=pm_headers,
        json={
            "weight_urgency": 0,
            "weight_workdays_to_deadline": 0,
            "weight_max_estimated_days": 0,
            "threshold_medium": 0.4,
            "threshold_high": 0.7,
        },
    )
    assert bad_spk_weights.status_code == 422

    bad_spk_thresh = client.put(
        f"/api/v1/projects/{pid}/spk-config",
        headers=pm_headers,
        json={
            "weight_urgency": 0.5,
            "weight_workdays_to_deadline": 0.3,
            "weight_max_estimated_days": 0.2,
            "threshold_medium": 0.8,
            "threshold_high": 0.7,
        },
    )
    assert bad_spk_thresh.status_code == 422

    good_spk = client.put(
        f"/api/v1/projects/{pid}/spk-config",
        headers=pm_headers,
        json={
            "weight_urgency": 0.5,
            "weight_workdays_to_deadline": 0.3,
            "weight_max_estimated_days": 0.2,
            "threshold_medium": 0.35,
            "threshold_high": 0.75,
        },
    )
    assert good_spk.status_code == 200
    assert good_spk.json()["weight_urgency"] == 0.5
    assert good_spk.json()["threshold_high"] == 0.75

    # Kalender hari libur nasional (D28, D43)
    hol_res = client.post(
        "/api/v1/holidays",
        headers=pm_headers,
        json={
            "holiday_date": "2026-08-17",
            "name": "Hari Kemerdekaan RI",
            "description": "Libur nasional",
        },
    )
    assert hol_res.status_code == 201
    hol = hol_res.json()

    # Duplikat tanggal ditolak
    assert (
        client.post(
            "/api/v1/holidays",
            headers=pm_headers,
            json={"holiday_date": "2026-08-17", "name": "Duplikat"},
        ).status_code
        == 409
    )

    # Filter berdasarkan tahun
    list_2026 = client.get("/api/v1/holidays?year=2026", headers=pm_headers).json()
    assert len(list_2026) == 1
    assert list_2026[0]["name"] == "Hari Kemerdekaan RI"
    assert client.get("/api/v1/holidays?year=2027", headers=pm_headers).json() == []

    # Hapus hari libur
    del_res = client.delete(f"/api/v1/holidays/{hol['id']}", headers=pm_headers)
    assert del_res.status_code == 204
    assert client.get("/api/v1/holidays", headers=pm_headers).json() == []


def test_alembic_upgrade_and_downgrade(tmp_path: Path) -> None:
    backend_dir = Path(__file__).resolve().parent.parent
    db_file = tmp_path / "alembic_smoke.db"
    alembic_cfg = Config(str(backend_dir / "alembic.ini"))
    alembic_cfg.set_main_option("script_location", str(backend_dir / "alembic"))
    alembic_cfg.set_main_option("sqlalchemy.url", f"sqlite+pysqlite:///{db_file}")

    # env.py membaca settings.database_url; override sementara di modul config
    from app import config as app_config

    original_url = app_config.settings.database_url
    app_config.settings.database_url = f"sqlite+pysqlite:///{db_file}"
    try:
        command.upgrade(alembic_cfg, "head")
        command.downgrade(alembic_cfg, "base")
        command.upgrade(alembic_cfg, "head")
    finally:
        app_config.settings.database_url = original_url
