import jwt
from fastapi import Header, HTTPException

from app import config


def exigir_admin(authorization: str = Header(default="")) -> dict:
    """Valida el JWT emitido por el servicio Java (HS256) y exige el rol ADMINISTRADOR."""
    if not authorization.startswith("Bearer "):
        raise HTTPException(401, "Sesión no válida o expirada.")
    try:
        datos = jwt.decode(authorization[7:], config.JWT_SECRET, algorithms=["HS256"])
    except jwt.PyJWTError:
        raise HTTPException(401, "Sesión no válida o expirada.")
    if datos.get("rol") != "ADMINISTRADOR":
        raise HTTPException(403, "No tiene permiso para realizar esta acción.")
    return datos
