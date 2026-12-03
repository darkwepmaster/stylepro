using System.Text.RegularExpressions;

namespace StyleProAdmin;

public class ServicioDto
{
    public long Id { get; set; }
    public string Nombre { get; set; } = "";
    public string? Descripcion { get; set; }
    public string Categoria { get; set; } = "";
    public decimal Precio { get; set; }
    public int DuracionMin { get; set; }
    public bool Activo { get; set; }
}
public class HorarioDto
{
    public int DiaSemana { get; set; }
    public TimeSpan HoraInicio { get; set; }
    public TimeSpan HoraFin { get; set; }
}
public class EstilistaDto
{
    public long Id { get; set; }
    public string Nombre { get; set; } = "";
    public string Especialidad { get; set; } = "";
    public bool Activo { get; set; }
    public List<HorarioDto> Horarios { get; set; } = new();
}
public class ClienteDto
{
    public long Id { get; set; }
    public string Nombre { get; set; } = "";
    public string Email { get; set; } = "";
    public string Telefono { get; set; } = "";
    public long TotalCitas { get; set; }
    public DateTime? UltimaVisita { get; set; }
}
public record ServicioRequest(string Nombre, string? Descripcion, string Categoria, decimal Precio, int DuracionMin, bool Activo);
public record HorarioRequest(int DiaSemana, string HoraInicio, string HoraFin);
public record EstilistaRequest(string Nombres, string Apellidos, string Email, string Telefono, string Password, string Especialidad, List<HorarioRequest>? Horarios);

/// <summary>Reglas de validación de entradas (puras, probadas con xUnit).</summary>
public static class Validaciones
{
    private static readonly Regex Correo = new(@"^[^@\s]+@[^@\s]+\.[^@\s]+$", RegexOptions.Compiled);

    public static string? Servicio(ServicioRequest r)
    {
        if (string.IsNullOrWhiteSpace(r.Nombre) || r.Nombre.Length > 80) return "El nombre es obligatorio (máximo 80 caracteres).";
        if (string.IsNullOrWhiteSpace(r.Categoria) || r.Categoria.Length > 50) return "La categoría es obligatoria (máximo 50 caracteres).";
        if (r.Precio < 0 || r.Precio > 99999) return "El precio no es válido.";
        if (r.DuracionMin < 5 || r.DuracionMin > 600) return "La duración debe estar entre 5 y 600 minutos.";
        return null;
    }

    public static string? Estilista(EstilistaRequest r)
    {
        if (string.IsNullOrWhiteSpace(r.Nombres) || string.IsNullOrWhiteSpace(r.Apellidos)) return "Nombres y apellidos son obligatorios.";
        if (!Correo.IsMatch(r.Email ?? "")) return "El correo no es válido.";
        if ((r.Password ?? "").Length < 8) return "La contraseña debe tener al menos 8 caracteres.";
        if (string.IsNullOrWhiteSpace(r.Especialidad)) return "La especialidad es obligatoria.";
        return null;
    }

    /// <summary>Convierte y valida un horario semanal: día 1-7 y fin posterior al inicio.</summary>
    public static (List<HorarioDto>? Horarios, string? Error) Horarios(IEnumerable<HorarioRequest> entrada)
    {
        var lista = new List<HorarioDto>();
        foreach (var h in entrada)
        {
            if (h.DiaSemana is < 1 or > 7) return (null, "El día de la semana debe estar entre 1 y 7.");
            if (!TimeSpan.TryParse(h.HoraInicio, out var ini) || !TimeSpan.TryParse(h.HoraFin, out var fin)) return (null, "Formato de hora inválido (use HH:mm).");
            if (fin <= ini) return (null, "La hora de fin debe ser posterior a la de inicio.");
            lista.Add(new HorarioDto { DiaSemana = h.DiaSemana, HoraInicio = ini, HoraFin = fin });
        }
        return (lista, null);
    }

    /// <summary>Nombre del día en el formato que guarda el servicio Java (DayOfWeek de Java): 1 = MONDAY ... 7 = SUNDAY.</summary>
    public static string NombreDia(int dia) => new[] { "MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY", "SUNDAY" }[dia - 1];
    public static int NumeroDia(string nombre) => Array.IndexOf(new[] { "MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY", "SUNDAY" }, nombre.ToUpperInvariant()) + 1;
}
