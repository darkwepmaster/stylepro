"""Logs estructurados (JSON, uno por línea) con nivel, servicio y mensaje."""
import json
import logging
import sys
from datetime import datetime, timezone

from app import config


class JsonFormatter(logging.Formatter):
    def format(self, record: logging.LogRecord) -> str:
        data = {
            "time": datetime.now(timezone.utc).isoformat(),
            "level": record.levelname,
            "servicio": "python-reportes",
            "logger": record.name,
            "msg": record.getMessage(),
        }
        data.update(getattr(record, "extra_data", {}))
        if record.exc_info:
            data["error"] = self.formatException(record.exc_info)
        return json.dumps(data, ensure_ascii=False)


def configurar() -> logging.Logger:
    h = logging.StreamHandler(sys.stdout)
    h.setFormatter(JsonFormatter())
    raiz = logging.getLogger()
    raiz.handlers = [h]
    raiz.setLevel(config.LOG_LEVEL)
    return logging.getLogger("reportes")
