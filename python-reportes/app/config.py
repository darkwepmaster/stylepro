import os

JWT_SECRET = os.getenv("JWT_SECRET", "cambiar-esta-clave-secreta-de-32-bytes-minimo-123456")
DB_URL = os.getenv("DB_URL", "mysql+pymysql://stylepro:stylepro@localhost:3306/stylepro?charset=utf8mb4")
LOG_LEVEL = os.getenv("LOG_LEVEL", "INFO").upper()
MAX_DIAS = 366
