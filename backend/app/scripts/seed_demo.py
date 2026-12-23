"""Seeder data demo multi-project untuk pengujian lokal & integrasi Frontend/AI (D37, D47).

Bersifat IDEMPOTENT (aman dijalankan berulang kali tanpa menggandakan data).

Jalankan dari folder `backend`:
    python -m app.scripts.seed_demo
"""

from datetime import date, timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.security import hash_password
from app.database import SessionLocal
from app.models.mixins import utcnow
from app.models.project import (
    ProblemCategory,
    Project,
    ProjectComponent,
    ProjectMembership,
    ProjectRole,
)
from app.models.spk import Holiday, SpkConfiguration, SpkDecision
from app.models.ticket import (
    Ticket,
    TicketAssignment,
    TicketComment,
    TicketStatus,
    TicketStatusHistory,
)
from app.models.user import User
from app.schemas.spk import SpkFinalizeRequest
from app.scripts.seed_pm import ensure_initial_pm
from app.services.ai_adapter import ingest_ticket_ai_output
from app.services.project_defaults import seed_project_defaults
from app.services.spk_service import finalize_ticket_with_spk


DEMO_PASSWORD = "AxiomaDemo123!"


def _get_or_create_user(
    db: Session,
    *,
    email: str,
    full_name: str,
    password: str = DEMO_PASSWORD,
    is_pm_admin: bool = False,
) -> User:
    normalized = email.strip().lower()
    user = db.scalar(select(User).where(User.email == normalized))
    if user is None:
        user = User(
            email=normalized,
            full_name=full_name,
            password_hash=hash_password(password),
            is_pm_admin=is_pm_admin,
            is_active=True,
            must_change_password=False,
        )
        db.add(user)
        db.flush()
    return user


def _get_or_create_project(
    db: Session,
    *,
    code: str,
    name: str,
    description: str,
    ai_context: str,
    pm_user: User,
    weights: tuple[float, float, float],
    thresholds: tuple[float, float],
    extra_categories: list[tuple[str, str, float | None]],
    components: list[tuple[str, str]],
) -> Project:
    project = db.scalar(select(Project).where(Project.code == code))
    if project is None:
        project = Project(
            code=code,
            name=name,
            description=description,
            ai_context=ai_context,
            is_active=True,
            created_by_id=pm_user.id,
        )
        db.add(project)
        db.flush()
        db.add(
            ProjectMembership(
                project_id=project.id,
                user_id=pm_user.id,
                role=ProjectRole.PM.value,
                is_lead_resolver=False,
            )
        )
        seed_project_defaults(db, project)
        db.flush()

    # Konfigurasi SPK per project
    spk_cfg = db.scalar(
        select(SpkConfiguration).where(SpkConfiguration.project_id == project.id)
    )
    if spk_cfg is not None:
        spk_cfg.weight_urgency = weights[0]
        spk_cfg.weight_workdays_to_deadline = weights[1]
        spk_cfg.weight_max_estimated_days = weights[2]
        spk_cfg.threshold_medium = thresholds[0]
        spk_cfg.threshold_high = thresholds[1]

    for cat_name, cat_desc, est_days in extra_categories:
        exists = db.scalar(
            select(ProblemCategory).where(
                ProblemCategory.project_id == project.id,
                ProblemCategory.name == cat_name,
            )
        )
        if exists is None:
            db.add(
                ProblemCategory(
                    project_id=project.id,
                    name=cat_name,
                    description=cat_desc,
                    default_estimated_days=est_days,
                    is_fallback=False,
                    is_active=True,
                )
            )

    for comp_name, comp_desc in components:
        exists = db.scalar(
            select(ProjectComponent).where(
                ProjectComponent.project_id == project.id,
                ProjectComponent.name == comp_name,
            )
        )
        if exists is None:
            db.add(
                ProjectComponent(
                    project_id=project.id,
                    name=comp_name,
                    description=comp_desc,
                    is_active=True,
                )
            )
    db.flush()
    return project


def _ensure_membership(
    db: Session,
    *,
    project_id: int,
    user_id: int,
    role: ProjectRole,
    is_lead_resolver: bool = False,
) -> None:
    existing = db.scalar(
        select(ProjectMembership).where(
            ProjectMembership.project_id == project_id,
            ProjectMembership.user_id == user_id,
        )
    )
    if existing is None:
        db.add(
            ProjectMembership(
                project_id=project_id,
                user_id=user_id,
                role=role.value,
                is_lead_resolver=is_lead_resolver,
            )
        )
        db.flush()


def _ensure_holiday(
    db: Session, holiday_date: date, name: str, description: str
) -> None:
    existing = db.scalar(
        select(Holiday).where(Holiday.holiday_date == holiday_date)
    )
    if existing is None:
        db.add(
            Holiday(
                holiday_date=holiday_date,
                name=name,
                description=description,
            )
        )
        db.flush()


def _ensure_demo_ticket(
    db: Session,
    *,
    project: Project,
    ticket_code: str,
    requester: User,
    title: str,
    description: str,
    impacted_people: str,
    impacted_component_text: str,
    category_name: str,
    component_name: str,
    resolver: User | None = None,
    assigned_by: User | None = None,
    target_status: TicketStatus = TicketStatus.OPEN,
    resolution_note: str = "",
    finalize_payload: SpkFinalizeRequest | None = None,
    finalize_actor: User | None = None,
    ai_sample_output: dict | None = None,
) -> Ticket:
    existing = db.scalar(select(Ticket).where(Ticket.ticket_code == ticket_code))
    if existing is not None:
        return existing

    category = db.scalar(
        select(ProblemCategory).where(
            ProblemCategory.project_id == project.id,
            ProblemCategory.name == category_name,
        )
    )
    component = db.scalar(
        select(ProjectComponent).where(
            ProjectComponent.project_id == project.id,
            ProjectComponent.name == component_name,
        )
    )

    now = utcnow()
    ticket = Ticket(
        ticket_code=ticket_code,
        project_id=project.id,
        requester_id=requester.id,
        assigned_resolver_id=resolver.id if resolver else None,
        title=title,
        description=description,
        impacted_people=impacted_people,
        impacted_component_text=impacted_component_text,
        category_id=category.id if category else None,
        component_id=component.id if component else None,
        status=TicketStatus.OPEN.value,
    )
    db.add(ticket)
    db.flush()

    db.add(
        TicketStatusHistory(
            ticket_id=ticket.id,
            from_status=None,
            to_status=TicketStatus.OPEN.value,
            changed_by_id=requester.id,
            note="Tiket demo dibuat",
        )
    )

    if resolver is not None and assigned_by is not None:
        db.add(
            TicketAssignment(
                ticket_id=ticket.id,
                resolver_id=resolver.id,
                assigned_by_id=assigned_by.id,
                note="Penugasan awal demo",
                is_active=True,
            )
        )
        db.add(
            TicketComment(
                ticket_id=ticket.id,
                author_id=resolver.id,
                body="Tiket diterima dan sedang ditinjau tim teknis.",
            )
        )

    db.commit()

    if ai_sample_output is not None:
        ingest_ticket_ai_output(
            db,
            ticket=ticket,
            provider_name="demo_ai_fixture",
            raw_output=ai_sample_output,
            requested_by=finalize_actor or requester,
        )

    if finalize_payload is not None and finalize_actor is not None:
        existing_dec = db.scalar(
            select(SpkDecision).where(SpkDecision.ticket_id == ticket.id)
        )
        if existing_dec is None:
            finalize_ticket_with_spk(
                db,
                project_id=project.id,
                ticket=ticket,
                actor=finalize_actor,
                payload=finalize_payload,
            )

    if target_status != TicketStatus.OPEN:
        ticket.status = target_status.value
        if target_status in (
            TicketStatus.IN_PROGRESS,
            TicketStatus.PENDING,
            TicketStatus.RESOLVED,
            TicketStatus.CLOSED,
        ):
            ticket.started_at = now - timedelta(hours=6)
        if target_status in (TicketStatus.RESOLVED, TicketStatus.CLOSED):
            ticket.resolved_at = now - timedelta(hours=1)
            ticket.resolution_note = resolution_note or "Perbaikan selesai diverifikasi."
        if target_status == TicketStatus.CLOSED:
            ticket.closed_at = now

        db.add(
            TicketStatusHistory(
                ticket_id=ticket.id,
                from_status=TicketStatus.OPEN.value,
                to_status=target_status.value,
                changed_by_id=(resolver or requester).id,
                note=resolution_note or f"Status demo diset ke {target_status.value}",
            )
        )
        db.commit()

    return ticket


def seed_demo_data(db: Session) -> dict[str, int]:
    """Isi 3 project contoh, 6 akun lintas-role, hari libur, dan tiket demo (D37)."""
    pm, _ = ensure_initial_pm(db)
    lead_iot = _get_or_create_user(
        db, email="lead.iot@axioma.local", full_name="Raka Lead IoT"
    )
    res_a = _get_or_create_user(
        db, email="resolver.a@axioma.local", full_name="Budi Resolver A"
    )
    res_b = _get_or_create_user(
        db, email="resolver.b@axioma.local", full_name="Citra Resolver B"
    )
    req_a = _get_or_create_user(
        db, email="requester.a@axioma.local", full_name="Dina Requester A"
    )
    req_b = _get_or_create_user(
        db, email="requester.b@axioma.local", full_name="Eko Requester B"
    )

    # Hari libur nasional contoh
    _ensure_holiday(db, date(2026, 8, 17), "Hari Kemerdekaan RI", "Libur nasional")
    _ensure_holiday(db, date(2026, 12, 25), "Hari Raya Natal", "Libur nasional")
    _ensure_holiday(db, date(2027, 1, 1), "Tahun Baru Masehi", "Libur nasional")

    # 3 Project dengan konteks & bobot SPK berbeda (D37)
    p_iot = _get_or_create_project(
        db,
        code="IOT-MON",
        name="Smart IoT Telemetry Monitoring",
        description="Sistem pemantauan sensor suhu, kelembaban, dan gateway MQTT pabrik.",
        ai_context=(
            "Arsitektur: Node sensor ESP32 -> MQTT Broker -> FastAPI Ingest -> Dashboard Web. "
            "Gangguan kritis bila data produksi berhenti lebih dari 15 menit."
        ),
        pm_user=pm,
        weights=(0.50, 0.30, 0.20),
        thresholds=(0.40, 0.70),
        extra_categories=[
            ("Jaringan / Telemetry", "Gangguan MQTT, Wi-Fi industri, atau VPN.", 2.5)
        ],
        components=[
            ("Sensor Suhu", "Sensor ruang dingin & produksi"),
            ("Gateway MQTT", "Bridge lokal ke server"),
            ("Dashboard Web", "Tampilan grafik real-time"),
        ],
    )

    p_cctv = _get_or_create_project(
        db,
        code="CCTV-AI",
        name="Smart CCTV Edge Analytics",
        description="Sistem pemantauan kamera RTSP dan deteksi anomali edge NVR.",
        ai_context=(
            "Arsitektur: Kamera IP RTSP -> Edge NVR -> Alert Service. "
            "Fokus utama kestabilan stream video dan ketepatan waktu alert."
        ),
        pm_user=pm,
        weights=(0.35, 0.45, 0.20),
        thresholds=(0.35, 0.65),
        extra_categories=[
            ("Kualitas Video / Inferensi", "Frame drop, blur, atau delay inferensi.", 3.0)
        ],
        components=[
            ("Kamera IP RTSP", "Kamera area pintu gerbang & gudang"),
            ("Edge NVR", "Unit pemroses lokal"),
            ("Alert Service", "Layanan notifikasi insiden"),
        ],
    )

    p_erp = _get_or_create_project(
        db,
        code="ERP-WH",
        name="Warehouse Barcode & Inventory",
        description="Aplikasi pencatatan stok gudang terintegrasi scanner dan printer label.",
        ai_context=(
            "Arsitektur: Handheld Scanner & Printer Zebra -> REST API Inventory -> PostgreSQL."
        ),
        pm_user=pm,
        weights=(0.40, 0.30, 0.30),
        thresholds=(0.40, 0.70),
        extra_categories=[],
        components=[
            ("Scanner Barcode", "Handheld scanner penerimaan barang"),
            ("Printer Zebra", "Printer label pengiriman"),
            ("API Inventory", "Layanan sinkronisasi stok"),
        ],
    )

    # Keanggotaan lintas project dengan role berbeda (D01, D02, D07)
    _ensure_membership(db, project_id=p_iot.id, user_id=lead_iot.id, role=ProjectRole.RESOLVER, is_lead_resolver=True)
    _ensure_membership(db, project_id=p_iot.id, user_id=res_a.id, role=ProjectRole.RESOLVER)
    _ensure_membership(db, project_id=p_iot.id, user_id=res_b.id, role=ProjectRole.RESOLVER)
    _ensure_membership(db, project_id=p_iot.id, user_id=req_a.id, role=ProjectRole.REQUESTER)
    _ensure_membership(db, project_id=p_iot.id, user_id=req_b.id, role=ProjectRole.REQUESTER)

    _ensure_membership(db, project_id=p_cctv.id, user_id=res_b.id, role=ProjectRole.RESOLVER, is_lead_resolver=True)
    _ensure_membership(db, project_id=p_cctv.id, user_id=lead_iot.id, role=ProjectRole.RESOLVER)
    _ensure_membership(db, project_id=p_cctv.id, user_id=req_a.id, role=ProjectRole.REQUESTER)

    _ensure_membership(db, project_id=p_erp.id, user_id=res_a.id, role=ProjectRole.RESOLVER, is_lead_resolver=True)
    _ensure_membership(db, project_id=p_erp.id, user_id=req_b.id, role=ProjectRole.REQUESTER)
    db.commit()

    ref_date = date(2026, 8, 14)

    # Tiket demo Project 1 (IOT-MON)
    _ensure_demo_ticket(
        db,
        project=p_iot,
        ticket_code="IOT-MON-0001",
        requester=req_a,
        title="Gateway MQTT berhenti mengirim data sensor ruang dingin",
        description="Seluruh pembacaan suhu ruang dingin berhenti sejak pukul 07.30 WIB di dashboard.",
        impacted_people="Tim Cold Storage (8 orang)",
        impacted_component_text="Gateway MQTT & Dashboard Web",
        category_name="Integrasi Hardware-Software",
        component_name="Gateway MQTT",
        resolver=res_a,
        assigned_by=lead_iot,
        target_status=TicketStatus.IN_PROGRESS,
        finalize_payload=SpkFinalizeRequest(
            verified_urgency=4,
            final_deadline=date(2026, 8, 18),
            estimated_days_min=3.0,
            estimated_days_max=5.0,
            reference_date=ref_date,
        ),
        finalize_actor=pm,
        ai_sample_output={
            "suggested_category_name": "Integrasi Hardware-Software",
            "suggested_component_name": "Gateway MQTT",
            "summary": "Data sensor ruang dingin tidak masuk ke dashboard akibat henti kirim dari Gateway MQTT.",
            "clarification_questions": ["Apakah broker MQTT masih merespons ping lokal?"],
            "suggested_urgency": 4,
            "estimated_days_min": 3.0,
            "estimated_days_max": 5.0,
            "estimation_rationale": "Gangguan total pemantauan ruang dingin berdampak operasional langsung.",
            "estimation_uncertainty": "Belum ada log serial dari perangkat gateway.",
        },
    )

    _ensure_demo_ticket(
        db,
        project=p_iot,
        ticket_code="IOT-MON-0002",
        requester=req_b,
        title="Grafik dashboard lambat saat memilih rentang 30 hari",
        description="Loading halaman laporan bulanan memakan waktu lebih dari 20 detik.",
        impacted_people="Tim QA & Supervisor",
        impacted_component_text="Dashboard Web",
        category_name="Software",
        component_name="Dashboard Web",
        resolver=res_b,
        assigned_by=lead_iot,
        target_status=TicketStatus.PENDING,
        finalize_payload=SpkFinalizeRequest(
            verified_urgency=3,
            final_deadline=date(2026, 8, 20),
            estimated_days_min=1.5,
            estimated_days_max=3.0,
            reference_date=ref_date,
        ),
        finalize_actor=pm,
    )

    _ensure_demo_ticket(
        db,
        project=p_iot,
        ticket_code="IOT-MON-0003",
        requester=req_a,
        title="Kalibrasi sensor suhu cadangan gedung B meleset 0.5C",
        description="Pembacaan sensor cadangan lebih tinggi 0.5C dibanding termometer acuan.",
        impacted_people="Tim Maintenance",
        impacted_component_text="Sensor Suhu",
        category_name="Hardware",
        component_name="Sensor Suhu",
        resolver=res_a,
        assigned_by=lead_iot,
        target_status=TicketStatus.RESOLVED,
        resolution_note="Sensor telah dikalibrasi ulang menggunakan offset kalibrasi terbaru.",
        finalize_payload=SpkFinalizeRequest(
            verified_urgency=1,
            final_deadline=date(2026, 8, 25),
            estimated_days_min=0.5,
            estimated_days_max=1.0,
            reference_date=ref_date,
        ),
        finalize_actor=pm,
    )

    # Tiket demo Project 2 (CCTV-AI)
    _ensure_demo_ticket(
        db,
        project=p_cctv,
        ticket_code="CCTV-AI-0001",
        requester=req_a,
        title="Stream kamera gerbang utama terputus setiap 10 menit",
        description="RTSP stream berhenti sendiri dan Edge NVR harus di-restart manual.",
        impacted_people="Tim Keamanan",
        impacted_component_text="Kamera IP RTSP & Edge NVR",
        category_name="Kualitas Video / Inferensi",
        component_name="Kamera IP RTSP",
        resolver=lead_iot,
        assigned_by=res_b,
        target_status=TicketStatus.IN_PROGRESS,
        finalize_payload=SpkFinalizeRequest(
            verified_urgency=3,
            final_deadline=date(2026, 8, 19),
            estimated_days_min=2.0,
            estimated_days_max=4.0,
            reference_date=ref_date,
        ),
        finalize_actor=pm,
    )

    # Tiket demo Project 3 (ERP-WH)
    _ensure_demo_ticket(
        db,
        project=p_erp,
        ticket_code="ERP-WH-0001",
        requester=req_b,
        title="Printer label pengiriman mencetak barcode terpotong",
        description="Margin kanan barcode terpotong 5mm sehingga tidak terbaca oleh scanner kurir.",
        impacted_people="Tim Pengiriman Gudang",
        impacted_component_text="Printer Zebra",
        category_name="Hardware",
        component_name="Printer Zebra",
        resolver=res_a,
        assigned_by=res_a,
        target_status=TicketStatus.CLOSED,
        resolution_note="Template ZPL dan sensor media printer telah dikalibrasi ulang.",
        finalize_payload=SpkFinalizeRequest(
            verified_urgency=2,
            final_deadline=date(2026, 8, 21),
            estimated_days_min=1.0,
            estimated_days_max=2.0,
            reference_date=ref_date,
        ),
        finalize_actor=pm,
    )

    return {
        "projects": 3,
        "users": 6,
        "holidays": 3,
        "tickets": 5,
    }


def main() -> None:
    with SessionLocal() as db:
        summary = seed_demo_data(db)
        print(
            "[seed_demo] Data demo multi-project siap "
            f"(projects={summary['projects']}, users={summary['users']}, "
            f"holidays={summary['holidays']}, tickets={summary['tickets']})."
        )
        print("  PM        : pm@axioma.local / AxiomaPM123!")
        print(f"  Lead IoT  : lead.iot@axioma.local / {DEMO_PASSWORD}")
        print(f"  ResolverA : resolver.a@axioma.local / {DEMO_PASSWORD}")
        print(f"  ResolverB : resolver.b@axioma.local / {DEMO_PASSWORD}")
        print(f"  Req A     : requester.a@axioma.local / {DEMO_PASSWORD}")
        print(f"  Req B     : requester.b@axioma.local / {DEMO_PASSWORD}")


if __name__ == "__main__":
    main()
