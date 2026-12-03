from functools import lru_cache

from sqlalchemy import create_engine
from sqlalchemy.engine import Engine

from app import config


@lru_cache(maxsize=1)
def get_engine() -> Engine:
    # pool_pre_ping evita errores por conexiones caídas; el usuario de BD debe ser de SOLO LECTURA.
    return create_engine(config.DB_URL, pool_pre_ping=True, pool_recycle=1800, pool_size=5, max_overflow=5)
