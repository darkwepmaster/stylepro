using System.Text;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.IdentityModel.Tokens;
using StyleProAdmin;

var builder = WebApplication.CreateBuilder(args);
builder.Logging.ClearProviders();
builder.Logging.AddJsonConsole(o => { o.IncludeScopes = false; o.UseUtcTimestamp = true; o.TimestampFormat = "yyyy-MM-ddTHH:mm:ss.fffZ"; }); // logs estructurados (JSON)

var secreto = Environment.GetEnvironmentVariable("JWT_SECRET") ?? "cambiar-esta-clave-secreta-de-32-bytes-minimo-123456";
var cadena = Environment.GetEnvironmentVariable("DB_CONNECTION")
    ?? $"Server={Environment.GetEnvironmentVariable("DB_HOST") ?? "localhost"};Port={Environment.GetEnvironmentVariable("DB_PORT") ?? "3306"};Database={Environment.GetEnvironmentVariable("DB_NAME") ?? "stylepro"};User ID={Environment.GetEnvironmentVariable("DB_USER") ?? "stylepro"};Password={Environment.GetEnvironmentVariable("DB_PASSWORD") ?? ""};SslMode={Environment.GetEnvironmentVariable("DB_SSLMODE") ?? "None"};";

builder.Services.AddSingleton(new Repositorio(cadena));
builder.Services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme).AddJwtBearer(o =>
{
    o.TokenValidationParameters = new TokenValidationParameters
    {
        ValidateIssuerSigningKey = true, IssuerSigningKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(secreto)),
        ValidateIssuer = false, ValidateAudience = false, ClockSkew = TimeSpan.FromSeconds(30), ValidAlgorithms = new[] { SecurityAlgorithms.HmacSha256 }
    };
});
builder.Services.AddAuthorization(o => o.AddPolicy("Admin", p => p.RequireAuthenticatedUser().RequireClaim("rol", "ADMINISTRADOR")));

var app = builder.Build();
app.UseAuthentication();
app.UseAuthorization();

app.MapGet("/health", async (Repositorio repo) =>
{
    try { return await repo.PingAsync() ? Results.Ok(new { status = "UP", mysql = "UP" }) : Results.StatusCode(503); }
    catch { return Results.Json(new { status = "DOWN", mysql = "DOWN" }, statusCode: 503); }
});

var admin = app.MapGroup("/admin").RequireAuthorization("Admin");
IResult Error(string m, int s = 400) => Results.Json(new { error = m }, statusCode: s);
DateOnly HoyLima() => DateOnly.FromDateTime(TimeZoneInfo.ConvertTimeBySystemTimeZoneId(DateTime.UtcNow, "America/Lima"));

admin.MapGet("/panel", async (Repositorio r) => Results.Ok(await r.PanelAsync(HoyLima())));

admin.MapGet("/servicios", async (Repositorio r) => Results.Ok(await r.ServiciosAsync()));
admin.MapPost("/servicios", async (ServicioRequest req, Repositorio r) =>
    Validaciones.Servicio(req) is { } e ? Error(e) : Results.Created($"/admin/servicios/{await r.GuardarServicioAsync(null, req)}", new { ok = true }));
admin.MapPut("/servicios/{id:long}", async (long id, ServicioRequest req, Repositorio r) =>
    Validaciones.Servicio(req) is { } e ? Error(e) : await r.GuardarServicioAsync(id, req) == 0 ? Error("Servicio no encontrado.", 404) : Results.Ok(new { ok = true }));

admin.MapGet("/estilistas", async (Repositorio r) => Results.Ok(await r.EstilistasAsync()));
admin.MapPost("/estilistas", async (EstilistaRequest req, Repositorio r) =>
{
    if (Validaciones.Estilista(req) is { } e) return Error(e);
    var (hs, err) = Validaciones.Horarios(req.Horarios ?? new());
    if (err is not null) return Error(err);
    var id = await r.CrearEstilistaAsync(req, hs!);
    return id is null ? Error("Ya existe un usuario con ese correo.", 409) : Results.Created($"/admin/estilistas/{id}", new { id });
});
admin.MapPut("/estilistas/{id:long}/horarios", async (long id, List<HorarioRequest> req, Repositorio r) =>
{
    var (hs, err) = Validaciones.Horarios(req);
    if (err is not null) return Error(err);
    return await r.ReemplazarHorariosAsync(id, hs!) ? Results.Ok(new { ok = true }) : Error("Estilista no encontrado.", 404);
});
admin.MapPost("/estilistas/{id:long}/estado", async (long id, bool activo, Repositorio r) =>
    await r.CambiarEstadoEstilistaAsync(id, activo) ? Results.NoContent() : Error("Estilista no encontrado.", 404));

admin.MapGet("/clientes", async (string? q, Repositorio r) => Results.Ok(await r.ClientesAsync(q)));

app.Run();
public partial class Program { }
