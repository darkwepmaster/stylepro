import csv
import io
import logging
import time
from datetime import date

from fastapi import Depends, FastAPI, HTTPException, Query, Request, Response
from openpyxl import Workbook
from prometheus_client import CONTENT_TYPE_LATEST, Counter, Histogram, generate_latest
from sqlalchemy import text

from app import config, logs, reportes
from app.auth import exigir_admin
from app.db import get_engine

log = logs.configurar()
app = FastAPI(title="StylePro · Reportes y análisis", version="1.0.0", docs_url=None, redoc_url=None, openapi_url=None)
LATENCIA = Histogram("http_request_duration_seconds", "Latencia HTTP", ["method", "route", "status"])
EXPORTS = Counter("stylepro_exportaciones_total", "Reportes exportados", ["formato"])


@app.middleware("http")
async def medir(request: Request, call_next):
    t0 = time.perf_counter()
    respuesta = await call_next(request)
    LATENCIA.labels(request.method, request.url.path, respuesta.status_code).observe(time.perf_counter() - t0)
    if request.url.path != "/health":
        log.info("request", extra={"extra_data": {"metodo": request.method, "ruta": request.url.path, "status": respuesta.status_code, "ms": round((time.perf_counter() - t0) * 1000)}})
    return respuesta


def rango(desde: date = Query(...), hasta: date = Query(...)) -> tuple[date, date]:
    if hasta < desde:
        raise HTTPException(400, "La fecha final debe ser posterior a la inicial.")
    if (hasta - desde).days > config.MAX_DIAS:
        raise HTTPException(400, "El rango máximo es de un año.")
    return desde, hasta


@app.get("/health")
def health():
    try:
        with get_engine().connect() as con:
            con.execute(text("SELECT 1"))
        return {"status": "UP", "mysql": "UP"}
    except Exception:  # noqa: BLE001 - se informa estado sin exponer detalles
        log.error("health: MySQL no responde")
        return Response('{"status":"DOWN","mysql":"DOWN"}', status_code=503, media_type="application/json")


@app.get("/metrics")
def metricas(request: Request):
    if request.headers.get("x-forwarded-for"):  # visible solo desde la red interna
        raise HTTPException(404)
    return Response(generate_latest(), media_type=CONTENT_TYPE_LATEST)


@app.get("/reportes/citas")
def r_citas(r=Depends(rango), _=Depends(exigir_admin)):
    with get_engine().connect() as con:
        return reportes.citas_por_estado_y_semana(con, *r)


@app.get("/reportes/servicios")
def r_servicios(r=Depends(rango), _=Depends(exigir_admin)):
    with get_engine().connect() as con:
        return reportes.servicios_mas_solicitados(con, *r)


@app.get("/reportes/ocupacion")
def r_ocupacion(r=Depends(rango), _=Depends(exigir_admin)):
    with get_engine().connect() as con:
        return reportes.ocupacion_por_estilista(con, *r)


@app.get("/reportes/ingresos")
def r_ingresos(r=Depends(rango), _=Depends(exigir_admin)):
    with get_engine().connect() as con:
        return reportes.ingresos(con, *r)


@app.get("/reportes/analisis")
def r_analisis(r=Depends(rango), _=Depends(exigir_admin)):
    with get_engine().connect() as con:
        return reportes.analisis(con, *r)


def _neutralizar(v):
    """Evita la inyección de fórmulas en Excel/CSV (celdas que empiezan por = + - @)."""
    return "'" + v if isinstance(v, str) and v[:1] in ("=", "+", "-", "@") else v


@app.get("/reportes/exportar")
def exportar(formato: str = "xlsx", r=Depends(rango), _=Depends(exigir_admin)):
    if formato not in ("xlsx", "csv"):
        raise HTTPException(400, "Formato no soportado. Use xlsx o csv.")
    with get_engine().connect() as con:
        filas = con.execute(text(
            "SELECT c.fecha, c.hora_inicio, CONCAT(u.nombres, ' ', u.apellidos) AS cliente, CONCAT(e.nombres, ' ', e.apellidos) AS estilista, c.estado, c.total "
            "FROM cita c JOIN usuario u ON u.id = c.id_cliente JOIN usuario e ON e.id = c.id_estilista WHERE c.fecha BETWEEN :d AND :h ORDER BY c.fecha, c.hora_inicio"),
            {"d": r[0], "h": r[1]}).all()
    cab = ["Fecha", "Hora", "Cliente", "Estilista", "Estado", "Total"]
    datos = [[str(f.fecha), str(f.hora_inicio)[:5], _neutralizar(f.cliente), _neutralizar(f.estilista), f.estado, float(f.total)] for f in filas]
    EXPORTS.labels(formato).inc()
    nombre = f"citas_{r[0]}_{r[1]}.{formato}"
    if formato == "csv":
        buf = io.StringIO()
        w = csv.writer(buf, delimiter=";")
        w.writerow(cab)
        w.writerows(datos)
        return Response("\ufeff" + buf.getvalue(), media_type="text/csv; charset=utf-8", headers={"Content-Disposition": f'attachment; filename="{nombre}"'})
    libro = Workbook()
    hoja = libro.active
    hoja.title = "Citas"
    hoja.append(cab)
    for fila in datos:
        hoja.append(fila)
    salida = io.BytesIO()
    libro.save(salida)
    return Response(salida.getvalue(), media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                    headers={"Content-Disposition": f'attachment; filename="{nombre}"'})
