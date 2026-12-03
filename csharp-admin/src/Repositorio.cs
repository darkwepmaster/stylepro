using Dapper;
using MySqlConnector;

namespace StyleProAdmin;

/// <summary>Acceso a datos con Dapper. Todas las consultas usan parámetros (@nombre): no se concatena texto del usuario.</summary>
public class Repositorio
{
    private readonly string _cs;
    public Repositorio(string connectionString) => _cs = connectionString;
    private MySqlConnection Abrir() => new(_cs);

    public async Task<bool> PingAsync()
    {
        await using var c = Abrir();
        return await c.ExecuteScalarAsync<int>("SELECT 1") == 1;
    }

    // ---------------- Servicios
    public async Task<IEnumerable<ServicioDto>> ServiciosAsync()
    {
        await using var c = Abrir();
        return await c.QueryAsync<ServicioDto>(
            "SELECT s.id AS Id, s.nombre AS Nombre, s.descripcion AS Descripcion, g.nombre AS Categoria, s.precio AS Precio, s.duracion_min AS DuracionMin, IF(s.activo, 1, 0) AS Activo " +
            "FROM servicio s JOIN categoria_servicio g ON g.id = s.id_categoria ORDER BY s.nombre");
    }

    private static async Task<long> CategoriaAsync(MySqlConnection c, MySqlTransaction t, string nombre)
    {
        var id = await c.ExecuteScalarAsync<long?>("SELECT id FROM categoria_servicio WHERE LOWER(nombre) = LOWER(@n)", new { n = nombre }, t);
        return id ?? await c.ExecuteScalarAsync<long>("INSERT INTO categoria_servicio (nombre) VALUES (@n); SELECT LAST_INSERT_ID();", new { n = nombre }, t);
    }

    public async Task<long> GuardarServicioAsync(long? id, ServicioRequest r)
    {
        await using var c = Abrir();
        await c.OpenAsync();
        await using var t = await c.BeginTransactionAsync();
        var cat = await CategoriaAsync(c, t, r.Categoria.Trim());
        var p = new { id, nombre = r.Nombre.Trim(), desc = r.Descripcion?.Trim(), cat, precio = r.Precio, dur = r.DuracionMin, act = r.Activo ? 1 : 0 };
        if (id is null)
            id = await c.ExecuteScalarAsync<long>("INSERT INTO servicio (id_categoria, nombre, descripcion, precio, duracion_min, activo) VALUES (@cat,@nombre,@desc,@precio,@dur,@act); SELECT LAST_INSERT_ID();", p, t);
        else if (await c.ExecuteAsync("UPDATE servicio SET id_categoria=@cat, nombre=@nombre, descripcion=@desc, precio=@precio, duracion_min=@dur, activo=@act WHERE id=@id", p, t) == 0)
            return 0;
        await t.CommitAsync();
        return id.Value;
    }

    // ---------------- Estilistas
    public async Task<List<EstilistaDto>> EstilistasAsync()
    {
        await using var c = Abrir();
        var lista = (await c.QueryAsync<EstilistaDto>(
            "SELECT e.id AS Id, CONCAT(u.nombres, ' ', u.apellidos) AS Nombre, e.especialidad AS Especialidad, IF(u.activo, 1, 0) AS Activo FROM estilista e JOIN usuario u ON u.id = e.id ORDER BY u.nombres")).ToList();
        var horarios = await c.QueryAsync<(long Id, string Dia, TimeSpan Ini, TimeSpan Fin)>("SELECT id_estilista, dia_semana, hora_inicio, hora_fin FROM horario_estilista");
        foreach (var h in horarios.OrderBy(h => Validaciones.NumeroDia(h.Dia)).ThenBy(h => h.Ini))
            lista.FirstOrDefault(e => e.Id == h.Id)?.Horarios.Add(new HorarioDto { DiaSemana = Validaciones.NumeroDia(h.Dia), HoraInicio = h.Ini, HoraFin = h.Fin });
        return lista;
    }

    /// <summary>Crea usuario + estilista (herencia JOINED de JPA: ambas filas comparten el id) y su horario, en una transacción.</summary>
    public async Task<long?> CrearEstilistaAsync(EstilistaRequest r, List<HorarioDto> horarios)
    {
        await using var c = Abrir();
        await c.OpenAsync();
        await using var t = await c.BeginTransactionAsync();
        var email = r.Email.Trim().ToLowerInvariant();
        if (await c.ExecuteScalarAsync<int>("SELECT COUNT(*) FROM usuario WHERE email = @email", new { email }, t) > 0) return null;
        var hash = BCrypt.Net.BCrypt.HashPassword(r.Password, 10); // compatible con BCryptPasswordEncoder de Spring
        var id = await c.ExecuteScalarAsync<long>(
            "INSERT INTO usuario (nombres, apellidos, email, telefono, password_hash, rol, activo, fecha_registro) VALUES (@n,@a,@email,@tel,@hash,'ESTILISTA',1,NOW()); SELECT LAST_INSERT_ID();",
            new { n = r.Nombres.Trim(), a = r.Apellidos.Trim(), email, tel = r.Telefono.Trim(), hash }, t);
        await c.ExecuteAsync("INSERT INTO estilista (id, especialidad) VALUES (@id,@esp)", new { id, esp = r.Especialidad.Trim() }, t);
        await InsertarHorariosAsync(c, t, id, horarios);
        await t.CommitAsync();
        return id;
    }

    public async Task<bool> ReemplazarHorariosAsync(long id, List<HorarioDto> horarios)
    {
        await using var c = Abrir();
        await c.OpenAsync();
        await using var t = await c.BeginTransactionAsync();
        if (await c.ExecuteScalarAsync<int>("SELECT COUNT(*) FROM estilista WHERE id = @id", new { id }, t) == 0) return false;
        await c.ExecuteAsync("DELETE FROM horario_estilista WHERE id_estilista = @id", new { id }, t);
        await InsertarHorariosAsync(c, t, id, horarios);
        await t.CommitAsync();
        return true;
    }

    private static Task InsertarHorariosAsync(MySqlConnection c, MySqlTransaction t, long id, List<HorarioDto> hs) =>
        c.ExecuteAsync("INSERT INTO horario_estilista (id_estilista, dia_semana, hora_inicio, hora_fin) VALUES (@id,@dia,@ini,@fin)",
            hs.Select(h => new { id, dia = Validaciones.NombreDia(h.DiaSemana), ini = h.HoraInicio, fin = h.HoraFin }), t);

    public async Task<bool> CambiarEstadoEstilistaAsync(long id, bool activo)
    {
        await using var c = Abrir();
        return await c.ExecuteAsync("UPDATE usuario SET activo = @a WHERE id = @id AND rol = 'ESTILISTA'", new { id, a = activo ? 1 : 0 }) > 0;
    }

    // ---------------- Clientes y panel
    public async Task<IEnumerable<ClienteDto>> ClientesAsync(string? q)
    {
        await using var c = Abrir();
        return await c.QueryAsync<ClienteDto>(
            "SELECT u.id AS Id, CONCAT(u.nombres, ' ', u.apellidos) AS Nombre, u.email AS Email, u.telefono AS Telefono, " +
            "(SELECT COUNT(*) FROM cita x WHERE x.id_cliente = u.id) AS TotalCitas, " +
            "(SELECT MAX(x.fecha) FROM cita x WHERE x.id_cliente = u.id AND x.estado = 'ATENDIDA') AS UltimaVisita " +
            "FROM cliente cl JOIN usuario u ON u.id = cl.id " +
            "WHERE @q = '' OR LOWER(CONCAT(u.nombres, ' ', u.apellidos)) LIKE @like OR u.email LIKE @like ORDER BY u.nombres",
            new { q = q ?? "", like = "%" + (q ?? "").Trim().ToLowerInvariant().Replace("%", "").Replace("_", "") + "%" });
    }

    public async Task<object> PanelAsync(DateOnly hoy)
    {
        await using var c = Abrir();
        var estados = (await c.QueryAsync<(string Estado, long N)>("SELECT estado, COUNT(*) FROM cita WHERE fecha = @hoy GROUP BY estado", new { hoy = hoy.ToDateTime(TimeOnly.MinValue) }))
            .ToDictionary(x => x.Estado, x => x.N);
        long Get(string e) => estados.TryGetValue(e, out var n) ? n : 0;
        decimal dia = 0, mes = 0;
        try
        {
            var d0 = hoy.ToDateTime(TimeOnly.MinValue);
            dia = await c.ExecuteScalarAsync<decimal>("SELECT COALESCE(SUM(monto),0) FROM pago WHERE estado='PAGADO' AND fecha_creacion >= @d AND fecha_creacion < @h", new { d = d0, h = d0.AddDays(1) });
            mes = await c.ExecuteScalarAsync<decimal>("SELECT COALESCE(SUM(monto),0) FROM pago WHERE estado='PAGADO' AND fecha_creacion >= @d AND fecha_creacion < @h", new { d = new DateTime(hoy.Year, hoy.Month, 1), h = d0.AddDays(1) });
        }
        catch (MySqlException) { /* la tabla 'pago' la crea el gateway al iniciar */ }
        return new { citasHoy = estados.Values.Sum(), pendientes = Get("PENDIENTE"), confirmadas = Get("CONFIRMADA"), atendidas = Get("ATENDIDA"), canceladas = Get("CANCELADA"), ausentes = Get("AUSENTE"), cobradoHoy = dia, cobradoMes = mes };
    }
}
