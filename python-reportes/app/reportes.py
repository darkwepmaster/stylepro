"""Reportes y análisis. Toda consulta usa parámetros enlazados (sin concatenar texto => sin inyección SQL)."""
from collections import Counter, defaultdict
from datetime import date, datetime, time, timedelta

from sqlalchemy import text

ESTADOS = ["PENDIENTE", "CONFIRMADA", "CANCELADA", "ATENDIDA", "AUSENTE"]
DIAS = ["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY", "SUNDAY"]


def minutos(valor) -> int:
    """Convierte TIME de MySQL (timedelta), time o texto 'HH:MM[:SS]' a minutos desde las 00:00."""
    if isinstance(valor, timedelta):
        return int(valor.total_seconds() // 60)
    if isinstance(valor, time):
        return valor.hour * 60 + valor.minute
    h, m = str(valor).split(":")[:2]
    return int(h) * 60 + int(m)


def a_fecha(valor) -> date:
    return valor if isinstance(valor, date) and not isinstance(valor, datetime) else datetime.fromisoformat(str(valor)[:10]).date()


def citas_por_estado_y_semana(con, desde: date, hasta: date) -> dict:
    filas = con.execute(text("SELECT fecha, estado FROM cita WHERE fecha BETWEEN :d AND :h"), {"d": desde, "h": hasta}).all()
    por_estado = Counter(f.estado for f in filas)
    por_semana = Counter(((a_fecha(f.fecha) - desde).days // 7) + 1 for f in filas)
    return {
        "total": len(filas), "atendidas": por_estado["ATENDIDA"], "canceladas": por_estado["CANCELADA"], "ausentes": por_estado["AUSENTE"],
        "porEstado": [{"etiqueta": e, "valor": por_estado[e]} for e in ESTADOS],
        "porSemana": [{"etiqueta": f"Semana {s}", "valor": por_semana[s]} for s in sorted(por_semana)],
    }


def servicios_mas_solicitados(con, desde: date, hasta: date) -> list[dict]:
    filas = con.execute(text(
        "SELECT s.nombre AS nombre FROM detalle_cita d JOIN cita c ON c.id = d.id_cita JOIN servicio s ON s.id = d.id_servicio "
        "WHERE c.fecha BETWEEN :d AND :h AND c.estado <> 'CANCELADA'"), {"d": desde, "h": hasta}).all()
    return [{"etiqueta": n, "valor": v} for n, v in Counter(f.nombre for f in filas).most_common()]


def ocupacion_por_estilista(con, desde: date, hasta: date) -> list[dict]:
    estilistas = con.execute(text("SELECT e.id AS id, u.nombres AS n, u.apellidos AS a FROM estilista e JOIN usuario u ON u.id = e.id")).all()
    jornadas = defaultdict(list)
    for j in con.execute(text("SELECT id_estilista, dia_semana, hora_inicio, hora_fin FROM horario_estilista")).all():
        jornadas[j.id_estilista].append((j.dia_semana, minutos(j.hora_fin) - minutos(j.hora_inicio)))
    atendido = defaultdict(int)
    for c in con.execute(text("SELECT id_estilista, hora_inicio, hora_fin FROM cita WHERE estado = 'ATENDIDA' AND fecha BETWEEN :d AND :h"), {"d": desde, "h": hasta}).all():
        atendido[c.id_estilista] += minutos(c.hora_fin) - minutos(c.hora_inicio)
    dias = [desde + timedelta(days=i) for i in range((hasta - desde).days + 1)]
    salida = []
    for e in estilistas:
        disponible = sum(m for d in dias for (dia, m) in jornadas[e.id] if dia == DIAS[d.weekday()])
        pct = round(atendido[e.id] * 100 / disponible, 1) if disponible else 0.0
        salida.append({"estilista": f"{e.n} {e.a}", "minutosAtendidos": atendido[e.id], "minutosDisponibles": disponible, "porcentaje": pct})
    return salida


def ingresos(con, desde: date, hasta: date) -> dict:
    """Ingresos cobrados (pagos PAGADO) por día; usa la tabla 'pago' del gateway."""
    filas = con.execute(text(
        "SELECT monto, fecha_creacion FROM pago WHERE estado = 'PAGADO' AND fecha_creacion >= :d AND fecha_creacion < :h2"),
        {"d": desde, "h2": hasta + timedelta(days=1)}).all()
    por_dia = defaultdict(float)
    for f in filas:
        por_dia[str(a_fecha(f.fecha_creacion))] += float(f.monto)
    total = round(sum(por_dia.values()), 2)
    return {"totalCobrado": total, "cantidadPagos": len(filas), "ticketPromedio": round(total / len(filas), 2) if filas else 0.0,
            "porDia": [{"etiqueta": d, "valor": round(v, 2)} for d, v in sorted(por_dia.items())]}


def analisis(con, desde: date, hasta: date) -> dict:
    """Indicadores clave: tasas de ausencia y cancelación y horas de mayor demanda."""
    filas = con.execute(text("SELECT estado, hora_inicio FROM cita WHERE fecha BETWEEN :d AND :h"), {"d": desde, "h": hasta}).all()
    total = len(filas)
    estados = Counter(f.estado for f in filas)
    horas = Counter(minutos(f.hora_inicio) // 60 for f in filas if f.estado != "CANCELADA")
    pct = lambda n: round(n * 100 / total, 1) if total else 0.0
    return {"totalCitas": total, "tasaAusencia": pct(estados["AUSENTE"]), "tasaCancelacion": pct(estados["CANCELADA"]),
            "horasPico": [{"etiqueta": f"{h:02d}:00", "valor": v} for h, v in horas.most_common(3)]}
