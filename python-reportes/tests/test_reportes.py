from datetime import date, datetime, timedelta

import jwt
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, text
from sqlalchemy.pool import StaticPool

from app import config, reportes
from app.db import get_engine
from app.main import app

D, H = date(2026, 6, 1), date(2026, 6, 14)


@pytest.fixture()
def engine():
    e = create_engine("sqlite+pysqlite:///:memory:", poolclass=StaticPool, connect_args={"check_same_thread": False})
    with e.begin() as c:
        for sql in [
            "CREATE TABLE usuario (id INTEGER PRIMARY KEY, nombres TEXT, apellidos TEXT)",
            "CREATE TABLE estilista (id INTEGER PRIMARY KEY, especialidad TEXT)",
            "CREATE TABLE servicio (id INTEGER PRIMARY KEY, nombre TEXT)",
            "CREATE TABLE horario_estilista (id INTEGER PRIMARY KEY, id_estilista INT, dia_semana TEXT, hora_inicio TEXT, hora_fin TEXT)",
            "CREATE TABLE cita (id INTEGER PRIMARY KEY, id_cliente INT, id_estilista INT, fecha TEXT, hora_inicio TEXT, hora_fin TEXT, estado TEXT, total REAL)",
            "CREATE TABLE detalle_cita (id INTEGER PRIMARY KEY, id_cita INT, id_servicio INT, precio_aplicado REAL, duracion_min INT)",
            "CREATE TABLE pago (id INTEGER PRIMARY KEY, id_cita INT, monto REAL, estado TEXT, fecha_creacion TEXT)",
            "INSERT INTO usuario VALUES (1,'Valeria','Rojas'),(2,'Milagros','Ramos')",
            "INSERT INTO estilista VALUES (2,'Corte')",
            "INSERT INTO servicio VALUES (1,'Corte de cabello'),(2,'Tinte y color')",
            "INSERT INTO horario_estilista VALUES (1,2,'MONDAY','09:00:00','13:00:00')",  # 240 min cada lunes
            "INSERT INTO cita VALUES (1,1,2,'2026-06-01','10:00:00','11:00:00','ATENDIDA',35),(2,1,2,'2026-06-08','10:00:00','10:40:00','ATENDIDA',35),"
            "(3,1,2,'2026-06-09','15:00:00','16:00:00','CANCELADA',120),(4,1,2,'2026-06-10','10:00:00','11:30:00','AUSENTE',120)",
            "INSERT INTO detalle_cita VALUES (1,1,1,35,40),(2,2,1,35,40),(3,3,2,120,90),(4,4,2,120,90)",
            "INSERT INTO pago VALUES (1,1,35,'PAGADO','2026-06-01 10:05:00'),(2,2,35,'PAGADO','2026-06-08 09:50:00'),(3,4,120,'FALLIDO','2026-06-10 09:00:00')",
        ]:
            c.execute(text(sql))
    return e


def test_minutos_acepta_timedelta_time_y_texto():
    assert reportes.minutos(timedelta(hours=9, minutes=30)) == 570
    assert reportes.minutos("15:40:00") == 940


def test_citas_por_estado_y_semana(engine):
    with engine.connect() as c:
        r = reportes.citas_por_estado_y_semana(c, D, H)
    assert (r["total"], r["atendidas"], r["canceladas"], r["ausentes"]) == (4, 2, 1, 1)
    assert [s["valor"] for s in r["porSemana"]] == [1, 3]


def test_servicios_mas_solicitados_excluye_canceladas(engine):
    with engine.connect() as c:
        r = reportes.servicios_mas_solicitados(c, D, H)
    assert r[0] == {"etiqueta": "Corte de cabello", "valor": 2}
    assert {"etiqueta": "Tinte y color", "valor": 1} in r


def test_ocupacion_minutos_atendidos_sobre_disponibles(engine):
    with engine.connect() as c:
        r = reportes.ocupacion_por_estilista(c, D, H)[0]
    assert r["minutosAtendidos"] == 100 and r["minutosDisponibles"] == 480 and r["porcentaje"] == 20.8


def test_ingresos_solo_pagos_aprobados(engine):
    with engine.connect() as c:
        r = reportes.ingresos(c, D, H)
    assert r["totalCobrado"] == 70.0 and r["cantidadPagos"] == 2 and r["ticketPromedio"] == 35.0


def test_analisis_tasas(engine):
    with engine.connect() as c:
        r = reportes.analisis(c, D, H)
    assert r["tasaAusencia"] == 25.0 and r["tasaCancelacion"] == 25.0


def token(rol):
    return {"Authorization": "Bearer " + jwt.encode({"id": 1, "rol": rol, "sub": "x@y.pe"}, config.JWT_SECRET, algorithm="HS256")}


def test_api_exige_token_y_rol_administrador(engine):
    app.dependency_overrides[get_engine] = lambda: engine
    import app.main as m
    m.get_engine = lambda: engine
    cli = TestClient(app)
    q = "?desde=2026-06-01&hasta=2026-06-14"
    assert cli.get("/reportes/citas" + q).status_code == 401
    assert cli.get("/reportes/citas" + q, headers=token("CLIENTE")).status_code == 403
    r = cli.get("/reportes/citas" + q, headers=token("ADMINISTRADOR"))
    assert r.status_code == 200 and r.json()["total"] == 4
    assert cli.get("/reportes/citas?desde=2026-06-14&hasta=2026-06-01", headers=token("ADMINISTRADOR")).status_code == 400
    assert cli.get("/reportes/citas?desde=2020-01-01&hasta=2026-06-01", headers=token("ADMINISTRADOR")).status_code == 400


def test_exportar_xlsx_y_csv_neutraliza_formulas(engine):
    import app.main as m
    m.get_engine = lambda: engine
    with engine.begin() as c:
        c.execute(text("UPDATE usuario SET nombres='=HYPERLINK(1)' WHERE id=1"))
        c.execute(text("CREATE VIEW IF NOT EXISTS _v AS SELECT 1"))
    cli = TestClient(app)
    # SQLite no tiene CONCAT: se registra una función equivalente para la prueba
    from sqlalchemy import event
    raw = engine.raw_connection().driver_connection
    raw.create_function("CONCAT", -1, lambda *a: "".join(str(x) for x in a))
    q = "?desde=2026-06-01&hasta=2026-06-14"
    r = cli.get("/reportes/exportar" + q + "&formato=csv", headers=token("ADMINISTRADOR"))
    assert r.status_code == 200 and "'=HYPERLINK" in r.text and "Fecha;Hora;Cliente" in r.text
    x = cli.get("/reportes/exportar" + q + "&formato=xlsx", headers=token("ADMINISTRADOR"))
    assert x.status_code == 200 and x.content[:2] == b"PK"
    assert cli.get("/reportes/exportar" + q + "&formato=pdf", headers=token("ADMINISTRADOR")).status_code == 400


def test_metricas_ocultas_tras_el_proxy():
    cli = TestClient(app)
    assert cli.get("/metrics", headers={"x-forwarded-for": "1.2.3.4"}).status_code == 404
